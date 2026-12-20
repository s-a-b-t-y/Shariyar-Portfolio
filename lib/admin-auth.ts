import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { del, list, put } from '@vercel/blob';
import { NextResponse } from 'next/server';

const TOKEN_TTL_SECONDS = 12 * 60 * 60;
const DEFAULT_ADMIN_USERNAME = 'admin';
const USERNAME_PATTERN = /^[a-zA-Z0-9._@-]{3,64}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type AdminCredentialMode = 'env' | 'claimed' | 'unclaimed';

export interface StoredAdminCredentials {
  username: string;
  passwordHash: string;
  recoveryKeyHash?: string;
  tokenVersion?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminAuthOptions {
  dataDir?: string;
  env?: Record<string, string | undefined>;
  sessionSecret?: Buffer;
}

export interface AdminTokenClaims {
  sub: string;
  iat: number;
  exp: number;
  ver?: number | string;
}

const globalForAdminAuth = globalThis as typeof globalThis & {
  __ktsAdminSessionSecret?: Buffer;
  __ktsAdminRateLimits?: Map<string, number[]>;
};

function isDirectoryWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o755 });
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function getDataDir(options?: AdminAuthOptions): string {
  if (options?.dataDir) {
    return path.resolve(options.dataDir);
  }
  const primary = path.resolve(path.join(process.cwd(), '.data'));
  if (isDirectoryWritable(primary)) {
    return primary;
  }
  return path.resolve(path.join(os.tmpdir(), 'kts-portfolio-data'));
}

function getCredentialsFilePath(options?: AdminAuthOptions): string {
  const dir = getDataDir(options);
  const resolved = path.resolve(dir, 'admin-credentials.json');
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Unsafe admin credentials path.');
  }
  return resolved;
}

function getSessionSecret(options?: AdminAuthOptions): Buffer {
  if (options?.sessionSecret) return options.sessionSecret;
  const env = options?.env ?? process.env;
  const envSecret = stripEnvQuotes(env.ADMIN_SESSION_SECRET ?? '');
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  const blobToken = stripEnvQuotes(env.BLOB_READ_WRITE_TOKEN ?? '');
  if (blobToken && blobToken.length >= 16) {
    return crypto
      .createHash('sha256')
      .update(`kts-admin-session-v1:${blobToken}`, 'utf8')
      .digest();
  }
  if (!globalForAdminAuth.__ktsAdminSessionSecret) {
    globalForAdminAuth.__ktsAdminSessionSecret = crypto.randomBytes(32);
  }
  return globalForAdminAuth.__ktsAdminSessionSecret;
}

function getBlobAuthContext(options?: AdminAuthOptions): {
  token: string;
  key: Buffer;
  prefix: string;
} | null {
  const env = options?.env ?? process.env;
  const token = stripEnvQuotes(env.BLOB_READ_WRITE_TOKEN ?? '');
  if (!token) return null;
  const envSecret = stripEnvQuotes(env.ADMIN_SESSION_SECRET ?? '');
  const keyMaterial = envSecret && envSecret.length >= 16 ? envSecret : token;
  const key = crypto
    .createHash('sha256')
    .update(`kts-admin-cred-v1:${keyMaterial}`, 'utf8')
    .digest();
  const folder = crypto
    .createHmac('sha256', key)
    .update('auth-prefix-v1', 'utf8')
    .digest('hex')
    .slice(0, 16);
  return {
    token,
    key,
    prefix: `kts-private-auth/${folder}/`,
  };
}

const BLOB_AUTH_FILE_RE = /s-(\d+)-([a-f0-9]+)\.bin$/;

function encryptAdminCredentials(record: StoredAdminCredentials, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(record), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

function decryptAdminCredentials(payload: Buffer, key: Buffer): StoredAdminCredentials | null {
  if (payload.length < 29) return null;
  try {
    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(12, 28);
    const encrypted = payload.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const raw = JSON.parse(decrypted) as Record<string, unknown>;
    if (typeof raw.passwordHash === 'string' && raw.passwordHash.startsWith('scrypt:')) {
      return {
        username:
          typeof raw.username === 'string' && raw.username.trim().length > 0
            ? raw.username.trim()
            : DEFAULT_ADMIN_USERNAME,
        passwordHash: raw.passwordHash,
        recoveryKeyHash:
          typeof raw.recoveryKeyHash === 'string' && raw.recoveryKeyHash.startsWith('scrypt:')
            ? raw.recoveryKeyHash
            : undefined,
        tokenVersion:
          typeof raw.tokenVersion === 'number' && Number.isFinite(raw.tokenVersion)
            ? raw.tokenVersion
            : 0,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function getBlobAuthTimestamp(blob: { pathname: string; uploadedAt: Date | string }): number {
  const match = BLOB_AUTH_FILE_RE.exec(blob.pathname);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  const uploaded = blob.uploadedAt instanceof Date
    ? blob.uploadedAt.getTime()
    : Date.parse(String(blob.uploadedAt));
  return Number.isFinite(uploaded) ? uploaded : 0;
}

async function readClaimedCredentialsFromBlob(
  options?: AdminAuthOptions,
): Promise<{ record: StoredAdminCredentials; pathname: string; url: string } | null> {
  const ctx = getBlobAuthContext(options);
  if (!ctx) return null;

  const listed = await list({ prefix: ctx.prefix, limit: 100, token: ctx.token });
  const candidates = listed.blobs.filter((b) => BLOB_AUTH_FILE_RE.test(b.pathname));
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const diff = getBlobAuthTimestamp(b) - getBlobAuthTimestamp(a);
    if (diff !== 0) return diff;
    return b.pathname.localeCompare(a.pathname);
  });

  for (const item of candidates) {
    try {
      const res = await fetch(`${item.url}?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      const decoded = decryptAdminCredentials(buf, ctx.key);
      if (decoded) {
        return { record: decoded, pathname: item.pathname, url: item.url };
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function writeClaimedCredentialsToBlob(
  record: StoredAdminCredentials,
  options?: AdminAuthOptions,
): Promise<{ pathname: string; url: string } | null> {
  const ctx = getBlobAuthContext(options);
  if (!ctx) return null;

  const pathname = `${ctx.prefix}s-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.bin`;
  const payload = encryptAdminCredentials(record, ctx.key);
  const uploaded = await put(pathname, payload, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: 'application/octet-stream',
    cacheControlMaxAge: 0,
    token: ctx.token,
  });

  return { pathname, url: uploaded.url };
}

async function cleanupSupersededBlobAuthFiles(
  keepPathname: string,
  options?: AdminAuthOptions,
): Promise<void> {
  const ctx = getBlobAuthContext(options);
  if (!ctx) return;
  try {
    const listed = await list({ prefix: ctx.prefix, limit: 100, token: ctx.token });
    const staleUrls = listed.blobs
      .filter((b) => BLOB_AUTH_FILE_RE.test(b.pathname) && b.pathname !== keepPathname)
      .map((b) => b.url);
    if (staleUrls.length > 0) {
      await del(staleUrls, { token: ctx.token });
    }
  } catch {
    // Non-fatal cleanup error
  }
}

async function readClaimedCredentialsAsync(
  options?: AdminAuthOptions,
): Promise<StoredAdminCredentials | null> {
  if (getBlobAuthContext(options)) {
    const blobEntry = await readClaimedCredentialsFromBlob(options);
    if (blobEntry) return blobEntry.record;
    return null;
  }
  return readClaimedCredentials(options);
}

function writeCredentialsAtomic(credPath: string, record: StoredAdminCredentials): void {
  const dir = path.dirname(credPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
  const tmpPath = `${credPath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmpPath, credPath);
}

export function generateRecoveryKey(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let chunk = '';
    for (let i = 0; i < 4; i++) {
      chunk += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
    }
    groups.push(chunk);
  }
  return `KTS-${groups.join('-')}`;
}

export function normalizeRecoveryKey(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashPasswordScrypt(password: string, saltHex?: string): string {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function stripEnvQuotes(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex || !/^[0-9a-f]+$/i.test(hashHex)) return false;

  const expectedBuf = Buffer.from(hashHex, 'hex');
  const actualBuf = crypto.scryptSync(password, saltHex, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function validateAdminUsername(
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username is required.' };
  }
  const trimmed = raw.trim();
  if (!USERNAME_PATTERN.test(trimmed)) {
    return {
      ok: false,
      error: 'Username must be 3–64 characters using letters, numbers, or . _ @ -',
    };
  }
  return { ok: true, value: trimmed };
}

export function validateAdminPassword(
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < MIN_PASSWORD_LENGTH || raw.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }
  if (raw.trim().length === 0) {
    return { ok: false, error: 'Password cannot be only spaces.' };
  }
  return { ok: true, value: raw };
}

function readClaimedCredentials(options?: AdminAuthOptions): StoredAdminCredentials | null {
  const credPath = getCredentialsFilePath(options);
  if (!fs.existsSync(credPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(credPath, 'utf8')) as Record<string, unknown>;
    if (
      typeof raw.passwordHash === 'string' &&
      raw.passwordHash.startsWith('scrypt:')
    ) {
      const username =
        typeof raw.username === 'string' && raw.username.trim().length > 0
          ? raw.username.trim()
          : DEFAULT_ADMIN_USERNAME;
      return {
        username,
        passwordHash: raw.passwordHash,
        recoveryKeyHash:
          typeof raw.recoveryKeyHash === 'string' && raw.recoveryKeyHash.startsWith('scrypt:')
            ? raw.recoveryKeyHash
            : undefined,
        tokenVersion:
          typeof raw.tokenVersion === 'number' && Number.isFinite(raw.tokenVersion)
            ? raw.tokenVersion
            : 0,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function getActiveTokenVersion(options?: AdminAuthOptions): number | string | null {
  const env = options?.env ?? process.env;
  const state = getAdminCredentialState(options);
  if (state.mode === 'env') {
    const envPassHash = stripEnvQuotes(env.ADMIN_PASSWORD_HASH ?? '');
    const envPassPlain = stripEnvQuotes(env.ADMIN_PASSWORD ?? '');
    const passSource = envPassHash.startsWith('scrypt:') ? envPassHash : envPassPlain;
    const source = `${state.configuredUsername ?? ''}\0${passSource}`;
    return crypto
      .createHmac('sha256', getSessionSecret(options))
      .update(source, 'utf8')
      .digest('base64url')
      .slice(0, 16);
  }
  if (state.mode === 'claimed') {
    const claimed = readClaimedCredentials(options);
    return claimed ? (claimed.tokenVersion ?? 0) : null;
  }
  return null;
}

export function getAdminCredentialState(options?: AdminAuthOptions): {
  mode: AdminCredentialMode;
  configuredUsername: string | null;
  hasRecoveryKey: boolean;
  requiresUsername: boolean;
} {
  const env = options?.env ?? process.env;
  const envUser = stripEnvQuotes(env.ADMIN_USERNAME ?? '');
  const envPassHash = stripEnvQuotes(env.ADMIN_PASSWORD_HASH ?? '');
  const envPassPlain = stripEnvQuotes(env.ADMIN_PASSWORD ?? '');
  const envResetKey = stripEnvQuotes(env.ADMIN_RESET_KEY ?? '');

  if (envPassHash.startsWith('scrypt:') || envPassPlain.length > 0) {
    return {
      mode: 'env',
      configuredUsername: envUser || DEFAULT_ADMIN_USERNAME,
      hasRecoveryKey: false,
      requiresUsername: envUser.length > 0,
    };
  }

  const claimed = readClaimedCredentials(options);
  if (claimed) {
    return {
      mode: 'claimed',
      configuredUsername: claimed.username,
      hasRecoveryKey: Boolean(claimed.recoveryKeyHash) || envResetKey.length > 0,
      requiresUsername: false,
    };
  }

  return {
    mode: 'unclaimed',
    configuredUsername: null,
    hasRecoveryKey: false,
    requiresUsername: false,
  };
}

export function setupInitialAdminPassword(
  passwordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string; recoveryKey: string }
  | { ok: false; status: 400 | 409; error: string } {
  const state = getAdminCredentialState(options);
  if (state.mode !== 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Admin password has already been set. Please sign in instead.',
    };
  }

  const passwordCheck = validateAdminPassword(passwordInput);
  if (!passwordCheck.ok) {
    return { ok: false, status: 400, error: passwordCheck.error };
  }

  const dataDir = getDataDir(options);
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o755 });
  const credPath = getCredentialsFilePath(options);

  const recoveryKey = generateRecoveryKey();
  const nowIso = new Date().toISOString();
  const record: StoredAdminCredentials = {
    username: DEFAULT_ADMIN_USERNAME,
    passwordHash: hashPasswordScrypt(passwordCheck.value),
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(recoveryKey)),
    tokenVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    fs.writeFileSync(credPath, JSON.stringify(record, null, 2) + '\n', {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return {
        ok: false,
        status: 409,
        error: 'Admin password has already been set. Please sign in instead.',
      };
    }
    throw error;
  }

  return { ok: true, username: record.username, recoveryKey };
}

export function verifyAdminPassword(
  passwordInput: unknown,
  options?: AdminAuthOptions,
  usernameInput?: unknown,
):
  | { ok: true; username: string }
  | { ok: false; status: 400 | 401 | 409; error: string } {
  if (typeof passwordInput !== 'string' || !passwordInput) {
    return { ok: false, status: 400, error: 'Password is required.' };
  }

  const env = options?.env ?? process.env;
  const state = getAdminCredentialState(options);

  if (state.mode === 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Admin password has not been set yet.',
    };
  }

  if (state.mode === 'env') {
    const envHash = stripEnvQuotes(env.ADMIN_PASSWORD_HASH ?? '');
    const envPass = stripEnvQuotes(env.ADMIN_PASSWORD ?? '');
    const expectedUsername = state.configuredUsername || DEFAULT_ADMIN_USERNAME;

    if (state.requiresUsername) {
      if (typeof usernameInput !== 'string' || !usernameInput.trim()) {
        return { ok: false, status: 400, error: 'Username is required.' };
      }
      const userMatches = constantTimeEqualStrings(
        usernameInput.trim().toLowerCase(),
        expectedUsername.toLowerCase(),
      );
      const passMatches = envHash.startsWith('scrypt:')
        ? verifyPasswordScrypt(passwordInput, envHash)
        : constantTimeEqualStrings(passwordInput, envPass);
      if (userMatches && passMatches) {
        return { ok: true, username: expectedUsername };
      }
      return { ok: false, status: 401, error: 'Invalid username or password.' };
    }

    const passMatches = envHash.startsWith('scrypt:')
      ? verifyPasswordScrypt(passwordInput, envHash)
      : constantTimeEqualStrings(passwordInput, envPass);

    if (passMatches) {
      return { ok: true, username: expectedUsername };
    }
    return { ok: false, status: 401, error: 'Incorrect password.' };
  }

  const claimed = readClaimedCredentials(options);
  if (!claimed) {
    return { ok: false, status: 401, error: 'Incorrect password.' };
  }

  if (verifyPasswordScrypt(passwordInput, claimed.passwordHash)) {
    return { ok: true, username: claimed.username };
  }

  return { ok: false, status: 401, error: 'Incorrect password.' };
}

export function changeAdminPassword(
  currentPasswordInput: unknown,
  newPasswordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string }
  | { ok: false; status: 400 | 401 | 409; error: string } {
  const state = getAdminCredentialState(options);
  if (state.mode === 'unclaimed') {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }
  if (state.mode === 'env') {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Update it in your hosting environment variables.',
    };
  }

  if (typeof currentPasswordInput !== 'string' || !currentPasswordInput) {
    return { ok: false, status: 400, error: 'Current password is required.' };
  }

  const newPassCheck = validateAdminPassword(newPasswordInput);
  if (!newPassCheck.ok) {
    return { ok: false, status: 400, error: newPassCheck.error };
  }

  const claimed = readClaimedCredentials(options);
  if (!claimed || !verifyPasswordScrypt(currentPasswordInput, claimed.passwordHash)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }

  const updated: StoredAdminCredentials = {
    ...claimed,
    passwordHash: hashPasswordScrypt(newPassCheck.value),
    tokenVersion: (claimed.tokenVersion ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  writeCredentialsAtomic(getCredentialsFilePath(options), updated);
  return { ok: true, username: updated.username };
}

export function regenerateAdminRecoveryKey(
  currentPasswordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; recoveryKey: string }
  | { ok: false; status: 400 | 401 | 409; error: string } {
  const state = getAdminCredentialState(options);
  if (state.mode === 'unclaimed') {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }
  if (state.mode === 'env') {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Recovery keys apply only to dashboard-managed passwords.',
    };
  }

  if (typeof currentPasswordInput !== 'string' || !currentPasswordInput) {
    return { ok: false, status: 400, error: 'Current password is required to generate a recovery key.' };
  }

  const claimed = readClaimedCredentials(options);
  if (!claimed || !verifyPasswordScrypt(currentPasswordInput, claimed.passwordHash)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }

  const newRecoveryKey = generateRecoveryKey();
  const updated: StoredAdminCredentials = {
    ...claimed,
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(newRecoveryKey)),
    updatedAt: new Date().toISOString(),
  };

  writeCredentialsAtomic(getCredentialsFilePath(options), updated);
  return { ok: true, recoveryKey: newRecoveryKey };
}

export function resetAdminPasswordWithRecoveryKey(
  recoveryKeyInput: unknown,
  newPasswordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string; recoveryKey: string }
  | { ok: false; status: 400 | 401 | 409; error: string } {
  const state = getAdminCredentialState(options);
  if (state.mode === 'unclaimed') {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }
  if (state.mode === 'env') {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Update it in your hosting environment variables.',
    };
  }

  if (typeof recoveryKeyInput !== 'string' || recoveryKeyInput.trim().length === 0) {
    return { ok: false, status: 400, error: 'Recovery key is required.' };
  }

  const newPassCheck = validateAdminPassword(newPasswordInput);
  if (!newPassCheck.ok) {
    return { ok: false, status: 400, error: newPassCheck.error };
  }

  const claimed = readClaimedCredentials(options);
  if (!claimed) {
    return { ok: false, status: 401, error: 'Invalid recovery key.' };
  }

  const rawKey = recoveryKeyInput.trim();
  const normalizedInput = normalizeRecoveryKey(rawKey);
  const rawEnvResetKey = ((options?.env ?? process.env).ADMIN_RESET_KEY ?? '').trim();
  const envResetKey = rawEnvResetKey.replace(/^(['"])(.*)\1$/, '$2').trim();
  const normalizedEnvReset = normalizeRecoveryKey(envResetKey);

  const matchesEnvReset =
    envResetKey.length > 0 &&
    (constantTimeEqualStrings(rawKey, envResetKey) ||
      (normalizedEnvReset.length >= 12 &&
        normalizedInput.length >= 12 &&
        constantTimeEqualStrings(normalizedInput, normalizedEnvReset)));
  const matchesStoredRecovery =
    Boolean(claimed.recoveryKeyHash) &&
    normalizedInput.length >= 12 &&
    verifyPasswordScrypt(normalizedInput, claimed.recoveryKeyHash!);

  if (!matchesEnvReset && !matchesStoredRecovery) {
    return {
      ok: false,
      status: 401,
      error:
        'Invalid recovery key. If you are using ADMIN_RESET_KEY, make sure it is saved in this deployment’s environment variables and redeployed.',
    };
  }

  const nextRecoveryKey = generateRecoveryKey();
  const updated: StoredAdminCredentials = {
    ...claimed,
    passwordHash: hashPasswordScrypt(newPassCheck.value),
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(nextRecoveryKey)),
    tokenVersion: (claimed.tokenVersion ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  writeCredentialsAtomic(getCredentialsFilePath(options), updated);
  return { ok: true, username: updated.username, recoveryKey: nextRecoveryKey };
}

export function issueAdminToken(username: string, options?: AdminAuthOptions): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ver = getActiveTokenVersion(options) ?? 0;
  const claims: AdminTokenClaims = {
    sub: username,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
    ver,
  };
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret(options))
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyAdminToken(
  token: string,
  options?: AdminAuthOptions,
): AdminTokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(options))
    .update(encoded, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<AdminTokenClaims>;
    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      typeof decoded.iat !== 'number' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp <= nowSec) {
      return null;
    }
    const state = getAdminCredentialState(options);
    if (!state.configuredUsername || state.configuredUsername !== decoded.sub) {
      return null;
    }
    const activeVer = getActiveTokenVersion(options);
    if (activeVer === null || (decoded.ver ?? 0) !== activeVer) {
      return null;
    }
    return {
      sub: decoded.sub,
      iat: decoded.iat,
      exp: decoded.exp,
      ver: decoded.ver,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function requireAdminAuth(
  request: Request,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string }
  | { ok: false; response: NextResponse } {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Authentication required.' },
        { status: 401 },
      ),
    };
  }

  const claims = verifyAdminToken(token, options);
  if (!claims) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Session expired or invalid. Please sign in again.' },
        { status: 401 },
      ),
    };
  }

  return { ok: true, username: claims.sub };
}

export function getClientIpAddress(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export function isAdminAuthRateLimited(
  bucketKey: string,
  maxAttempts = 10,
  windowMs = 10 * 60 * 1000,
): boolean {
  if (!globalForAdminAuth.__ktsAdminRateLimits) {
    globalForAdminAuth.__ktsAdminRateLimits = new Map<string, number[]>();
  }
  const store = globalForAdminAuth.__ktsAdminRateLimits;
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (store.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxAttempts) {
    store.set(bucketKey, recent);
    return true;
  }
  recent.push(now);
  store.set(bucketKey, recent);
  return false;
}

function getEnvCredentialState(options?: AdminAuthOptions): {
  mode: 'env';
  configuredUsername: string;
  hasRecoveryKey: false;
  requiresUsername: boolean;
} | null {
  const env = options?.env ?? process.env;
  const envUser = stripEnvQuotes(env.ADMIN_USERNAME ?? '');
  const envPassHash = stripEnvQuotes(env.ADMIN_PASSWORD_HASH ?? '');
  const envPassPlain = stripEnvQuotes(env.ADMIN_PASSWORD ?? '');
  if (envPassHash.startsWith('scrypt:') || envPassPlain.length > 0) {
    return {
      mode: 'env',
      configuredUsername: envUser || DEFAULT_ADMIN_USERNAME,
      hasRecoveryKey: false,
      requiresUsername: envUser.length > 0,
    };
  }
  return null;
}

export async function getAdminCredentialStateAsync(options?: AdminAuthOptions): Promise<{
  mode: AdminCredentialMode;
  configuredUsername: string | null;
  hasRecoveryKey: boolean;
  requiresUsername: boolean;
}> {
  const envState = getEnvCredentialState(options);
  if (envState) return envState;

  const envResetKey = stripEnvQuotes((options?.env ?? process.env).ADMIN_RESET_KEY ?? '');
  const claimed = await readClaimedCredentialsAsync(options);
  if (claimed) {
    return {
      mode: 'claimed',
      configuredUsername: claimed.username,
      hasRecoveryKey: Boolean(claimed.recoveryKeyHash) || envResetKey.length > 0,
      requiresUsername: false,
    };
  }

  return {
    mode: 'unclaimed',
    configuredUsername: null,
    hasRecoveryKey: false,
    requiresUsername: false,
  };
}

export async function setupInitialAdminPasswordAsync(
  passwordInput: unknown,
  options?: AdminAuthOptions,
): Promise<
  | { ok: true; username: string; recoveryKey: string }
  | { ok: false; status: 400 | 409; error: string }
> {
  if (!getBlobAuthContext(options)) {
    return setupInitialAdminPassword(passwordInput, options);
  }

  const state = await getAdminCredentialStateAsync(options);
  if (state.mode !== 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Admin password has already been set. Please sign in instead.',
    };
  }

  const passwordCheck = validateAdminPassword(passwordInput);
  if (!passwordCheck.ok) {
    return { ok: false, status: 400, error: passwordCheck.error };
  }

  const recoveryKey = generateRecoveryKey();
  const nowIso = new Date().toISOString();
  const record: StoredAdminCredentials = {
    username: DEFAULT_ADMIN_USERNAME,
    passwordHash: hashPasswordScrypt(passwordCheck.value),
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(recoveryKey)),
    tokenVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const written = await writeClaimedCredentialsToBlob(record, options);
  if (!written) {
    return setupInitialAdminPassword(passwordInput, options);
  }

  // Atomic first-claim-wins check across distributed serverless regions
  const ctx = getBlobAuthContext(options)!;
  const listed = await list({ prefix: ctx.prefix, limit: 100, token: ctx.token });
  const candidates = listed.blobs
    .filter((b) => BLOB_AUTH_FILE_RE.test(b.pathname))
    .sort((a, b) => {
      const diff = getBlobAuthTimestamp(a) - getBlobAuthTimestamp(b);
      if (diff !== 0) return diff;
      return a.pathname.localeCompare(b.pathname);
    });

  if (candidates.length > 0 && candidates[0].pathname !== written.pathname) {
    try {
      await del(written.url, { token: ctx.token });
    } catch {
      // Non-fatal cleanup
    }
    return {
      ok: false,
      status: 409,
      error: 'Admin password has already been set. Please sign in instead.',
    };
  }

  return { ok: true, username: record.username, recoveryKey };
}

export async function verifyAdminPasswordAsync(
  passwordInput: unknown,
  options?: AdminAuthOptions,
  usernameInput?: unknown,
): Promise<
  | { ok: true; username: string }
  | { ok: false; status: 400 | 401 | 409; error: string }
> {
  if (!getBlobAuthContext(options)) {
    return verifyAdminPassword(passwordInput, options, usernameInput);
  }

  if (typeof passwordInput !== 'string' || !passwordInput) {
    return { ok: false, status: 400, error: 'Password is required.' };
  }

  const envState = getEnvCredentialState(options);
  if (envState) {
    return verifyAdminPassword(passwordInput, options, usernameInput);
  }

  const claimed = await readClaimedCredentialsAsync(options);
  if (!claimed) {
    return {
      ok: false,
      status: 409,
      error: 'Admin password has not been set yet.',
    };
  }

  if (verifyPasswordScrypt(passwordInput, claimed.passwordHash)) {
    return { ok: true, username: claimed.username };
  }

  return { ok: false, status: 401, error: 'Incorrect password.' };
}

export async function changeAdminPasswordAsync(
  currentPasswordInput: unknown,
  newPasswordInput: unknown,
  options?: AdminAuthOptions,
): Promise<
  | { ok: true; username: string }
  | { ok: false; status: 400 | 401 | 409; error: string }
> {
  if (!getBlobAuthContext(options)) {
    return changeAdminPassword(currentPasswordInput, newPasswordInput, options);
  }

  if (getEnvCredentialState(options)) {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Update it in your hosting environment variables.',
    };
  }

  if (typeof currentPasswordInput !== 'string' || !currentPasswordInput) {
    return { ok: false, status: 400, error: 'Current password is required.' };
  }

  const newPassCheck = validateAdminPassword(newPasswordInput);
  if (!newPassCheck.ok) {
    return { ok: false, status: 400, error: newPassCheck.error };
  }

  const claimed = await readClaimedCredentialsAsync(options);
  if (!claimed) {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }
  if (!verifyPasswordScrypt(currentPasswordInput, claimed.passwordHash)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }

  const updated: StoredAdminCredentials = {
    ...claimed,
    passwordHash: hashPasswordScrypt(newPassCheck.value),
    tokenVersion: (claimed.tokenVersion ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  const written = await writeClaimedCredentialsToBlob(updated, options);
  if (written) {
    await cleanupSupersededBlobAuthFiles(written.pathname, options);
  }
  return { ok: true, username: updated.username };
}

export async function regenerateAdminRecoveryKeyAsync(
  currentPasswordInput: unknown,
  options?: AdminAuthOptions,
): Promise<
  | { ok: true; recoveryKey: string }
  | { ok: false; status: 400 | 401 | 409; error: string }
> {
  if (!getBlobAuthContext(options)) {
    return regenerateAdminRecoveryKey(currentPasswordInput, options);
  }

  if (getEnvCredentialState(options)) {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Recovery keys apply only to dashboard-managed passwords.',
    };
  }

  if (typeof currentPasswordInput !== 'string' || !currentPasswordInput) {
    return { ok: false, status: 400, error: 'Current password is required to generate a recovery key.' };
  }

  const claimed = await readClaimedCredentialsAsync(options);
  if (!claimed) {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }
  if (!verifyPasswordScrypt(currentPasswordInput, claimed.passwordHash)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }

  const newRecoveryKey = generateRecoveryKey();
  const updated: StoredAdminCredentials = {
    ...claimed,
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(newRecoveryKey)),
    updatedAt: new Date().toISOString(),
  };

  const written = await writeClaimedCredentialsToBlob(updated, options);
  if (written) {
    await cleanupSupersededBlobAuthFiles(written.pathname, options);
  }
  return { ok: true, recoveryKey: newRecoveryKey };
}

export async function resetAdminPasswordWithRecoveryKeyAsync(
  recoveryKeyInput: unknown,
  newPasswordInput: unknown,
  options?: AdminAuthOptions,
): Promise<
  | { ok: true; username: string; recoveryKey: string }
  | { ok: false; status: 400 | 401 | 409; error: string }
> {
  if (!getBlobAuthContext(options)) {
    return resetAdminPasswordWithRecoveryKey(recoveryKeyInput, newPasswordInput, options);
  }

  if (getEnvCredentialState(options)) {
    return {
      ok: false,
      status: 409,
      error:
        'Password is managed by server environment settings (ADMIN_PASSWORD). Update it in your hosting environment variables.',
    };
  }

  if (typeof recoveryKeyInput !== 'string' || recoveryKeyInput.trim().length === 0) {
    return { ok: false, status: 400, error: 'Recovery key is required.' };
  }

  const newPassCheck = validateAdminPassword(newPasswordInput);
  if (!newPassCheck.ok) {
    return { ok: false, status: 400, error: newPassCheck.error };
  }

  const claimed = await readClaimedCredentialsAsync(options);
  if (!claimed) {
    return { ok: false, status: 409, error: 'Admin password has not been set yet.' };
  }

  const rawKey = recoveryKeyInput.trim();
  const normalizedInput = normalizeRecoveryKey(rawKey);
  const envResetKey = stripEnvQuotes((options?.env ?? process.env).ADMIN_RESET_KEY ?? '');
  const normalizedEnvReset = normalizeRecoveryKey(envResetKey);

  const matchesEnvReset =
    envResetKey.length > 0 &&
    (constantTimeEqualStrings(rawKey, envResetKey) ||
      (normalizedEnvReset.length >= 12 &&
        normalizedInput.length >= 12 &&
        constantTimeEqualStrings(normalizedInput, normalizedEnvReset)));
  const matchesStoredRecovery =
    Boolean(claimed.recoveryKeyHash) &&
    normalizedInput.length >= 12 &&
    verifyPasswordScrypt(normalizedInput, claimed.recoveryKeyHash!);

  if (!matchesEnvReset && !matchesStoredRecovery) {
    return {
      ok: false,
      status: 401,
      error:
        'Invalid recovery key. If you are using ADMIN_RESET_KEY, make sure it is saved in this deployment’s environment variables and redeployed.',
    };
  }

  const nextRecoveryKey = generateRecoveryKey();
  const updated: StoredAdminCredentials = {
    ...claimed,
    passwordHash: hashPasswordScrypt(newPassCheck.value),
    recoveryKeyHash: hashPasswordScrypt(normalizeRecoveryKey(nextRecoveryKey)),
    tokenVersion: (claimed.tokenVersion ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  const written = await writeClaimedCredentialsToBlob(updated, options);
  if (written) {
    await cleanupSupersededBlobAuthFiles(written.pathname, options);
  }
  return { ok: true, username: updated.username, recoveryKey: nextRecoveryKey };
}

export async function issueAdminTokenAsync(
  username: string,
  options?: AdminAuthOptions,
): Promise<string> {
  if (!getBlobAuthContext(options) || getEnvCredentialState(options)) {
    return issueAdminToken(username, options);
  }
  const claimed = await readClaimedCredentialsAsync(options);
  const nowSec = Math.floor(Date.now() / 1000);
  const ver = claimed ? (claimed.tokenVersion ?? 0) : 0;
  const claims: AdminTokenClaims = {
    sub: username,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
    ver,
  };
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret(options))
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export async function verifyAdminTokenAsync(
  token: string,
  options?: AdminAuthOptions,
): Promise<AdminTokenClaims | null> {
  if (!getBlobAuthContext(options) || getEnvCredentialState(options)) {
    return verifyAdminToken(token, options);
  }

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(options))
    .update(encoded, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<AdminTokenClaims>;
    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      typeof decoded.iat !== 'number' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp <= nowSec) {
      return null;
    }
    const claimed = await readClaimedCredentialsAsync(options);
    if (!claimed || claimed.username !== decoded.sub) {
      return null;
    }
    const activeVer = claimed.tokenVersion ?? 0;
    if ((decoded.ver ?? 0) !== activeVer) {
      return null;
    }
    return {
      sub: decoded.sub,
      iat: decoded.iat,
      exp: decoded.exp,
      ver: decoded.ver,
    };
  } catch {
    return null;
  }
}

export async function requireAdminAuthAsync(
  request: Request,
  options?: AdminAuthOptions,
): Promise<
  | { ok: true; username: string }
  | { ok: false; response: NextResponse }
> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Authentication required.' },
        { status: 401 },
      ),
    };
  }

  const claims = await verifyAdminTokenAsync(token, options);
  if (!claims) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Session expired or invalid. Please sign in again.' },
        { status: 401 },
      ),
    };
  }

  return { ok: true, username: claims.sub };
}

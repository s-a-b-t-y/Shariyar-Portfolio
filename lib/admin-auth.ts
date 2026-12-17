import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';

const TOKEN_TTL_SECONDS = 12 * 60 * 60;
const USERNAME_PATTERN = /^[a-zA-Z0-9._@-]{3,64}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export type AdminCredentialMode = 'env' | 'claimed' | 'unclaimed';

export interface StoredAdminCredentials {
  username: string;
  passwordHash: string;
  createdAt: string;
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
  const envSecret = (options?.env ?? process.env).ADMIN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  if (!globalForAdminAuth.__ktsAdminSessionSecret) {
    globalForAdminAuth.__ktsAdminSessionSecret = crypto.randomBytes(32);
  }
  return globalForAdminAuth.__ktsAdminSessionSecret;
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

export function validateAdminUsername(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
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

export function validateAdminPassword(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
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
      typeof raw.username === 'string' &&
      raw.username.trim().length > 0 &&
      typeof raw.passwordHash === 'string' &&
      raw.passwordHash.startsWith('scrypt:')
    ) {
      return {
        username: raw.username.trim(),
        passwordHash: raw.passwordHash,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function getAdminCredentialState(options?: AdminAuthOptions): {
  mode: AdminCredentialMode;
  configuredUsername: string | null;
} {
  const env = options?.env ?? process.env;
  const envUser = env.ADMIN_USERNAME?.trim() ?? '';
  const envPassHash = env.ADMIN_PASSWORD_HASH?.trim() ?? '';
  const envPassPlain = env.ADMIN_PASSWORD ?? '';

  if (envUser && (envPassHash.startsWith('scrypt:') || envPassPlain.length > 0)) {
    return { mode: 'env', configuredUsername: envUser };
  }

  const claimed = readClaimedCredentials(options);
  if (claimed) {
    return { mode: 'claimed', configuredUsername: claimed.username };
  }

  return { mode: 'unclaimed', configuredUsername: null };
}

export function setupInitialAdminCredentials(
  usernameInput: unknown,
  passwordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string }
  | { ok: false; status: 400 | 409; error: string } {
  const state = getAdminCredentialState(options);
  if (state.mode !== 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Admin credentials have already been configured. Please sign in instead.',
    };
  }

  const usernameCheck = validateAdminUsername(usernameInput);
  if (!usernameCheck.ok) {
    return { ok: false, status: 400, error: usernameCheck.error };
  }

  const passwordCheck = validateAdminPassword(passwordInput);
  if (!passwordCheck.ok) {
    return { ok: false, status: 400, error: passwordCheck.error };
  }

  const dataDir = getDataDir(options);
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o755 });
  const credPath = getCredentialsFilePath(options);

  const record: StoredAdminCredentials = {
    username: usernameCheck.value,
    passwordHash: hashPasswordScrypt(passwordCheck.value),
    createdAt: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(credPath, JSON.stringify(record, null, 2), {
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
        error: 'Admin credentials have already been configured. Please sign in instead.',
      };
    }
    throw error;
  }

  return { ok: true, username: record.username };
}

export function verifyAdminCredentials(
  usernameInput: unknown,
  passwordInput: unknown,
  options?: AdminAuthOptions,
):
  | { ok: true; username: string }
  | { ok: false; status: 400 | 401 | 409; error: string } {
  if (typeof usernameInput !== 'string' || typeof passwordInput !== 'string') {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }

  const trimmedUsername = usernameInput.trim();
  if (!trimmedUsername || !passwordInput) {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }

  const env = options?.env ?? process.env;
  const state = getAdminCredentialState(options);

  if (state.mode === 'unclaimed') {
    return {
      ok: false,
      status: 409,
      error: 'Admin account has not been created yet.',
    };
  }

  if (state.mode === 'env') {
    const envUser = env.ADMIN_USERNAME?.trim() ?? '';
    const envHash = env.ADMIN_PASSWORD_HASH?.trim() ?? '';
    const envPass = env.ADMIN_PASSWORD ?? '';

    const userMatches = constantTimeEqualStrings(trimmedUsername, envUser);
    const passMatches = envHash.startsWith('scrypt:')
      ? verifyPasswordScrypt(passwordInput, envHash)
      : constantTimeEqualStrings(passwordInput, envPass);

    if (userMatches && passMatches) {
      return { ok: true, username: envUser };
    }
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  const claimed = readClaimedCredentials(options);
  if (!claimed) {
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  const userMatches = constantTimeEqualStrings(trimmedUsername, claimed.username);
  const passMatches = verifyPasswordScrypt(passwordInput, claimed.passwordHash);

  if (userMatches && passMatches) {
    return { ok: true, username: claimed.username };
  }

  return { ok: false, status: 401, error: 'Invalid username or password.' };
}

export function issueAdminToken(username: string, options?: AdminAuthOptions): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims: AdminTokenClaims = {
    sub: username,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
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
    // If credential source changed (e.g. env overrides claimed user), ensure subject still matches active configured user
    const state = getAdminCredentialState(options);
    if (!state.configuredUsername || state.configuredUsername !== decoded.sub) {
      return null;
    }
    return {
      sub: decoded.sub,
      iat: decoded.iat,
      exp: decoded.exp,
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

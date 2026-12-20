import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  changeAdminPassword,
  getAdminCredentialState,
  issueAdminToken,
  regenerateAdminRecoveryKey,
  resetAdminPasswordWithRecoveryKey,
  setupInitialAdminPassword,
  verifyAdminPassword,
  verifyAdminToken,
} from './admin-auth';

test('password-only setup claims credentials atomically once and blocks second claim', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-auth-'));
  const secret = crypto.randomBytes(32);

  try {
    const initial = getAdminCredentialState({ dataDir: tmpData, env: {} });
    assert.equal(initial.mode, 'unclaimed');
    assert.equal(initial.hasRecoveryKey, false);

    const badPass = setupInitialAdminPassword('short', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(badPass.ok, false);
    if (!badPass.ok) assert.equal(badPass.status, 400);

    const claimed = setupInitialAdminPassword('Cinematic#2026', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(claimed.ok, true);
    if (!claimed.ok) return;
    assert.match(claimed.recoveryKey, /^KTS-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const secondClaim = setupInitialAdminPassword('Override#9999', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) assert.equal(secondClaim.status, 409);

    const wrongLogin = verifyAdminPassword('WrongPassword!', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(wrongLogin.ok, false);

    const goodLogin = verifyAdminPassword('Cinematic#2026', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(goodLogin.ok, true);

    const token = issueAdminToken('admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    const verified = verifyAdminToken(token, {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    assert.equal(verified?.sub, 'admin');

    const tampered = `${token.slice(0, -4)}aaaa`;
    assert.equal(
      verifyAdminToken(tampered, { dataDir: tmpData, env: {}, sessionSecret: secret }),
      null,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('change password invalidates previous session tokens and updates login password', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-change-'));
  const secret = crypto.randomBytes(32);

  try {
    const claimed = setupInitialAdminPassword('OldPass#2026', { dataDir: tmpData, env: {} });
    assert.equal(claimed.ok, true);

    const oldToken = issueAdminToken('admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    assert.ok(verifyAdminToken(oldToken, { dataDir: tmpData, env: {}, sessionSecret: secret }));

    const wrongCurrent = changeAdminPassword('Nope#1234', 'NewPass#2027', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(wrongCurrent.ok, false);
    if (!wrongCurrent.ok) assert.equal(wrongCurrent.status, 401);

    const changed = changeAdminPassword('OldPass#2026', 'NewPass#2027', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(changed.ok, true);

    // Old token invalidated immediately
    assert.equal(
      verifyAdminToken(oldToken, { dataDir: tmpData, env: {}, sessionSecret: secret }),
      null,
    );

    const newToken = issueAdminToken('admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    assert.ok(verifyAdminToken(newToken, { dataDir: tmpData, env: {}, sessionSecret: secret }));

    assert.equal(
      verifyAdminPassword('OldPass#2026', { dataDir: tmpData, env: {} }).ok,
      false,
    );
    assert.equal(
      verifyAdminPassword('NewPass#2027', { dataDir: tmpData, env: {} }).ok,
      true,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('forgot-password reset requires valid recovery key, rotates key, and invalidates old tokens', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-reset-'));
  const secret = crypto.randomBytes(32);

  try {
    const claimed = setupInitialAdminPassword('InitialPass#1', { dataDir: tmpData, env: {} });
    assert.equal(claimed.ok, true);
    if (!claimed.ok) return;

    const oldToken = issueAdminToken('admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });

    const badReset = resetAdminPasswordWithRecoveryKey('KTS-AAAA-BBBB-CCCC-DDDD', 'ResetPass#2', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(badReset.ok, false);
    if (!badReset.ok) assert.equal(badReset.status, 401);

    // Accepts lowercase / stripped spaces or dashes
    const normalizedInput = claimed.recoveryKey.toLowerCase().replace(/-/g, ' ');
    const resetOk = resetAdminPasswordWithRecoveryKey(normalizedInput, 'ResetPass#2', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(resetOk.ok, true);
    if (!resetOk.ok) return;
    assert.notEqual(resetOk.recoveryKey, claimed.recoveryKey);

    // Old recovery key no longer works
    const replayFail = resetAdminPasswordWithRecoveryKey(claimed.recoveryKey, 'ReplayPass#3', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(replayFail.ok, false);

    // Old token invalidated
    assert.equal(
      verifyAdminToken(oldToken, { dataDir: tmpData, env: {}, sessionSecret: secret }),
      null,
    );

    // New password works
    assert.equal(verifyAdminPassword('ResetPass#2', { dataDir: tmpData, env: {} }).ok, true);

    // Regenerate recovery key requires current password
    assert.equal(
      regenerateAdminRecoveryKey('WrongPass', { dataDir: tmpData, env: {} }).ok,
      false,
    );
    const rotated = regenerateAdminRecoveryKey('ResetPass#2', { dataDir: tmpData, env: {} });
    assert.equal(rotated.ok, true);
    if (!rotated.ok) return;
    assert.notEqual(rotated.recoveryKey, resetOk.recoveryKey);
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('configured environment password overrides claimed fallback credentials (even without ADMIN_USERNAME)', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-env-'));
  const secret = crypto.randomBytes(32);

  try {
    setupInitialAdminPassword('LocalPass#123', { dataDir: tmpData, env: {} });

    const env = {
      ADMIN_PASSWORD: 'EnvMasterPassword!99',
    };

    const state = getAdminCredentialState({ dataDir: tmpData, env });
    assert.equal(state.mode, 'env');
    assert.equal(state.configuredUsername, 'admin');

    assert.equal(verifyAdminPassword('LocalPass#123', { dataDir: tmpData, env }).ok, false);
    assert.equal(verifyAdminPassword('EnvMasterPassword!99', { dataDir: tmpData, env }).ok, true);

    const token = issueAdminToken('admin', { dataDir: tmpData, env, sessionSecret: secret });
    assert.ok(verifyAdminToken(token, { dataDir: tmpData, env, sessionSecret: secret }));

    // Rotating ADMIN_PASSWORD invalidates existing token
    const nextEnv = { ADMIN_PASSWORD: 'EnvRotatedPassword!100' };
    assert.equal(verifyAdminToken(token, { dataDir: tmpData, env: nextEnv, sessionSecret: secret }), null);

    // Changing password via dashboard is blocked while env var manages it
    assert.equal(
      changeAdminPassword('EnvMasterPassword!99', 'Another#1234', { dataDir: tmpData, env }).ok,
      false,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('ADMIN_RESET_KEY resets claimed password even with wrapping quotes or normalized spacing/case', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-env-reset-'));
  const secret = crypto.randomBytes(32);

  try {
    const claimed = setupInitialAdminPassword('OriginalPass#1', { dataDir: tmpData, env: {} });
    assert.equal(claimed.ok, true);

    const oldToken = issueAdminToken('admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });

    const env = {
      ADMIN_RESET_KEY: '"KTS-RESET-WN2J-VHZB-FA5D-7XQW"',
    };

    const bad = resetAdminPasswordWithRecoveryKey('KTS-RESET-WRONG-0000-0000', 'NewPass#2', {
      dataDir: tmpData,
      env,
    });
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.status, 401);

    const ok = resetAdminPasswordWithRecoveryKey('kts reset wn2j vhzb fa5d 7xqw', 'NewPass#2', {
      dataDir: tmpData,
      env,
    });
    assert.equal(ok.ok, true);
    assert.equal(verifyAdminPassword('NewPass#2', { dataDir: tmpData, env }).ok, true);
    assert.equal(
      verifyAdminToken(oldToken, { dataDir: tmpData, env, sessionSecret: secret }),
      null,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('developer-locked ADMIN_USERNAME and ADMIN_PASSWORD require both values and block UI resets/changes', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-locked-'));
  const secret = crypto.randomBytes(32);

  try {
    const env = {
      ADMIN_USERNAME: '"ShariyarStudio"',
      ADMIN_PASSWORD: '"FixedDevPass#2026"',
    };

    const state = getAdminCredentialState({ dataDir: tmpData, env });
    assert.equal(state.mode, 'env');
    assert.equal(state.requiresUsername, true);
    assert.equal(state.configuredUsername, 'ShariyarStudio');
    assert.equal(state.hasRecoveryKey, false);

    // Missing or wrong username rejected
    assert.equal(
      verifyAdminPassword('FixedDevPass#2026', { dataDir: tmpData, env }).ok,
      false,
    );
    assert.equal(
      verifyAdminPassword('FixedDevPass#2026', { dataDir: tmpData, env }, 'wronguser').ok,
      false,
    );

    // Wrong password with valid username rejected
    assert.equal(
      verifyAdminPassword('WrongPass#99', { dataDir: tmpData, env }, 'ShariyarStudio').ok,
      false,
    );

    // Valid username (case-insensitive trimmed) + password succeeds
    const ok = verifyAdminPassword(
      'FixedDevPass#2026',
      { dataDir: tmpData, env },
      ' shariyarstudio ',
    );
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.username, 'ShariyarStudio');

    // Token invalidated if developer rotates username or password
    const token = issueAdminToken('ShariyarStudio', {
      dataDir: tmpData,
      env,
      sessionSecret: secret,
    });
    assert.ok(verifyAdminToken(token, { dataDir: tmpData, env, sessionSecret: secret }));
    assert.equal(
      verifyAdminToken(token, {
        dataDir: tmpData,
        env: { ...env, ADMIN_USERNAME: 'NewAdminUser' },
        sessionSecret: secret,
      }),
      null,
    );

    // Password change & reset are strictly locked in env mode
    assert.equal(
      changeAdminPassword('FixedDevPass#2026', 'Another#1234', { dataDir: tmpData, env }).ok,
      false,
    );
    assert.equal(
      resetAdminPasswordWithRecoveryKey('KTS-AAAA-BBBB-CCCC-DDDD', 'Another#1234', {
        dataDir: tmpData,
        env,
      }).ok,
      false,
    );
    assert.equal(
      regenerateAdminRecoveryKey('FixedDevPass#2026', { dataDir: tmpData, env }).ok,
      false,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

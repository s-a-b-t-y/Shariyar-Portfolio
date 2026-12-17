import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getAdminCredentialState,
  issueAdminToken,
  setupInitialAdminCredentials,
  verifyAdminCredentials,
  verifyAdminToken,
} from './admin-auth';

test('first-run setup claims credentials atomically once and blocks second claim', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-auth-'));
  const secret = crypto.randomBytes(32);

  try {
    const initial = getAdminCredentialState({ dataDir: tmpData, env: {} });
    assert.equal(initial.mode, 'unclaimed');

    const badPass = setupInitialAdminCredentials('director', 'short', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(badPass.ok, false);
    if (!badPass.ok) assert.equal(badPass.status, 400);

    const claimed = setupInitialAdminCredentials('thanvir_admin', 'Cinematic#2026', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(claimed.ok, true);

    const secondClaim = setupInitialAdminCredentials('attacker', 'Override#9999', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) assert.equal(secondClaim.status, 409);

    const wrongLogin = verifyAdminCredentials('thanvir_admin', 'WrongPassword!', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(wrongLogin.ok, false);

    const goodLogin = verifyAdminCredentials('thanvir_admin', 'Cinematic#2026', {
      dataDir: tmpData,
      env: {},
    });
    assert.equal(goodLogin.ok, true);

    const token = issueAdminToken('thanvir_admin', {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    const verified = verifyAdminToken(token, {
      dataDir: tmpData,
      env: {},
      sessionSecret: secret,
    });
    assert.equal(verified?.sub, 'thanvir_admin');

    const tampered = `${token.slice(0, -4)}aaaa`;
    assert.equal(
      verifyAdminToken(tampered, { dataDir: tmpData, env: {}, sessionSecret: secret }),
      null,
    );
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('configured environment variables override claimed fallback credentials', () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'kts-admin-env-'));

  try {
    setupInitialAdminCredentials('local_user', 'LocalPass#123', {
      dataDir: tmpData,
      env: {},
    });

    const env = {
      ADMIN_USERNAME: 'env_director',
      ADMIN_PASSWORD: 'EnvMasterPassword!99',
    };

    const state = getAdminCredentialState({ dataDir: tmpData, env });
    assert.equal(state.mode, 'env');
    assert.equal(state.configuredUsername, 'env_director');

    const oldFail = verifyAdminCredentials('local_user', 'LocalPass#123', {
      dataDir: tmpData,
      env,
    });
    assert.equal(oldFail.ok, false);

    const envOk = verifyAdminCredentials('env_director', 'EnvMasterPassword!99', {
      dataDir: tmpData,
      env,
    });
    assert.equal(envOk.ok, true);
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

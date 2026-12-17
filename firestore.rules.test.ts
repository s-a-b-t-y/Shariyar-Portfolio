import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesSource = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf8',
);

test('Dirty Dozen & Eight Pillars structural security assertions', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesSource, /function isValidId\(id\)/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /isValidPortfolioSettings\(incoming\(\)\)/);
  assert.match(rulesSource, /isValidShoot\(incoming\(\)\)/);
  assert.match(rulesSource, /isValidMediaAsset\(incoming\(\)\)/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesSource, /allow get: if isValidId\(settingsId\) && \(resource == null \|\| existing\(\)\.published == true \|\| isAdmin\(\)\);/);
  assert.match(rulesSource, /allow list: if existing\(\)\.published == true \|\| isAdmin\(\);/);
  assert.match(rulesSource, /allow list: if existing\(\)\.available == true \|\| isAdmin\(\);/);
  assert.match(rulesSource, /match \/admins\/\{userId\}[\s\S]*allow list, write: if false;/);
});

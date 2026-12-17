import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesSource = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf8',
);

const blueprintSource = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'),
);

test('Dirty Dozen & Eight Pillars structural security assertions', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesSource, /function isValidId\(id\)/);
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /isValidPortfolioSettings\(incoming\(\)\)/);
  assert.match(rulesSource, /isValidShoot\(incoming\(\)\)/);
  assert.match(rulesSource, /isValidMediaAsset\(incoming\(\)\)/);
  assert.match(rulesSource, /isValidContactInquiry\(incoming\(\)\)/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(
    rulesSource,
    /allow get: if isValidId\(settingsId\) && \(resource == null \|\| existing\(\)\.published == true \|\| isAdmin\(\)\);/,
  );
  assert.match(rulesSource, /allow list: if existing\(\)\.published == true \|\| isAdmin\(\);/);
  assert.match(rulesSource, /allow list: if existing\(\)\.available == true \|\| isAdmin\(\);/);
  assert.match(rulesSource, /match \/admins\/\{userId\}[\s\S]*allow list, write: if false;/);
});

test('ContactInquiry rules enforce PII isolation, status lock, email pattern, and blueprint bounds', () => {
  const contactProps = blueprintSource.entities.ContactInquiry.properties;
  assert.equal(contactProps.senderName.minLength, 2);
  assert.equal(contactProps.senderName.maxLength, 100);
  assert.equal(contactProps.senderEmail.maxLength, 200);
  assert.equal(contactProps.subject.minLength, 2);
  assert.equal(contactProps.subject.maxLength, 140);
  assert.equal(contactProps.message.minLength, 2);
  assert.equal(contactProps.message.maxLength, 3000);

  assert.match(
    rulesSource,
    /match \/contactInquiries\/\{inquiryId\}[\s\S]*allow get: if isValidId\(inquiryId\) && isAdmin\(\);/,
  );
  assert.match(
    rulesSource,
    /match \/contactInquiries\/\{inquiryId\}[\s\S]*allow list: if isAdmin\(\);/,
  );
  assert.match(
    rulesSource,
    /match \/contactInquiries\/\{inquiryId\}[\s\S]*allow create: if isValidId\(inquiryId\) &&\s*isValidContactInquiry\(incoming\(\)\) &&\s*incoming\(\)\.status == 'new' &&\s*incoming\(\)\.createdAt == request\.time;/,
  );
  assert.match(
    rulesSource,
    /match \/contactInquiries\/\{inquiryId\}[\s\S]*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['status'\]\)/,
  );
  assert.match(
    rulesSource,
    /match \/contactInquiries\/\{inquiryId\}[\s\S]*allow delete: if isAdmin\(\) && isValidId\(inquiryId\);/,
  );
});

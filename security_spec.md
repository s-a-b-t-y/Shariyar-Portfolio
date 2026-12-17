# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Public portfolio visitors may only read `portfolioSettings` documents where `published == true`, `shoots` documents where `published == true`, and `mediaAssets` documents where `available == true`.
2. Draft shoots (`published == false`) and unavailable media assets (`available == false`) are strictly hidden from unauthenticated reads and list queries.
3. All writes (`create`, `update`, `delete`) across `portfolioSettings`, `shoots`, and `mediaAssets` require a verified administrator (`isAdmin()` + `email_verified == true`).
4. Public visitors may `create` documents in `/contactInquiries/{inquiryId}` ONLY when `status == 'new'`, `createdAt == request.time`, email fields match the email regex, all string lengths match the blueprint limits, and no shadow fields are included.
5. PII Isolation: `contactInquiries` (`senderName`, `senderEmail`, `message`, `recipientEmail`) are strictly private — `get`, `list`, `update`, and `delete` are restricted exclusively to `isAdmin()`. Admin updates may only mutate `status` (`new` -> `reviewed`) with all inquiry content and `createdAt` immutable.
6. Every document ID must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).
7. `admins/{uid}` documents are never writable from client SDKs (`allow write: if false`).

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated create on `/shoots/evil-shoot` -> `PERMISSION_DENIED`
2. Unverified-email admin spoofing (`email_verified == false`) write on `/portfolioSettings/default` -> `PERMISSION_DENIED`
3. Non-admin authenticated user attempting write on `/mediaAssets/asset-1` -> `PERMISSION_DENIED`
4. Shadow field injection (`isVerified: true`) in `shoots` or `contactInquiries` create/update -> `PERMISSION_DENIED`
5. Path ID poisoning (`1500`-char document ID or invalid characters) on `/shoots/{id}` or `/contactInquiries/{id}` -> `PERMISSION_DENIED`
6. Unauthenticated read (`get` or `list`) of `/contactInquiries/{inquiryId}` (PII leak attempt) -> `PERMISSION_DENIED`
7. Visitor `contactInquiries` create attempting state shortcutting (`status: 'reviewed'`) -> `PERMISSION_DENIED`
8. Visitor `contactInquiries` create with malformed email (`senderEmail: 'bad-email'`) or oversized message (`> 3000` chars) -> `PERMISSION_DENIED`
9. Client timestamp tampering (`createdAt` != `request.time`) on `shoots` or `contactInquiries` -> `PERMISSION_DENIED`
10. Visitor or non-admin attempting `update` or `delete` on `/contactInquiries/{inquiryId}` -> `PERMISSION_DENIED`
11. Unbounded string / array payload (`bio` > 4000 chars or `socialLinks` > 10 items) -> `PERMISSION_DENIED`
12. Privilege escalation write to `/admins/{uid}` by authenticated user -> `PERMISSION_DENIED`

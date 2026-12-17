# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Public portfolio visitors may only read `portfolioSettings` documents where `published == true`, `shoots` documents where `published == true`, and `mediaAssets` documents where `available == true`.
2. Draft shoots (`published == false`) and unavailable media assets (`available == false`) are strictly hidden from unauthenticated reads and list queries.
3. All writes (`create`, `update`, `delete`) across `portfolioSettings`, `shoots`, and `mediaAssets` require a verified administrator (`isAdmin()` + `email_verified == true`).
4. Every document ID must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).
5. Every write payload must satisfy strict `keys().hasAll(...)` + `keys().hasOnly(...)` schema validation, string `.size()` bounds, `createdAt` immutability, and server timestamp integrity (`request.time`).
6. `admins/{uid}` documents are never writable from client SDKs (`allow write: if false`).

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated create on `/shoots/evil-shoot` -> `PERMISSION_DENIED`
2. Unverified-email admin spoofing (`email_verified == false`) write on `/portfolioSettings/default` -> `PERMISSION_DENIED`
3. Non-admin authenticated user attempting write on `/mediaAssets/asset-1` -> `PERMISSION_DENIED`
4. Shadow field injection (`isVerified: true`) in `shoots` create/update -> `PERMISSION_DENIED`
5. Path ID poisoning (`1500`-char document ID or invalid characters) on `/shoots/{id}` -> `PERMISSION_DENIED`
6. Unauthenticated read of draft shoot (`published == false`) -> `PERMISSION_DENIED`
7. Unauthenticated list query on `/shoots` without `published == true` constraint -> `PERMISSION_DENIED`
8. Unauthenticated read of unavailable asset (`available == false`) -> `PERMISSION_DENIED`
9. Client timestamp tampering (`createdAt` != `request.time`) -> `PERMISSION_DENIED`
10. Modifying immutable `createdAt` or `slug` during `shoots` update -> `PERMISSION_DENIED`
11. Unbounded string / array payload (`bio` > 4000 chars or `socialLinks` > 10 items) -> `PERMISSION_DENIED`
12. Privilege escalation write to `/admins/{uid}` by authenticated user -> `PERMISSION_DENIED`

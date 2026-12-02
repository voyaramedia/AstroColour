# AstroColour Firestore Security Specification (Phase 0)

## Data Invariants
1. **Identity & Ownership**: Every user document `/users/{userId}` and subcollection document (`/users/{userId}/private/{docId}`, `/users/{userId}/wardrobe/{itemId}`, `/users/{userId}/savedOutfits/{savedId}`, `/users/{userId}/calendar/{entryId}`, `/users/{userId}/notifications/{notifId}`, `/users/{userId}/briefCache/{dateKey}`) MUST enforce `userId == request.auth.uid` on write and require parent `/users/{userId}` to exist for subcollections (except admin actions).
2. **PII Isolation**: Email, birth date/time/place, gender, height, profession, lifestyle, and WhatsApp numbers live strictly in `/users/{userId}/private/info` and are readable only by the owning user (`isOwner(userId)`) or a verified admin (`isAdmin()`).
3. **Privilege & Role Integrity**: Users cannot elevate themselves to admin, cannot set `suspended: true/false` after creation (only `isAdmin()` can toggle `suspended` or change another user's tier), and admins are verified solely via `/admins/{uid}` or verified runtime/owner email with `request.auth.token.email_verified == true`.
4. **Temporal & Immutable Integrity**: `createdAt == request.time` on creation and `createdAt == existing().createdAt` on update; `updatedAt == request.time` on every create and update. `userId` and `id` are immutable.
5. **Terminal State Locking**: Calendar entries marked `status == 'worn'` cannot be reverted or modified by non-admins; payments are create-only for the owning user (`status == 'paid'`) and immutable thereafter unless modified by an admin.
6. **Volumetric & Type Bounds**: Every string has `.size()` bounds, every list has `.size()` and first-element type guards, and every document ID matches `^[a-zA-Z0-9_-]+$`.

## The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on User Create**: Creating `/users/{uid}` with an extra ghost key `isAdmin: true` or `role: 'master_owner'`.
2. **Identity Spoofing on Wardrobe Create**: User A creating `/users/{userA}/wardrobe/{id}` with `userId: userB`.
3. **Cross-Tenant Subcollection Write**: User A creating `/users/{userB}/wardrobe/{id}` even with `userId: userA`.
4. **Unverified Email Spoofing Admin**: Authenticated user with `email: 'themayurpawar21@gmail.com'` and `email_verified: false` reading `/payments`.
5. **PII Blanket Read**: User A reading `/users/{userB}/private/info`.
6. **Self-Unsuspend / Tier Tampering Bypass**: Suspended User A updating `/users/{userA}` to set `suspended: false`.
7. **Timestamp Forgery**: Creating a wardrobe item with backdated `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
8. **Immutable Field Mutation**: Updating a wardrobe item's `userId` or `createdAt`.
9. **Terminal State Bypass on Calendar**: Updating a calendar entry whose `status` is already `'worn'` back to `'planned'`.
10. **Denial-of-Wallet Oversized String**: Creating a wardrobe item with a 300KB `name` or `imageUrl` exceeding `maxLength`.
11. **Path ID Poisoning**: Creating `/users/{uid}/wardrobe/bad$id!with*chars` or >128 chars.
12. **Unfiltered List Scraping**: User A querying `collectionGroup('wardrobe')` or `/payments` without filtering to `userId == userA`.

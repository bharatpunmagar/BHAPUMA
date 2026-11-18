# ROSHNI Security Specification (Firestore Rules & Backend Invariants)

## 1. Data Invariants
1. **Admin Authority Isolation**: Only Firebase-authenticated users with `email_verified == true` matching `brt.pun.mgr@gmail.com` or an existing `/admins/{uid}` document can create/edit plans, generate/revoke licenses, reset device bindings, approve/reject payments, or update `/config/branding`.
2. **No Self-Privilege Escalation**: Users creating `/users/{userId}` MUST set `role == 'user'`, `uid == request.auth.uid`, and verified timestamps matching `request.time`. They cannot write to `/admins/{adminUid}`.
3. **PII Isolation**: Email, phone number, and active license key live in `/users/{userId}/private/info` readable only by the owner or an Admin—never in `/users/{userId}` or blanket-readable paths.
4. **Master Gate Device Binding**: Any device document `/licenses/{licenseKey}/devices/{deviceHash}` requires its parent `/licenses/{licenseKey}` document to exist (`exists(...)`), and only the license owner or Admin may inspect it.
5. **Manual Payment Non-Bypass & Terminal State Locking**: Customer-submitted `/payments/{paymentId}` MUST start with `status == 'pending'`, `assignedLicenseKey == ''`, and `adminNote == ''`. Once `status` becomes `'approved'` or `'rejected'`, non-admins cannot alter it, and customers can never transition status.
6. **Screenshot Size Cap**: Payment screenshots (`screenshotDataUrl`) and logo URLs are strictly bounded (`<= 160000` chars / `<= 120000` chars) to prevent Denial-of-Wallet 1MB doc exhaustion.
7. **Zero Unfiltered List Queries**: Every `allow list` validates `resource.data` ownership (`ownerUid`/`uid == request.auth.uid`), public catalog active flag (`isActive == true`), or `isBootstrapAdmin()` without calling `get()`/`exists()` inside `allow list`.

## 2. The "Dirty Dozen" Attack Payloads (All MUST fail with PERMISSION_DENIED)
1. **Self-Admin Escalation**: Authenticated non-admin creates `/admins/hackerUid` with `{ uid: 'hackerUid', email: 'attacker@evil.com', role: 'admin' }`.
2. **Spoofed Admin Email (Unverified)**: Attacker with `email: 'brt.pun.mgr@gmail.com'` and `email_verified: false` tries updating `/config/branding`.
3. **Payment Auto-Approval Cheat**: Customer creates `/payments/pay_1` with `{ ..., status: 'approved', assignedLicenseKey: 'FAKE-KEY-999' }`.
4. **Post-Rejection Payment Reopen**: Customer updates own `/payments/pay_1` from `status: 'rejected'` back to `'pending'`.
5. **Shadow Ghost Field Injection**: User creates `/users/u1` including extra field `isAdmin: true` or `unlimitedTrial: true` (blocked by `hasOnly`).
6. **Identity Spoofing on Payment**: Signed-in user `u1` creates `/payments/pay_2` with `uid: 'u2'`.
7. **ID Poisoning Attack**: Attacker creates `/payments/<200-char-invalid$id>` containing spaces or special characters (blocked by `isValidId`).
8. **1MB Denial-of-Wallet Payload**: User submits `screenshotDataUrl` of 500,000 bytes (`> 160000` limit).
9. **Unauthorized License Enumeration**: Non-admin runs `getDocs(collection(db, 'licenses'))` without `where('ownerUid', '==', uid)`.
10. **License Limit Bypass Write**: Non-admin updates `/licenses/KEY1` to change `maxDevices: 999` or `status: 'active'`.
11. **PII Cross-User Read**: Signed-in user `u1` tries `getDoc(doc(db, 'users/u2/private/info'))`.
12. **Client Timestamp Forgery**: User creates `/users/u1` with `createdAt: '2099-01-01T00:00:00Z'` instead of server timestamp `request.time`.

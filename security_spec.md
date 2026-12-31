# Security Specification — 家流水 Firestore Rules

## 1. Data Invariants
1. Every document lives strictly under `/users/{userId}/...` and belongs solely to that authenticated, email-verified user (`request.auth.uid == userId`).
2. Cross-user reads, writes, and list queries are unconditionally denied.
3. No document may carry shadow/unlisted keys on creation (`hasAll` + `hasOnly`).
4. Every update validates types/sizes via `isValid[Entity](incoming())`, uses explicit action branches with `affectedKeys().hasOnly(...)`, and keeps `ownerId` and `createdAt` immutable.
5. `createdAt == request.time` on creation; `updatedAt == request.time` on creation and update.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters.
7. Monetary `amount` must be strictly positive (`> 0`) and bounded (`<= 100000000`).
8. Bounded arrays (`members`, `ledgers`, `highlights`, `suggestions`) enforce max size and first-element string type check when non-empty.
9. Once a `pendingItems` document reaches terminal status (`confirmed` or `ignored`), no further updates are permitted.

## 2. Dirty Dozen Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Cross-user read**: Authenticated user B reads `/users/A/transactions/t1`.
2. **Unverified email write**: Authenticated user with `email_verified: false` creates a transaction.
3. **Owner spoofing**: User A creates `/users/A/transactions/t1` with `ownerId: "B"`.
4. **Shadow field injection**: User A creates transaction with extra key `isAdmin: true`.
5. **Poisoned document ID**: User A creates `/users/A/transactions/../../bad!id`.
6. **Negative/zero amount**: User A creates transaction with `amount: -50`.
7. **Oversized string DoS**: User A creates transaction with 5,000-character `note`.
8. **Forged client timestamp**: User A creates transaction with backdated `createdAt`.
9. **Immutable owner overwrite**: User A updates transaction changing `ownerId` to `"B"`.
10. **Terminal state resurrection**: User A updates `pendingItems/p1` from `status: "confirmed"` back to `status: "pending"`.
11. **Unbounded array injection**: User A updates `settings/main` with 25 entries in `members`.
12. **Blanket list query**: User B runs `list` on `/users/A/transactions`.

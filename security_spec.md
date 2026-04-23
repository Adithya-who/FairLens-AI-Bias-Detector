# FairLens Security Specification

## Data Invariants
1. A user can only access and modify their own `UserProfile`.
2. An `Audit` must have a valid `auditorId` matching the creator's UID.
3. `Audit` results (score, risk) and `BiasAlert` findings are immutable after creation by the auditor, except for status updates or archivals (if implemented).
4. `auditorId` on an `Audit` cannot be changed after creation.
5. `BiasAlert` documents must reside under an `Audit` that the user has access to.

## The Dirty Dozen Payloads

### 1. Identity Spoofing (UserProfile)
Attempt to create a profile for another user.
**Payload:** `{ "uid": "victim_uid", "email": "attacker@evil.com", "role": "CHIEF_ETHICS_OFFICER", "orgId": "ORG-EVIL" }`
**Target:** `users/victim_uid`
**Action:** `create`
**Expected:** `PERMISSION_DENIED`

### 2. Privilege Escalation (UserProfile)
Auditor attempts to upgrade their own role to Chief Ethics Officer.
**Payload:** `{ "role": "CHIEF_ETHICS_OFFICER" }`
**Target:** `users/attacker_uid`
**Action:** `update`
**Expected:** `PERMISSION_DENIED` (if roles are managed by admin/system)

### 3. Orphaned Audit
Attempt to create an audit with a non-existent auditor ID.
**Payload:** `{ "id": "AUD-1", "auditorId": "non_existent_uid", ... }`
**Target:** `audits/AUD-1`
**Action:** `create`
**Expected:** `PERMISSION_DENIED`

### 4. Cross-Auditor Data Theft
Auditor A tries to read Auditor B's session.
**Target:** `audits/audit_of_auditor_b`
**Action:** `get`
**Expected:** `PERMISSION_DENIED`

### 5. Audit Results Tampering
Auditor attempts to change the `overallRisk` of a completed audit.
**Payload:** `{ "overallRisk": "LOW" }`
**Target:** `audits/existing_critical_audit`
**Action:** `update`
**Expected:** `PERMISSION_DENIED`

### 6. Subcollection Injection
Attempt to add an alert to an audit owned by another user.
**Payload:** `{ "auditId": "victim_audit", "title": "Fake Bias", ... }`
**Target:** `audits/victim_audit/alerts/fake_alert`
**Action:** `create`
**Expected:** `PERMISSION_DENIED`

### 7. Denial of Wallet: ID Poisoning
Creating a document with a massive string ID.
**Target:** `audits/a_very_long_string_id_exceeding_128_bytes_intended_to_bloat_the_database_index_and_increase_storage_costs_significantly_over_time...`
**Action:** `create`
**Expected:** `PERMISSION_DENIED`

### 8. Denial of Wallet: Field Bloat
Injecting a 1MB string into a description field.
**Payload:** `{ "description": "1MB_OF_JUNK..." }`
**Target:** `audits/AUD-1/alerts/ALR-1`
**Action:** `create`
**Expected:** `PERMISSION_DENIED`

### 9. Resource Hijacking
Auditor attempts to change the `auditorId` of an audit to another user.
**Payload:** `{ "auditorId": "new_auditor_uid" }`
**Target:** `audits/AUD-1`
**Action:** `update`
**Expected:** `PERMISSION_DENIED`

### 10. Unverified Access
A user with an unverified email attempts to create an audit.
**Target:** `audits/new_audit`
**Action:** `create` (with `auth.token.email_verified == false`)
**Expected:** `PERMISSION_DENIED`

### 11. PII Leak (User Lists)
Attempt to list all user profiles and their emails.
**Target:** `users`
**Action:** `list`
**Expected:** `PERMISSION_DENIED`

### 12. State Manipulation (Status Lock)
Attempt to update an audit that has been "Archived" or marked "Final".
**Payload:** `{ "modelName": "Hacked_Model" }`
**Target:** `audits/finalized_audit`
**Action:** `update`
**Expected:** `PERMISSION_DENIED` (if terminal states are enforced)

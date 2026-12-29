# Incident Response & DPDP Act 2023 / Rules 2025 Runbook

## 1. Data Minimisation & Default Capture Posture
- Video/audio recording is **disabled by default** (`capture_mode = READINESS_AND_EVENTS_ONLY`).
- Only `proctoring_events` metadata and `consent_records` are persisted in PostgreSQL.
- If media evidence is ever enabled after legal sign-off, encrypted bytes reside in private object storage with `evidence_objects.retention_until` enforced by scheduled deletion jobs.

## 2. Candidate Rights (Correction / Erasure)
- Candidates may update allowed profile fields via `PATCH /api/v1/me/profile`.
- Erasure requests are logged in `audit.audit_events` and evaluated against legitimate evaluation/legal retention exceptions before anonymising or deleting personal fields.

## 3. Security Incident / Breach Protocol
1. Contain: Revoke compromised `private.sessions` rows, rotate signing/encryption keys, and block abusive IPs at the edge WAF.
2. Preserve evidence: Export relevant `audit.audit_events` and redacted application logs.
3. Assess & Notify: Determine affected principals and notify the Data Protection Board of India and affected individuals within statutory timelines.
4. Post-mortem: Document root cause and add regression tests before re-enabling affected services.

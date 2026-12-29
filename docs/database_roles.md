# PostgreSQL 18 Roles & Schema Separation

This project enforces strict separation between schema ownership, runtime API access, background worker access, and read-only reporting.

## Logical Schemas

| Schema | Purpose | Owner |
|---|---|---|
| `app` | Core business tables (`users`, `roles`, `institutions`, `subjects`, `student_profiles`, `staff_profiles`, etc.) | `assessment_owner` |
| `private` | Restricted security material (`sessions`, `email_tokens`, `mfa_factors`, `question_answer_keys`) | `assessment_owner` |
| `audit` | Append-only security & business audit trail (`audit_events`) | `assessment_owner` |

## Database Roles

| Role | Purpose | Privileges |
|---|---|---|
| `assessment_owner` | Runs Alembic migrations only | `OWNER` of `app`, `private`, `audit` schemas and tables; never used by the web API |
| `assessment_runtime` | Used by FastAPI API processes | `USAGE` on `app`, `private`, `audit`; `SELECT/INSERT/UPDATE/DELETE` on `app` & `private` (except `audit`, which is `INSERT/SELECT` only — no `UPDATE`/`DELETE`) |
| `assessment_worker` | Used by Celery workers | Least-privilege `USAGE`, `SELECT/INSERT/UPDATE/DELETE` as required by background tasks, `INSERT/SELECT` on `audit` |
| `assessment_readonly` | Reporting / diagnostics (e.g. pgAdmin) | `USAGE` + `SELECT` on `app` and `audit`; **no access** to `private` |

## Bootstrap

Run `infra/postgres/init_roles_and_schemas.sql` (substituting strong environment-specific passwords) as the PostgreSQL superuser when provisioning a new database.

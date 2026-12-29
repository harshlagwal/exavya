# PostgreSQL 18 Backup & Restore Runbook

## 1. Automated Backups & PITR
- Enable automated daily encrypted backups and Write-Ahead Log (WAL) Point-In-Time Recovery (PITR) on the managed PostgreSQL 18 instance.
- Store backups in a separate encrypted bucket/account with restricted access.
- Define RPO and RTO with the system owner prior to production launch.

## 2. Manual Logical Backup (Pre-Migration / Maintenance)
```bash
pg_dump --format=custom --no-owner --no-privileges \
  --dbname="$MIGRATION_DATABASE_URL" \
  --file="assessment_backup_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

## 3. Quarterly Restore Drill Procedure
1. Provision a fresh disposable PostgreSQL 18 instance.
2. Restore the latest backup (`pg_restore`) or PITR snapshot.
3. Run `uv run alembic current` and verify schema/table row counts across `app`, `private`, and `audit`.
4. Run smoke tests (`/api/v1/health/ready`, synthetic candidate login, and attempt read).
5. Record actual restore duration against target RTO and archive drill evidence.

-- PostgreSQL 18 least-privilege roles and logical schemas template.
-- Replace CHANGE_ME_* passwords before running in non-local environments.

-- 1. Roles (idempotent creation)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'assessment_owner') THEN
        CREATE ROLE assessment_owner WITH LOGIN PASSWORD 'CHANGE_ME_OWNER';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'assessment_runtime') THEN
        CREATE ROLE assessment_runtime WITH LOGIN PASSWORD 'CHANGE_ME_RUNTIME';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'assessment_worker') THEN
        CREATE ROLE assessment_worker WITH LOGIN PASSWORD 'CHANGE_ME_WORKER';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'assessment_readonly') THEN
        CREATE ROLE assessment_readonly WITH LOGIN PASSWORD 'CHANGE_ME_READONLY';
    END IF;
END
$$;

-- 2. Extensions (must be installed by superuser in target DB)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 3. Logical schemas owned by assessment_owner
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION assessment_owner;
CREATE SCHEMA IF NOT EXISTS private AUTHORIZATION assessment_owner;
CREATE SCHEMA IF NOT EXISTS audit AUTHORIZATION assessment_owner;

-- 4. Schema usage & default privileges
GRANT USAGE ON SCHEMA app, private, audit TO assessment_runtime, assessment_worker;
GRANT USAGE ON SCHEMA app, audit TO assessment_readonly;

ALTER DEFAULT PRIVILEGES FOR ROLE assessment_owner IN SCHEMA app
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO assessment_runtime, assessment_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE assessment_owner IN SCHEMA app
    GRANT SELECT ON TABLES TO assessment_readonly;

ALTER DEFAULT PRIVILEGES FOR ROLE assessment_owner IN SCHEMA private
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO assessment_runtime, assessment_worker;

-- Audit schema is append-only for runtime/worker (no UPDATE/DELETE)
ALTER DEFAULT PRIVILEGES FOR ROLE assessment_owner IN SCHEMA audit
    GRANT SELECT, INSERT ON TABLES TO assessment_runtime, assessment_worker;
ALTER DEFAULT PRIVILEGES FOR ROLE assessment_owner IN SCHEMA audit
    GRANT SELECT ON TABLES TO assessment_readonly;

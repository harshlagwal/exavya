<div align="center">

<img src="frontend/public/favicon.svg" alt="Exavya logo" width="76" height="76" />

<h1>Exavya</h1>

<p><strong>Server-authoritative online assessments, dual-camera WebRTC proctoring, and live AI voice interviews with human-in-the-loop review.</strong></p>

<p>Assess. Verify. Advance.</p>

<p>
  <img src="https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.14" />
  <img src="https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 18" />
  <img src="https://img.shields.io/badge/Redis-8-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis 8" />
</p>
<p>
  <img src="https://img.shields.io/badge/React-19.1-61DAFB?style=flat-square&logo=react&logoColor=0A1F4D" alt="React 19.1" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Vite-6.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6.3" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.1-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.1" />
  <img src="https://img.shields.io/badge/PWA-Ready-1877F2?style=flat-square" alt="PWA Ready" />
</p>

<p>
  <a href="#screenshots">Screenshots</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#tech-stack">Tech Stack</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#testing--verified-qa">Testing &amp; QA</a> ·
  <a href="#security--limitations">Security</a>
</p>

</div>

---

## Screenshots

Verified captures from the production build across desktop (`1280×800`) and mobile (`375×812`) viewports using mock session fixtures (no personal data or secrets).

### Authentication & Onboarding

| Desktop Sign In (`1280×800`) | Mobile Sign In (`375×812`) |
| :---: | :---: |
| <img src="docs/readme-assets/login-desktop.png" alt="Exavya desktop sign in screen" width="520" /> | <img src="docs/readme-assets/login-mobile.png" alt="Exavya mobile sign in screen" width="210" /> |

### AI Voice Interview Studio

| Desktop Studio Setup (`1280×800`) | Mobile Studio Setup (`375×812`) |
| :---: | :---: |
| <img src="docs/readme-assets/interview-setup-desktop.png" alt="Exavya desktop AI interview setup wizard" width="520" /> | <img src="docs/readme-assets/interview-setup-mobile.png" alt="Exavya mobile AI interview setup wizard" width="210" /> |

---

## Features

| Capability | Details |
| --- | --- |
| **Server-Authoritative Exams** | Authoritative server countdown timers, randomized question snapshots, instant PostgreSQL answer persistence, and reconnect recovery. |
| **Live AI Voice Interview** | Real-time conversational interviews in English (`en-IN`), Hindi (`hi-IN`), and Hinglish using BYOK WebRTC voice sessions, optional PDF/DOCX/TXT resume parsing, editable live captions, and a 6-category human-reviewed rubric. |
| **Dual-Camera WebRTC Proctoring** | Local laptop camera preview paired with optional Phone Camera Mode via QR code WebRTC. Browser signals are advisory — zero auto-fail; human staff make final decisions. |
| **Role-Separated Authentication** | Candidate registration and password reset via **Brevo** 6-digit email OTP (HMAC-hashed, single-use, rate-limited) + **Argon2id**. Invite-only staff login protected by encrypted **TOTP MFA** and one-time recovery codes. Staff/admin accounts are strictly blocked from `/auth/candidates/login`. |
| **Staff Operations Portal** | Manage assessments, review flagged attempts and dossiers, inspect candidate examination reports, handle appeals, moderate candidate feedback, and view consent-gated visitor analytics. |
| **Candidate Feedback & Reviews** | Optional post-submission ratings for exams and interviews, explicit opt-in publishing permission, PII warning for staff moderation, and a 5-distinct-candidate threshold before public reviews appear. |
| **Privacy & Consent Gating** | Explicit cookie consent banner (`Accept all`, `Reject analytics`, `Customize`), opt-in analytics with FingerprintJS (`monitoring: false`), and backend enforcement via `X-Exavya-Analytics-Consent`. |
| **Mobile-First PWA (M1–M5)** | Web app manifest, static-only Service Worker (`sw.js`) with offline fallback, Android `beforeinstallprompt` install banner, iOS Safari bottom-sheet guide, dedicated `<768px` candidate bottom tab bar, and non-disruptive update toast hidden during active exams and live interviews. |
| **Code-Split Motion (M6)** | **Lenis** + **GSAP ScrollTrigger** scoped strictly to `PublicLayout` in an isolated `motion-vendor` chunk. Mount-only lazy GSAP entrances on dashboards and auth cards, with zero Lenis inside portals and full `prefers-reduced-motion` support. |

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite + PWA)"]
        Public["Public Landing (Lenis + GSAP)"]
        Cand["Candidate Portal & Mobile Shell"]
        Exam["Active Exam & Live AI Interview"]
        Staff["Staff Operations Portal"]
    end

    subgraph API["Backend Modular Monolith (FastAPI)"]
        Auth["Auth & RBAC (OTP / TOTP / Argon2id)"]
        Core["Assessments, Attempts, Interviews, Reports"]
        Proctor["Proctoring, Companion QR & Reviews"]
        Obs["Analytics, Feedback & Audit"]
    end

    subgraph Data["Data & Async Workers"]
        PG["PostgreSQL 18 (owner + runtime roles)"]
        Redis["Redis 8 & Celery Worker"]
    end

    subgraph External["External Services"]
        Brevo["Brevo Transactional Email"]
        GenAI["Google GenAI Live WebRTC"]
    end

    Public --> API
    Cand --> API
    Exam --> API
    Staff --> API
    Auth --> PG
    Core --> PG
    Proctor --> PG
    Obs --> PG
    Core --> Redis
    Auth --> Brevo
    Exam -. "Ephemeral BYOK WebRTC" .-> GenAI
```

---

## Tech Stack

Exact versions verified from [`frontend/package.json`](frontend/package.json) and [`backend/pyproject.toml`](backend/pyproject.toml).

| Layer | Technologies |
| --- | --- |
| **Frontend Core** | `react@^19.1.0`, `react-dom@^19.1.0`, `react-router-dom@^7.5.0`, `typescript@^5.8.3`, `vite@^6.3.2`, `tailwindcss@^4.1.4` |
| **State, Data & UI** | `@tanstack/react-query@^5.74.0`, `recharts@^3.11.3`, `lucide-react@^0.511.0`, `qrcode.react@^4.2.0` |
| **Motion** | `gsap@^3.15.1`, `@gsap/react@^2.1.2`, `lenis@^1.3.32` (code-split to `motion-vendor`) |
| **Browser AI & Signals** | `@google/genai@^3.12.0`, `@tensorflow/tfjs@^4.22.0`, `@tensorflow-models/coco-ssd@^2.2.3`, `@fingerprintjs/fingerprintjs@^5.3.0` |
| **Backend Core** | Python `>=3.14,<3.15`, `fastapi>=0.115.0`, `uvicorn[standard]>=0.32.0`, `sqlalchemy[asyncio]>=2.0.36`, `psycopg[binary,pool]>=3.2.0`, `alembic>=1.14.0`, `pydantic[email]>=2.10.0`, `pydantic-settings>=2.6.0` |
| **Security & Async** | `argon2-cffi>=23.1.0`, `cryptography>=44.0.0`, `celery>=5.4.0`, `redis>=5.2.0` |
| **AI, Speech & Docs** | `google-genai>=3.11.0`, `edge-tts>=7.4.2`, `pypdf>=7.4.2`, `pillow>=13.0.0`, `reportlab>=5.2.0`, `httpx>=0.29.0` |
| **Testing & Tooling** | `pytest>=8.3.0`, `pytest-asyncio>=0.24.0`, `mypy>=1.13.0`, `ruff>=0.8.0`, `vitest@^3.1.2`, `@testing-library/react@^16.3.0`, `@playwright/test@^1.66.1`, `jsdom@^26.1.0` |

---

## Quick Start

### Prerequisites
- **Python 3.14** and [`uv`](https://docs.astral.sh/uv/)
- **Node.js** and **`pnpm`**
- **PostgreSQL 18** and **Redis 8** (optional Docker stack defined in [`infra/compose.yaml`](infra/compose.yaml))

### 1. Environment Configuration

Copy the template and configure your local credentials (never commit `.env` or real secrets):

```bash
# Linux / macOS
cp .env.example backend/.env
```

```powershell
# Windows (PowerShell)
Copy-Item .env.example backend\.env
```

Key variables documented in [`.env.example`](.env.example):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Runtime PostgreSQL connection string (`assessment_runtime` role) |
| `MIGRATION_DATABASE_URL` | Migration-owner PostgreSQL connection string (`assessment_owner` role) |
| `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND` | Redis 8 cache and Celery queues |
| `MFA_ENCRYPTION_KEY`, `OTP_HMAC_SECRET` | Separate cryptographic keys (required outside `APP_ENV=test`) |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Brevo transactional email for candidate OTP & password reset |
| `EMAIL_LOGO_URL`, `PUBLIC_SITE_URL` | Optional public HTTPS assets and links for OTP emails |
| `CANDIDATE_PORTAL_ORIGIN`, `STAFF_PORTAL_ORIGIN` | Exact allowed frontend origins (no wildcard `*` with credentials) |
| `GEMINI_LIVE_LAB_ENABLED`, `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL` | Optional isolated Gemini Live Lab configuration |

### 2. Backend Setup

```bash
cd backend
uv sync --dev
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Start the Celery worker in a separate terminal:

```bash
cd backend
uv run celery -A workers.celery_app:celery_app worker --loglevel=info
```

### 3. Frontend Setup

```bash
cd frontend
pnpm install
pnpm dev
```

For production verification:

```bash
cd frontend
pnpm typecheck
pnpm test -- --run
pnpm build
```

---

## Repository Structure

```text
.
├── backend/                  # FastAPI modular monolith (20 modules, Alembic, Celery)
│   ├── app/                  # Routers, services, models, core config & security
│   ├── data/                 # Reference datasets
│   ├── migrations/           # Additive Alembic database migrations
│   ├── scripts/              # Admin utilities (e.g., institution import, MFA reset)
│   ├── tests/                # Pytest suite (auth, RBAC, OTP/TOTP, feedback, etc.)
│   └── workers/              # Celery worker entrypoint
├── frontend/                 # React 19 + TypeScript + Vite + Tailwind CSS v4 PWA
│   ├── public/               # favicon.svg, icons/, manifest.webmanifest, sw.js, offline.html
│   └── src/
│       ├── app/              # App routes and layouts (PublicLayout, PortalLayout, OperationsLayout)
│       ├── components/       # UI primitives, mobile shell, PWA prompts, consent banner
│       ├── features/         # 11 feature modules (exam, interviews, operations, auth, etc.)
│       ├── lib/              # API client, auth hooks, analytics consent, motion utilities, PWA
│       ├── styles/           # globals.css, tokens.css, mobile.css
│       └── tests/            # Vitest & Testing Library suites
├── docs/                     # Architecture, database roles, runbooks, and README assets
├── infra/                    # Docker Compose and PostgreSQL role/schema init SQL
├── scripts/                  # Repository helper scripts
├── tests/                    # Cross-stack tests
└── .env.example              # Safe environment variable template
```

### Documentation

- [Database Roles](docs/database_roles.md)
- [Speech Pipeline Architecture](docs/architecture/speech-pipeline.md)
- [Frontend API Integration Map](docs/frontend/API_INTEGRATION_MAP.md)
- [Frontend Design System](docs/frontend/DESIGN_SYSTEM.md)
- [Information Architecture](docs/frontend/INFORMATION_ARCHITECTURE.md)
- [Backup & Restore Runbook](docs/runbooks/backup_and_restore.md)
- [Incident & DPDP Response Runbook](docs/runbooks/incident_and_dpdp_response.md)

---

## Testing & Verified QA

### Commands

```bash
# Backend
cd backend
uv run ruff check .
uv run mypy app workers tests
uv run pytest

# Frontend
cd frontend
pnpm typecheck
pnpm test -- --run
pnpm build
```

### Latest Verified Automated Results

| Check | Result |
| --- | --- |
| **TypeScript (`tsc --noEmit` / `tsc -b`)** | PASS (0 errors) |
| **Frontend Vitest Suite** | PASS — `13/13` test files, `55/55` tests passed, `0` unhandled errors |
| **Frontend Production Build (`vite build`)** | PASS (`index`: `440.32 kB` / `124.06 kB` gzip; isolated `motion-vendor`: `98.23 kB` / `35.73 kB` gzip) |
| **7-Viewport Playwright QA** (`375×812`, `390×844`, `430×932`, `812×375`, `768×1024`, `1280×800`, `1920×1080`) | PASS — `91/91` checks, `OVERFLOW_PAGES: 0`, `IMGS_NO_ALT: 0`, `EMPTY_BUTTONS: 0` |
| **Motion Chunk Isolation** | PASS — `motion-vendor` loaded only on `/` and `/ai-interview`; excluded from exam, live interview, companion, and operations routes |
| **PWA Cache Security Audit** | PASS — `manifest.webmanifest` `200`, all 4 icons `200 image/png`, SW `activated`, `API_ENTRIES_CACHED: 0`, `AUTH_HTML_CACHED: 0`, `OFFLINE_FALLBACK_OK: true` |
| **Backend Auth & RBAC Tests** (`test_auth_and_rbac.py`, `test_auth_otp_and_totp.py`) | PASS — `14/14` tests passed |

---

## Security & Limitations

### Security Model
- **Strict Role Separation:** Candidate and staff portals are isolated on both backend and frontend. Staff/admin accounts cannot authenticate through `/auth/candidates/login` (`403 Forbidden`), closing MFA bypass paths. Active staff sessions visiting `/candidate/*` redirect automatically to `/operations/overview`.
- **Credential & MFA Hardening:** Passwords hashed with **Argon2id**. Candidate OTPs stored as keyed HMAC hashes (10-minute expiry, single-use, cooldown & rate limits). Staff TOTP secrets encrypted at rest with one-time recovery codes.
- **Separate Database Roles:** PostgreSQL 18 separates `assessment_owner` (migrations) from `assessment_runtime` (application queries).
- **Static-Only PWA Caching:** `sw.js` caches only immutable static shell assets and `offline.html`; API responses, tokens, exam payloads, and interview transcripts are never cached.
- **Human-in-the-Loop Integrity:** Proctoring and AI interview scores are strictly advisory; no candidate is automatically failed without human review.

### Known Limitations
- **Automated vs. Physical Devices:** All browser QA above ran in headless **Chromium (Playwright)** and **jsdom (Vitest)**. Physical-device testing on real **iPhone Safari / installed PWA** and **Android Chrome / installed PWA** (live WebRTC audio unlock, `getUserMedia` persistence, lock-screen recovery, real `beforeinstallprompt`, and touch/wheel motion feel) has **not** been performed yet and is recommended before public launch.
- **License:** No `LICENSE` file is currently present in this repository. Add one before open-sourcing or distributing publicly.
- **CI / Public Deployment:** No GitHub Actions workflow, public demo URL, or hosted deployment badge is configured in this repository.

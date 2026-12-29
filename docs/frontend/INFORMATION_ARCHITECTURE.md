# Frontend Information Architecture

## Public Routes
- `/` — Home (hero, how it works, honest monitoring & SEB disclosure, institution CTA, footer)
- `/how-it-works` — Step-by-step assessment workflow
- `/privacy` — Privacy Notice (DPDP Act 2023 / Rules 2025 placeholder for legal review)
- `/proctoring-notice` — Exam Monitoring Notice (camera/mic, browser signals, SEB, human review)

## Auth Routes
- `/login` — Candidate Sign-In
- `/register` — Candidate Registration (strictly candidate-only; no role selector)
- `/staff/login` — Invite-only Staff Sign-In (requires TOTP MFA)

## Candidate Portal (`/candidate/*`)
- `/candidate/dashboard` — Next assessment, summary cards, recent assignments & subjects
- `/candidate/assessments` — Assigned assessments list
- `/candidate/results` — Results overview
- `/candidate/profile` — Profile & institution autocomplete

## Assessment Operations Console (`/operations/*`)
- `/operations/overview` — Permission-gated staff workspace

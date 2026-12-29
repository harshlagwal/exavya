# Frontend-to-Backend API Integration Map (`/api/v1`)

All requests use `credentials: "include"` for `HttpOnly` cookie sessions (`__Host-assessment_session`) and send `X-CSRF-Token` from the `__Host-assessment_csrf` cookie on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`).

| Frontend Feature | Backend Endpoint | Notes |
|---|---|---|
| Candidate Sign-Up | `POST /api/v1/auth/candidates/register` | Rejects `role` / `is_admin` |
| Candidate Sign-In | `POST /api/v1/auth/candidates/login` | Sets `HttpOnly` session + CSRF cookies |
| Staff Sign-In | `POST /api/v1/auth/staff/login` | Requires `totp_code` |
| Sign Out | `POST /api/v1/auth/logout` | Requires CSRF header |
| Current User | `GET /api/v1/me` | Returns `user_id`, `email`, `roles`, `permissions` |
| Update Profile | `PATCH /api/v1/me/profile` | Candidate-only fields |
| Institution Autocomplete | `GET /api/v1/institutions/search?q=` | Capped at 20 results |
| Candidate Assignments | `GET /api/v1/candidate/assignments` | Never returns answer keys |
| Active Subjects | `GET /api/v1/subjects` | Authenticated subject list |
| Start / State / Answer / Submit | `/api/v1/assignments/:id/attempts`, `/attempts/:id/*` | Server-authoritative timer & grading |

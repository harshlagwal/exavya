export interface AuthSlideData {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  details: { label: string; value: string }[];
}

export const AUTH_SLIDES: AuthSlideData[] = [
  {
    id: "assessment",
    eyebrow: "01 · Server-Authoritative Engine",
    title: "Your skills deserve a fair assessment.",
    description:
      "Every exam runs on server-enforced deadlines, randomized question snapshots, and instant PostgreSQL answer persistence with reconnect recovery.",
    details: [
      { label: "Timer Authority", value: "Server-verified UTC deadline" },
      { label: "Answer Safety", value: "Revision-aware autosave" },
      { label: "Paper Integrity", value: "Immutable per-attempt snapshot" },
    ],
  },
  {
    id: "subjects",
    eyebrow: "02 · Higher-Education & IT Tracks",
    title: "Build confidence, one subject at a time.",
    description:
      "Assessments span Python, Java, DBMS, Data Structures, and Computer Science fundamentals, paired with India's AISHE/UGC/AICTE institution directory.",
    details: [
      { label: "Subject Tracks", value: "Python, Java, DBMS, CS" },
      { label: "Institutions", value: "AISHE / UGC / AICTE search" },
      { label: "Question Keys", value: "Isolated in private schema" },
    ],
  },
  {
    id: "readiness",
    eyebrow: "03 · Transparent Proctoring & Review",
    title: "Know what to expect before you begin.",
    description:
      "Verify camera and microphone readiness—or pair your phone via QR—before the timer starts. Flagged cases go to human review.",
    details: [
      { label: "Lockdown Modes", value: "Fullscreen & Optional SEB" },
      { label: "AI Safeguard", value: "Human review & appeals" },
      { label: "Default Privacy", value: "Video recording off by default" },
    ],
  },
];

export const STAFF_AUTH_SLIDES: AuthSlideData[] = [
  {
    id: "staff-rbac",
    eyebrow: "01 · Invite-Only RBAC & TOTP MFA",
    title: "Zero-trust access for exam operations.",
    description:
      "Staff accounts can only be provisioned by administrators via single-use invitations and require verified TOTP authenticator codes on every sign-in.",
    details: [
      { label: "Role Isolation", value: "SUPER_ADMIN, PROCTOR, EXAM_MANAGER" },
      { label: "Session Security", value: "HttpOnly + CSRF double-submit" },
      { label: "MFA Factor", value: "Encrypted TOTP secret in private schema" },
    ],
  },
  {
    id: "staff-authoring",
    eyebrow: "02 · Question Banks & Paper Inspection",
    title: "Author tests, inspect papers, publish results.",
    description:
      "Build MCQ banks with private answer keys, assign assessments to cohorts, inspect every student's selected answers, and control when marks go live.",
    details: [
      { label: "Auto-Grading", value: "Server-computed against private keys" },
      { label: "Paper Review", value: "Question-by-question inspection" },
      { label: "Release Control", value: "PENDING_RELEASE until staff sign-off" },
    ],
  },
  {
    id: "staff-audit",
    eyebrow: "03 · Proctoring Review & Audit Trail",
    title: "Every decision backed by evidence.",
    description:
      "Review camera/gaze warnings, mobile phone detections, candidate appeals, and FingerprintJS visitor analytics—all logged to an append-only audit trail.",
    details: [
      { label: "Review Queue", value: "Cleared, Violation, or Inconclusive" },
      { label: "Visitor Telemetry", value: "FingerprintJS device analytics" },
      { label: "Audit Log", value: "Immutable audit.audit_events" },
    ],
  },
];

import {
  Accessibility,
  Clock,
  Cookie,
  Database,
  Eye,
  FileCheck2,
  Fingerprint,
  Keyboard,
  KeyRound,
  Lock,
  QrCode,
  Scale,
  ShieldCheck,
  UserCheck,
  Webcam,
} from "lucide-react";
import { Link } from "react-router-dom";
import { PublicLayout } from "../../app/layouts/PublicLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import {
  CONSENT_LAST_UPDATED,
  CONSENT_POLICY_VERSION,
  openCookieSettings,
} from "../../lib/consent/cookieConsent";

export function HowItWorksPage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-bold">How Assessments Work</h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            From candidate onboarding to server-authoritative submission and human review.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Card>
          <CardBody className="space-y-4 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>1. Candidate Registration &amp; Profile:</strong> Register as a candidate,
              verify your email, and select your higher-education institution from the directory.
            </p>
            <p>
              <strong>2. Readiness &amp; Consent:</strong> Review the monitoring notice, accept the
              consent record, and test camera/microphone availability before the server timer starts.
            </p>
            <p>
              <strong>3. Server-Authoritative Live Exam:</strong> Answer randomized MCQs with
              real-time server confirmation (Saved / Saving / Offline) and atomic submission.
            </p>
            <p>
              <strong>4. Results &amp; Human Review:</strong> View released results and submit a
              human-review appeal if you encounter technical or proctoring issues.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function ProctoringNoticePage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-bold">
            Exam Monitoring &amp; SEB Notice
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            Clear disclosure of browser signals, Safe Exam Browser mode, and human review.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <Card>
          <CardBody className="space-y-4 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Browser-Only vs Safe Exam Browser (SEB):</strong> A standard web browser can
              report tab-switch, focus, and fullscreen events, but cannot lock down your operating
              system. Where stronger lockdown is required, assessments may require Safe Exam Browser
              as a separate installed application.
            </p>
            <p>
              <strong>Exavya AI Interview Transparency:</strong> Before any AI Interview begins,
              Exavya records explicit informed consent. Your camera preview remains local in your
              browser by default—video is not recorded or sent to AI models for emotion, appearance,
              or accent scoring.
            </p>
            <p>
              <strong>Human Review &amp; Appeals:</strong> Both probabilistic exam monitoring signals
              and Exavya AI Interview advisory rubrics are never treated as automatic proof of
              misconduct or automatic rejection. Authorised human staff review every flagged exam
              and every AI interview transcript before publishing final outcomes.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function SecurityPage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-medium">Security Architecture</h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            Defence-in-depth across authentication, database isolation, and exam integrity.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: <KeyRound className="h-5 w-5 text-[#1877F2]" />,
              title: "Argon2id + Opaque Sessions",
              desc: "Passwords use Argon2id; sessions use SHA-256 hashed opaque tokens in HttpOnly cookies.",
              ring: "border-[#1877F2]/60",
              bg: "bg-[#EFF6FF]",
            },
            {
              icon: <ShieldCheck className="h-5 w-5 text-[#0F766E]" />,
              title: "Invite-Only Staff + TOTP MFA",
              desc: "Staff onboarding requires admin invitation tokens and encrypted 6-digit TOTP verification.",
              ring: "border-[#14B8A6]/60",
              bg: "bg-[#F0FDFA]",
            },
            {
              icon: <Database className="h-5 w-5 text-[#D97706]" />,
              title: "Private Schema Isolation",
              desc: "Answer keys, MFA secrets, and email tokens live in an isolated private schema.",
              ring: "border-[#F59E0B]/60",
              bg: "bg-[#FFFBEB]",
            },
            {
              icon: <Lock className="h-5 w-5 text-[#14233B]" />,
              title: "CSRF & Origin Enforcement",
              desc: "Double-submit CSRF tokens and strict Origin checks protect every state-changing route.",
              ring: "border-[#14233B]/45",
              bg: "bg-[#F1F5F9]",
            },
          ].map((item) => (
            <div key={item.title} className="flex items-center">
              <div
                className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dotted ${item.ring} bg-white shadow-sm`}
              >
                {item.icon}
              </div>
              <div className={`-ml-5 rounded-r-2xl ${item.bg} py-3 pl-8 pr-4 flex-1`}>
                <p className="text-sm font-semibold text-[#14233B]">{item.title}</p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              Authentication, Sessions &amp; RBAC
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Argon2id &amp; Opaque Sessions:</strong> Passwords are hashed using Argon2id.
              Sessions use opaque random tokens stored as SHA-256 hashes in PostgreSQL and
              delivered via <code>Secure</code>, <code>HttpOnly</code>, <code>SameSite=Lax</code>{" "}
              cookies with CSRF double-submit and Origin verification. No credentials are stored in{" "}
              <code>localStorage</code>.
            </p>
            <p>
              <strong>Invite-Only Staff &amp; Mandatory MFA:</strong> Public registration strictly
              creates candidate accounts only. Staff accounts require an administrator invitation,
              TOTP multi-factor authentication, and granular RBAC permission checks on every route.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#172B4D]">
              Database Isolation &amp; Exam Integrity
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Private Schema Isolation:</strong> Correct answer keys, session token hashes,
              and MFA secrets live in an isolated <code>private</code> PostgreSQL schema and are
              never serialized to candidate API responses.
            </p>
            <p>
              <strong>Append-Only Audit Trail:</strong> Role grants, question publications, manual
              review decisions, AI interview score overrides, and authentication events are recorded
              in <code>audit.audit_events</code>.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#172B4D]">
              Exavya AI Interview &amp; Real-Time Voice Security
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Server-Side AI &amp; Voice Credentials:</strong> Exavya orchestrates NVIDIA
              NIM reasoning, Faster-Whisper speech-to-text, and Edge TTS exclusively on the FastAPI
              backend. Provider API keys are never bundled or exposed in the React client.
            </p>
            <p>
              <strong>Encrypted Resume Profiles &amp; Short-Lived Tickets:</strong> Extracted resume
              profiles are encrypted at rest in PostgreSQL. Live interview WebSocket connections use
              short-lived, single-use connection tickets instead of long-lived tokens in URLs.
            </p>
            <p>
              <strong>Atomic QR Camera Pairing &amp; WebRTC Privacy:</strong> Companion phone
              camera pairing uses Redis-backed single-use tokens bound to your candidate and
              interview IDs, with pairing credentials and SDP/ICE metadata redacted from logs.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function PrivacyNoticePage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-medium">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            Prepared with reference to India&apos;s Digital Personal Data Protection Act, 2023 and
            Rules, 2025.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: <UserCheck className="h-5 w-5 text-[#1877F2]" />,
              title: "Minimal Academic Identity",
              desc: "Name, normalized email, institution, and programme—no Aadhaar or PAN collected.",
              ring: "border-[#1877F2]/60",
              bg: "bg-[#EFF6FF]",
            },
            {
              icon: <Webcam className="h-5 w-5 text-[#0F766E]" />,
              title: "On-Device Camera AI",
              desc: "Phone & gaze checks run locally in your browser; raw video is not stored by default.",
              ring: "border-[#14B8A6]/60",
              bg: "bg-[#F0FDFA]",
            },
            {
              icon: <Fingerprint className="h-5 w-5 text-[#D97706]" />,
              title: "Optional Visitor Analytics",
              desc: "FingerprintJS runs only after you opt in via Cookie Settings. Not used for login, exams, or rate limits.",
              ring: "border-[#F59E0B]/60",
              bg: "bg-[#FFFBEB]",
            },
            {
              icon: <QrCode className="h-5 w-5 text-[#14233B]" />,
              title: "Ephemeral QR Companion",
              desc: "Phone camera pairing auto-disconnects on exam submit and expires automatically.",
              ring: "border-[#14233B]/45",
              bg: "bg-[#F1F5F9]",
            },
          ].map((item) => (
            <div key={item.title} className="flex items-center">
              <div
                className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dotted ${item.ring} bg-white shadow-sm`}
              >
                {item.icon}
              </div>
              <div className={`-ml-5 rounded-r-2xl ${item.bg} py-3 pl-8 pr-4 flex-1`}>
                <p className="text-sm font-semibold text-[#14233B]">{item.title}</p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">1. Personal Data We Collect</h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Identity &amp; Academic Profile:</strong> Full name, normalized email address,
              AISHE/UGC/AICTE-linked institution, programme, and study year/semester where required
              for exam eligibility. Exavya never requests Aadhaar, PAN, or government identity
              numbers.
            </p>
            <p>
              <strong>Assessment &amp; Integrity Records:</strong> Server-recorded attempt start and
              expiry timestamps, MCQ answer revisions, computed scores, versioned monitoring consent
              records, and allowlisted proctoring events (<code>VISIBILITY_HIDDEN</code>,{" "}
              <code>FULLSCREEN_EXIT</code>, <code>FACE_ABSENT</code>, <code>PHONE_LIKE_OBJECT</code>
              ).
            </p>
            <p>
              <strong>Exavya AI Interview &amp; Optional Resume Data:</strong> When you choose to
              upload a PDF, DOCX, or TXT resume for an Exavya AI Interview, Exavya extracts your
              education, skills, projects, and experience into an encrypted profile stored in
              PostgreSQL. Voice responses, live captions, timestamps, and structured transcripts are
              stored solely for your interview evaluation and staff review.
            </p>
            <p>
              <strong>Optional Visitor Analytics:</strong> Only if you explicitly allow analytics in{" "}
              <button
                type="button"
                onClick={openCookieSettings}
                className="font-medium text-[#1877F2] hover:underline cursor-pointer"
              >
                Cookie Settings
              </button>
              , Exavya uses FingerprintJS (with monitoring disabled) to record a pseudonymous
              visitor identifier, visited portal paths, and browser User-Agent string in{" "}
              <code>app.visitor_events</code> for aggregate staff traffic analytics. FingerprintJS is
              not required for login, exams, AI interviews, CSRF protection, or rate limiting. See
              our{" "}
              <Link to="/cookies" className="font-medium text-[#1877F2] hover:underline">
                Cookie Policy
              </Link>{" "}
              for the full table of cookies and browser storage.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              2. Camera, Microphone, Phone QR &amp; Retention
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Recording Disabled by Default:</strong> Webcam and microphone checks run in{" "}
              <code>READINESS_AND_EVENTS_ONLY</code> mode. TensorFlow COCO-SSD object/person
              detection executes locally inside your browser—raw video streams are not persisted to
              cloud storage. In Exavya AI Interview, your camera preview also remains local unless a
              separately disclosed recording feature is enabled.
            </p>
            <p>
              <strong>Phone QR Companion Privacy:</strong> When pairing a mobile phone over HTTPS,
              ephemeral pairing tokens and heartbeat snapshots are held in memory with a 60-minute
              TTL and are immediately cleared and disconnected when you submit your exam. For AI
              Interview WebRTC companion cameras, single-use Redis-backed pairing tokens expire
              automatically and keep phone audio disabled when your laptop microphone is primary.
            </p>
            <p>
              <strong>Optional Post-Session Feedback:</strong> After submitting an exam or
              finishing an AI interview, you may optionally rate your experience and leave a
              comment (up to 500 characters). Feedback never affects your score or result. Reviews
              appear publicly on the website only if you explicitly grant permission and staff
              approves the comment; you may withdraw publishing permission at any time from your
              result/session card.
            </p>
            <p>
              <strong>DPDP Act 2023 Data Principal Rights:</strong> Candidates may update profile
              details in the Candidate Portal, view published results and appeals, and request
              correction or erasure (subject to institutional audit retention) via Help &amp;
              Support.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function TermsOfServicePage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-medium">
            Terms of Use
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            Rules governing candidate accounts, staff RBAC access, server timing, and appeals.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: <Clock className="h-5 w-5 text-[#1877F2]" />,
              title: "Server-Authoritative Timing",
              desc: "All start times, UTC deadlines, and auto-submissions are enforced by the server.",
              ring: "border-[#1877F2]/60",
              bg: "bg-[#EFF6FF]",
            },
            {
              icon: <Lock className="h-5 w-5 text-[#0F766E]" />,
              title: "Fullscreen & Input Lockdown",
              desc: "Copy, paste, right-click, and tab switching are restricted during live exams.",
              ring: "border-[#14B8A6]/60",
              bg: "bg-[#F0FDFA]",
            },
            {
              icon: <Eye className="h-5 w-5 text-[#D97706]" />,
              title: "3-Warning & Phone Policy",
              desc: "Mobile phone detection or 3 camera-absence warnings auto-submit for staff review.",
              ring: "border-[#F59E0B]/60",
              bg: "bg-[#FFFBEB]",
            },
            {
              icon: <Scale className="h-5 w-5 text-[#14233B]" />,
              title: "Review & Formal Appeals",
              desc: "Results stay in PENDING_RELEASE until staff review; candidates may file appeals.",
              ring: "border-[#14233B]/45",
              bg: "bg-[#F1F5F9]",
            },
          ].map((item) => (
            <div key={item.title} className="flex items-center">
              <div
                className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dotted ${item.ring} bg-white shadow-sm`}
              >
                {item.icon}
              </div>
              <div className={`-ml-5 rounded-r-2xl ${item.bg} py-3 pl-8 pr-4 flex-1`}>
                <p className="text-sm font-semibold text-[#14233B]">{item.title}</p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              1. Accounts, Staff Roles &amp; Conduct
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Personal &amp; Non-Transferable Accounts:</strong> Candidate accounts are
              strictly individual. Staff operations accounts (<code>PROCTOR</code>,{" "}
              <code>EXAM_MANAGER</code>, <code>REVIEWER</code>, <code>SUPER_ADMIN</code>) are
              invite-only and protected by mandatory TOTP multi-factor authentication.
            </p>
            <p>
              <strong>Server-Authoritative Deadlines:</strong> Exam durations, answer revisions, and
              auto-submissions are governed by server UTC clocks. Modifying local device time does
              not extend exam windows.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              2. Proctoring Rules, Result Release &amp; Appeals
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Exam Integrity &amp; Auto-Submission:</strong> Candidates must keep their
              face visible in the camera frame (either laptop webcam or paired Phone QR Companion)
              and remain in fullscreen mode. Detecting a mobile phone or reaching 3 camera/focus
              warnings automatically submits the attempt and routes it to human review.
            </p>
            <p>
              <strong>Result Publishing &amp; Appeals:</strong> Submitted papers are auto-graded
              into <code>PENDING_RELEASE</code> and published by authorized staff after review.
              Candidates can submit a formal appeal with context from{" "}
              <strong>Attempts &amp; Results</strong> or <strong>Appeals &amp; Reviews</strong>.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              3. Exavya AI Interview Conduct &amp; Advisory Scoring
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Authentic Responses &amp; Unbiased Scope:</strong> Exavya AI Interview adapts
              questions to your chosen discipline and verified resume details without inventing
              unmentioned experience. Audio checks (such as &ldquo;Can you hear me?&rdquo;) and
              repeat-question requests are handled without consuming your interview question.
            </p>
            <p>
              <strong>Advisory Rubric &amp; Human Sign-Off:</strong> Exavya generates a structured
              0–10 advisory evaluation backed by transcript evidence across six categories. AI scores
              never auto-reject candidates; authorised staff retain final decision and publication
              authority, and published results cannot be duplicated.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function AccessibilityPage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-medium">
            Accessibility Statement
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            WCAG 2.2 Level AA conformance target across public, portal, and exam interfaces.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: <Keyboard className="h-5 w-5 text-[#1877F2]" />,
              title: "Full Keyboard Navigation",
              desc: "Menus, forms, MCQ options, carousels, and modals work with visible focus rings.",
              ring: "border-[#1877F2]/60",
              bg: "bg-[#EFF6FF]",
            },
            {
              icon: <Accessibility className="h-5 w-5 text-[#0F766E]" />,
              title: "Screen Reader Landmarks",
              desc: "Semantic header/nav/main/footer regions, persistent labels, and polite aria-live.",
              ring: "border-[#14B8A6]/60",
              bg: "bg-[#F0FDFA]",
            },
            {
              icon: <FileCheck2 className="h-5 w-5 text-[#D97706]" />,
              title: "Reduced Motion & Tabular Clocks",
              desc: "Respects prefers-reduced-motion and uses tabular-nums to stop timer jitter.",
              ring: "border-[#F59E0B]/60",
              bg: "bg-[#FFFBEB]",
            },
            {
              icon: <QrCode className="h-5 w-5 text-[#14233B]" />,
              title: "Alternative Device Pairing",
              desc: "Phone QR Companion lets candidates with broken PC hardware complete readiness.",
              ring: "border-[#14233B]/45",
              bg: "bg-[#F1F5F9]",
            },
          ].map((item) => (
            <div key={item.title} className="flex items-center">
              <div
                className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dotted ${item.ring} bg-white shadow-sm`}
              >
                {item.icon}
              </div>
              <div className={`-ml-5 rounded-r-2xl ${item.bg} py-3 pl-8 pr-4 flex-1`}>
                <p className="text-sm font-semibold text-[#14233B]">{item.title}</p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              1. Technical Accessibility Controls
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Keyboard &amp; Focus Management:</strong> Every interactive control—including
              the navbar dropdown, collapsible sidebar groups, notification popover, MCQ radio
              options, and confirmation dialogs—supports keyboard navigation with high-contrast
              focus rings.
            </p>
            <p>
              <strong>Screen Readers &amp; Semantic Landmarks:</strong> Pages use semantic{" "}
              <code>&lt;header&gt;</code>, <code>&lt;nav&gt;</code>, <code>&lt;main&gt;</code>, and{" "}
              <code>&lt;footer&gt;</code> landmarks, persistent form labels,{" "}
              <code>role=&quot;alert&quot;</code> validation messages, and{" "}
              <code>aria-live=&quot;polite&quot;</code> status updates without flooding screen
              readers during automatic carousel rotation.
            </p>
            <p>
              <strong>Motion &amp; Visual Stability:</strong> Countdown timers use{" "}
              <code>tabular-nums</code> to prevent layout shift, and{" "}
              <code>prefers-reduced-motion: reduce</code> disables automatic intro/carousel/footer
              animations.
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              2. Exavya AI Interview &amp; Exam Accommodations
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              <strong>Live Captions, Typed Fallback &amp; Audio Testing:</strong> Exavya AI
              Interview provides live editable transcripts, question replay controls, a dedicated
              microphone test tool, and a full typed-answer fallback so candidates who cannot use
              voice capture or prefer text input can complete their interview without penalty.
            </p>
            <p>
              <strong>Reduced Motion &amp; Dialog Focus:</strong> The central AI interviewer orb,
              editorial collection modals, and Studio Dock controls respect{" "}
              <code>prefers-reduced-motion</code>, support Escape-key dismissal, and maintain
              clear focus management across desktop and mobile viewports.
            </p>
            <p>
              Candidates requiring screen-reader accommodations, extended exam durations, or
              alternative monitoring arrangements (such as Phone QR Companion pairing) should contact
              their institution assessment coordinator before starting an assigned test.
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function SupportPage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="heading-sharp text-3xl sm:text-4xl font-bold">Help &amp; Support</h1>
          <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
            Guidance for device permissions, AI Interview audio/camera readiness, network
            interruptions, and exam appeals.
          </p>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-8">
        <Card>
          <CardBody className="space-y-4 text-sm text-[#172033] leading-relaxed">
            <p>
              If you experience camera or microphone permission issues, network interruptions, or
              need an exam accommodation, contact your assessment coordinator or submit an appeal
              from your submission summary page.
            </p>
            <p>
              For <strong>Exavya AI Interview</strong> sessions, use the built-in{" "}
              <strong>Test Microphone</strong> action before speaking, or switch to the{" "}
              <strong>typed-answer fallback</strong> anytime if your microphone is unavailable.
            </p>
          </CardBody>
        </Card>

        {/* Meet the Exavya Team — Editorial Highlight */}
        <section
          aria-labelledby="meet-exavya-team-heading"
          className="relative overflow-hidden rounded-2xl border border-[#C7D7FE] bg-gradient-to-br from-[#F5F8FF] via-[#FFFFFF] to-[#EEF4FF] p-6 sm:p-8 shadow-[0_12px_36px_-18px_rgba(23,43,77,0.22)]"
        >
          <div
            className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#1877F2]/10 blur-2xl"
            aria-hidden="true"
          />

          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-4 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#1877F2]/25 bg-white/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1877F2]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" aria-hidden="true" />
                Meet the Exavya Team
              </div>

              <div>
                <h2
                  id="meet-exavya-team-heading"
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D]"
                  style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
                >
                  Harsh Lagwal
                </h2>
                <p className="mt-1 text-sm font-medium text-[#1877F2]">
                  Creator &amp; Lead Architect · Exavya Assessment &amp; AI Interview Platform
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 pt-1">
                <div className="rounded-xl border border-[#DCE6F9] bg-white/90 p-3.5 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1877F2]">
                    Current Pursuit
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#172B4D]">IIT Patna — MBA</p>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    Specialization in Generative AI &amp; Decision Science
                  </p>
                </div>

                <div className="rounded-xl border border-[#DCE6F9] bg-white/90 p-3.5 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F766E]">
                    Undergraduate Degree
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#172B4D]">
                    B.Tech in Computer Science &amp; Engineering
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">Rayat Bahra University</p>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE6F9] bg-white/85 px-4 py-3 text-sm text-[#1E293B] leading-relaxed">
                <span className="font-semibold text-[#172B4D]">Industry Experience:</span>{" "}
                Previously interned at{" "}
                <span className="rounded bg-[#E8F0FE] px-1.5 py-0.5 font-semibold text-[#1D4ED8]">
                  UptoSkills
                </span>{" "}
                and completed{" "}
                <span className="rounded bg-[#CCFBF1] px-1.5 py-0.5 font-semibold text-[#0F766E]">
                  5 internships
                </span>{" "}
                during college across software engineering and AI-driven systems.
              </div>
            </div>

            <div className="shrink-0 sm:w-64 rounded-xl border border-[#172B4D]/12 bg-[#172B4D] p-5 text-white shadow-md">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
                Direct Support
              </p>
              <p
                className="mt-1.5 text-base font-medium text-white"
                style={{ fontFamily: "'Georgia', 'Times New Roman', serif" }}
              >
                Get in touch
              </p>
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <p className="text-[#94A3B8]">Support Email</p>
                  <a
                    href="mailto:harshlagwal2005@gmail.com"
                    className="mt-0.5 block font-medium text-white hover:text-[#93C5FD] break-all transition-colors"
                  >
                    harshlagwal2005@gmail.com
                  </a>
                </div>
                <div className="border-t border-white/15 pt-3">
                  <p className="text-[#94A3B8]">Contact Number</p>
                  <a
                    href="tel:+916230624011"
                    className="mt-0.5 block font-mono text-sm font-semibold text-white hover:text-[#93C5FD] transition-colors"
                  >
                    6230624011
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}

export function CookiePolicyPage() {
  return (
    <PublicLayout>
      <div className="bg-gradient-to-b from-[#E8F0FE] to-[#FFFFFF] text-[#202124] border-b border-[#DADCE0] pt-28 pb-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="heading-sharp text-3xl sm:text-4xl font-medium">Cookie Policy</h1>
            <p className="mt-2 text-sm sm:text-base text-[#5F6368]">
              Last updated: {CONSENT_LAST_UPDATED} · Policy version {CONSENT_POLICY_VERSION}
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={openCookieSettings}>
            <Cookie className="h-4 w-4" aria-hidden="true" />
            <span>Cookie Settings</span>
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">1. Overview</h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              Exavya uses essential cookies and browser storage to keep you signed in, protect
              requests from cross-site request forgery (CSRF), and keep exams and phone camera
              pairing reliable. Optional visitor analytics runs <strong>only after your explicit
              consent</strong>. We do <strong>not</strong> use advertising cookies or third-party
              ad trackers.
            </p>
            <p>
              Rejecting analytics does not affect sign-in, assessments, proctoring, or AI
              interviews.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              2. Cookies &amp; Browser Storage Used by Exavya
            </h2>
          </CardHeader>
          <CardBody className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#5B6779]">
                  <th className="py-2.5 pr-4 font-semibold">Name</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Category</th>
                  <th className="py-2.5 pr-4 font-semibold">Purpose</th>
                  <th className="py-2.5 font-semibold">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#172033]">
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">__Host-assessment_session</td>
                  <td className="py-3 pr-4">HTTP cookie (HttpOnly, Secure, SameSite=Lax)</td>
                  <td className="py-3 pr-4 font-semibold text-[#1877F2]">Essential</td>
                  <td className="py-3 pr-4">Keeps candidate or staff accounts signed in securely.</td>
                  <td className="py-3">
                    Candidates: up to 12 hours (30 min idle). Staff: up to 4 hours (15 min idle).
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">__Host-assessment_csrf</td>
                  <td className="py-3 pr-4">HTTP cookie (Secure, SameSite=Lax)</td>
                  <td className="py-3 pr-4 font-semibold text-[#1877F2]">Essential</td>
                  <td className="py-3 pr-4">Double-submit CSRF protection for state-changing API requests.</td>
                  <td className="py-3">
                    Matches login session (up to 12 hours for candidates, 4 hours for staff).
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">exavya_chunk_reload</td>
                  <td className="py-3 pr-4">sessionStorage</td>
                  <td className="py-3 pr-4 font-semibold text-[#1877F2]">Essential</td>
                  <td className="py-3 pr-4">Prevents reload loops if a lazy-loaded app chunk fails after an update.</td>
                  <td className="py-3">Current browser tab session (cleared on load).</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">exavya_companion_code</td>
                  <td className="py-3 pr-4">sessionStorage</td>
                  <td className="py-3 pr-4 font-semibold text-[#1877F2]">Essential</td>
                  <td className="py-3 pr-4">Stores the temporary phone camera pairing code during an active exam.</td>
                  <td className="py-3">Current exam session (removed on submit/exit).</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">exavya_cookie_consent</td>
                  <td className="py-3 pr-4">localStorage</td>
                  <td className="py-3 pr-4 font-semibold text-[#1877F2]">Essential</td>
                  <td className="py-3 pr-4">Remembers your cookie choice, policy version, and timestamp so we don&apos;t re-prompt unnecessarily.</td>
                  <td className="py-3">Persistent until cleared or policy version changes.</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs">FingerprintJS visitor_id</td>
                  <td className="py-3 pr-4">In-memory ID + POST /api/v1/analytics/visit</td>
                  <td className="py-3 pr-4 font-semibold text-[#0F766E]">Analytics (Optional)</td>
                  <td className="py-3 pr-4">Pseudonymous browser identifier sent with visited path and User-Agent to <code>app.visitor_events</code> for aggregate staff traffic reports. Loaded with monitoring disabled.</td>
                  <td className="py-3">In memory only in the browser (cleared immediately on withdrawal); server events retained in PostgreSQL.</td>
                </tr>
              </tbody>
            </table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">
              3. How to Change or Withdraw Your Choice
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm text-[#172033] leading-relaxed">
            <p>
              You can change or withdraw your analytics consent at any time by clicking{" "}
              <strong>Cookie Settings</strong> in the footer (or the button at the top of this
              page). Withdrawing stops further visitor tracking, clears the in-memory visitor
              identifier and any analytics keys, and saves your rejected preference so you are not
              prompted again unless the policy version changes.
            </p>
            <p>
              The consent banner is intentionally hidden during active exams and AI interviews so it
              never interrupts or covers your session.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[#172B4D]">4. Contact</h2>
          </CardHeader>
          <CardBody className="space-y-2 text-sm text-[#172033] leading-relaxed">
            <p>
              For questions about cookies or data requests, email{" "}
              <a
                href="mailto:harshlagwal2005@gmail.com"
                className="font-medium text-[#1877F2] hover:underline"
              >
                harshlagwal2005@gmail.com
              </a>
              . You can also review our{" "}
              <Link to="/privacy" className="font-medium text-[#1877F2] hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
          </CardBody>
        </Card>
      </div>
    </PublicLayout>
  );
}

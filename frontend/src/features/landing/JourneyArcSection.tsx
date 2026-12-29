import {
  BarChart3,
  Building2,
  ClipboardCheck,
  Eye,
  FileCheck2,
  KeyRound,
  Lock,
  MailCheck,
  QrCode,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { type ReactNode } from "react";

interface JourneyNode {
  title: string;
  subtitle: string;
  icon: ReactNode;
  ringColor: string;
  dotColor: string;
}

const CANDIDATE_JOURNEY: JourneyNode[] = [
  {
    title: "Candidate Sign Up & Verify",
    subtitle: "Email verification & DPDP consent",
    icon: <MailCheck className="h-5 w-5 text-[#1877F2]" />,
    ringColor: "border-[#1877F2]/45",
    dotColor: "bg-[#1877F2]",
  },
  {
    title: "Institution Linking",
    subtitle: "AISHE / UGC / AICTE search",
    icon: <Building2 className="h-5 w-5 text-[#0F766E]" />,
    ringColor: "border-[#14B8A6]/50",
    dotColor: "bg-[#14B8A6]",
  },
  {
    title: "Readiness & Phone QR",
    subtitle: "Laptop or mobile companion cam/mic",
    icon: <QrCode className="h-5 w-5 text-[#2563EB]" />,
    ringColor: "border-[#3B82F6]/45",
    dotColor: "bg-[#3B82F6]",
  },
  {
    title: "Fullscreen Secure Exam",
    subtitle: "UTC timer, autosave & AI proctoring",
    icon: <Lock className="h-5 w-5 text-[#D97706]" />,
    ringColor: "border-[#F59E0B]/50",
    dotColor: "bg-[#F59E0B]",
  },
  {
    title: "Submit & Review Hold",
    subtitle: "Auto-graded into PENDING_RELEASE",
    icon: <ClipboardCheck className="h-5 w-5 text-[#0F766E]" />,
    ringColor: "border-[#14B8A6]/50",
    dotColor: "bg-[#14B8A6]",
  },
  {
    title: "Published Results & Charts",
    subtitle: "Subject-wise analytics & appeals",
    icon: <BarChart3 className="h-5 w-5 text-[#1877F2]" />,
    ringColor: "border-[#1877F2]/45",
    dotColor: "bg-[#1877F2]",
  },
];

const STAFF_JOURNEY: JourneyNode[] = [
  {
    title: "Invite-Only Onboarding",
    subtitle: "Admin-issued single-use token",
    icon: <UserPlus className="h-5 w-5 text-[#172B4D]" />,
    ringColor: "border-[#172B4D]/35",
    dotColor: "bg-[#172B4D]",
  },
  {
    title: "TOTP Authenticator MFA",
    subtitle: "Google Authenticator 6-digit code",
    icon: <KeyRound className="h-5 w-5 text-[#1877F2]" />,
    ringColor: "border-[#1877F2]/45",
    dotColor: "bg-[#1877F2]",
  },
  {
    title: "Author MCQs & Publish",
    subtitle: "Private answer keys & assignments",
    icon: <FileCheck2 className="h-5 w-5 text-[#0F766E]" />,
    ringColor: "border-[#14B8A6]/50",
    dotColor: "bg-[#14B8A6]",
  },
  {
    title: "Inspect Papers & Warnings",
    subtitle: "View answers, phone & gaze flags",
    icon: <Eye className="h-5 w-5 text-[#D97706]" />,
    ringColor: "border-[#F59E0B]/50",
    dotColor: "bg-[#F59E0B]",
  },
  {
    title: "Human Review & Broadcast",
    subtitle: "Resolve cases & notify students",
    icon: <UserCheck className="h-5 w-5 text-[#0F766E]" />,
    ringColor: "border-[#14B8A6]/50",
    dotColor: "bg-[#14B8A6]",
  },
  {
    title: "Publish Final Reports",
    subtitle: "Release scores + immutable audit log",
    icon: <ShieldCheck className="h-5 w-5 text-[#1877F2]" />,
    ringColor: "border-[#1877F2]/45",
    dotColor: "bg-[#1877F2]",
  },
];

function JourneyColumn({
  eyebrow,
  title,
  items,
}: {
  eyebrow: string;
  title: string;
  items: JourneyNode[];
}) {
  return (
    <div className="p-6 sm:p-8">
      <p className="text-xs font-medium uppercase tracking-widest text-[#2563EB]">{eyebrow}</p>
      <h3 className="heading-sharp mt-1 text-xl sm:text-2xl font-medium text-[#172B4D]">{title}</h3>

      <div className="relative mt-6 flex flex-col gap-3.5">
        <div
          className="pointer-events-none absolute left-[4px] top-6 bottom-6 w-px border-l border-dashed border-[#CBD5E1]"
          aria-hidden="true"
        />

        {items.map((node) => (
          <div key={node.title} className="relative z-10 flex items-center gap-3.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${node.dotColor} shrink-0 ring-4 ring-white`}
              aria-hidden="true"
            />
            <div className="flex items-center flex-1 min-w-0">
              <div
                className={`relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-dotted ${node.ringColor} bg-white shadow-sm`}
              >
                {node.icon}
              </div>
              <div className="-ml-4 flex-1 min-w-0 rounded-r-full border border-[#DBEAFE] bg-white/90 py-2.5 pl-7 pr-5 shadow-[0_1px_2px_rgba(20,35,59,0.03)]">
                <p className="text-sm font-medium text-[#14233B] leading-tight truncate">
                  {node.title}
                </p>
                <p className="mt-0.5 text-xs text-[#5B6779] leading-tight truncate">
                  {node.subtitle}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function JourneyArcSection() {
  return (
    <section id="journeys" className="bg-white py-18 border-b border-[#E2E8F0]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-widest text-[#2563EB]">
            Role-Separated Architecture
          </p>
          <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#172B4D]">
            Candidate &amp; Staff Journeys
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#64748B]">
            Separate authentication, permissions, and workflows from sign-in to published results.
          </p>
        </div>

        <div className="mt-10 rounded-2xl border border-[#DBEAFE] bg-gradient-to-br from-white via-[#F5F9FF] to-[#EBF3FF] shadow-sm overflow-hidden grid lg:grid-cols-2 lg:divide-x lg:divide-[#DBEAFE]">
          <JourneyColumn
            eyebrow="Candidate Portal"
            title="Sign In to Verified Results"
            items={CANDIDATE_JOURNEY}
          />
          <JourneyColumn
            eyebrow="Staff Operations Portal"
            title="Invite, Author, Review & Publish"
            items={STAFF_JOURNEY}
          />
        </div>
      </div>
    </section>
  );
}

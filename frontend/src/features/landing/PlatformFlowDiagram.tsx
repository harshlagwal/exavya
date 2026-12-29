import {
  ClipboardCheck,
  Database,
  Eye,
  FileCheck2,
  FileText,
  Mic,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";

interface FlowConfig {
  triggerTitle: string;
  triggerStatus: string;
  triggerPrefix: string;
  triggerHighlight: string;
  triggerSuffix: string;
  triggerNote: string;
  triggerFooter: string;
  nodes: readonly {
    id: string;
    dark: boolean;
    icon: typeof Database;
    iconTint: string;
    header: string;
    prefix: string;
    highlight: string;
    suffix: string;
  }[];
  columns: readonly { title: string; body: string }[];
}

const FLOW_CONFIGS: Record<"assessment" | "interview", FlowConfig> = {
  assessment: {
    triggerTitle: "Exam Session",
    triggerStatus: "Server Timer Active",
    triggerPrefix: "Camera & Phone QR verified. Server locked a 30-min",
    triggerHighlight: "exam timer",
    triggerSuffix: "and randomized 10 questions.",
    triggerNote: "Zero client-side timer trust. Every save and submission validates on the server.",
    triggerFooter: "Exavya verified session",
    nodes: [
      {
        id: "db",
        dark: true,
        icon: Database,
        iconTint: "text-[#60A5FA]",
        header: "Protected Answer Keys",
        prefix: "Every answer saves as you click; answer keys stay",
        highlight: "locked on the server",
        suffix: "away from browsers.",
      },
      {
        id: "proctor",
        dark: true,
        icon: Eye,
        iconTint: "text-[#38BDF8]",
        header: "Live Monitoring & Phone QR",
        prefix: "Focus and device signals log transparently; companion streams",
        highlight: "stop on submit",
        suffix: ".",
      },
      {
        id: "review",
        dark: false,
        icon: ClipboardCheck,
        iconTint: "text-[#2563EB]",
        header: "Human Proctor Sign-Off",
        prefix: "Auto-graded scores stay",
        highlight: "under review",
        suffix: "until staff inspect flagged sessions and publish.",
      },
      {
        id: "audit",
        dark: false,
        icon: FileCheck2,
        iconTint: "text-[#2563EB]",
        header: "Verified Results & Appeals",
        prefix: "Subject-wise scorecards, candidate appeals, and",
        highlight: "tamper-evident logs",
        suffix: "stay backed by evidence.",
      },
    ],
    columns: [
      {
        title: "Server-Enforced Timing",
        body: "Deadlines, instant answer saving, and automatic recovery if your connection drops.",
      },
      {
        title: "Verified Indian Colleges",
        body: "Search recognised AISHE, UGC, and AICTE institutions directly during sign-up.",
      },
      {
        title: "Invite-Only Staff Access",
        body: "Proctor and administrator consoles protected by mandatory authenticator MFA.",
      },
    ],
  },
  interview: {
    triggerTitle: "AI Interview Session",
    triggerStatus: "Voice Pipeline Active",
    triggerPrefix: "Optional PDF/DOCX resume parsed &",
    triggerHighlight: "encrypted at rest",
    triggerSuffix: "with microphone readiness verified.",
    triggerNote: "NVIDIA Nemotron, Faster-Whisper STT, and Edge TTS orchestrated server-side.",
    triggerFooter: "Exavya AI Interview Studio",
    nodes: [
      {
        id: "resume",
        dark: true,
        icon: FileText,
        iconTint: "text-[#60A5FA]",
        header: "Resume-Grounded Questions",
        prefix: "Follow-ups explore verified skills & projects—never",
        highlight: "invented experience",
        suffix: "outside your profile.",
      },
      {
        id: "intent",
        dark: true,
        icon: Mic,
        iconTint: "text-[#38BDF8]",
        header: "Response Intent Guard",
        prefix: "Audio checks and repeat requests reply helpfully with",
        highlight: "no question consumed",
        suffix: ".",
      },
      {
        id: "rubric",
        dark: false,
        icon: ClipboardCheck,
        iconTint: "text-[#2563EB]",
        header: "Advisory 6-Category Rubric",
        prefix: "AI evaluation cites verbatim quotes and remains",
        highlight: "advisory only",
        suffix: "with no auto-rejection.",
      },
      {
        id: "publish",
        dark: false,
        icon: UserCheck,
        iconTint: "text-[#2563EB]",
        header: "Human Staff Publishing",
        prefix: "Authorized staff review transcripts, set final scores, and",
        highlight: "publish once",
        suffix: "with audit trails.",
      },
    ],
    columns: [
      {
        title: "English, Hindi & Hinglish",
        body: "Multilingual voice & editable captions with typed-answer fallback anytime.",
      },
      {
        title: "Local Camera Privacy",
        body: "Camera preview stays local in your browser unless recording is separately disclosed.",
      },
      {
        title: "Staff Review Authority",
        body: "Final decisions and score overrides always remain with human staff.",
      },
    ],
  },
};

export function PlatformFlowDiagram({
  variant = "assessment",
}: {
  variant?: "assessment" | "interview";
}) {
  const cfg = FLOW_CONFIGS[variant];
  return (
    <div className="mt-10">
      {/* Blue & White Gradient Flow Canvas */}
      <div
        className="relative overflow-hidden rounded-[28px] border border-[#BFDBFE]/80 p-5 sm:p-8 lg:p-10 shadow-[0_24px_60px_rgba(37,99,235,0.08)]"
        style={{
          background:
            "radial-gradient(85% 95% at 32% 18%, rgba(191, 219, 254, 0.72) 0%, rgba(219, 234, 254, 0.56) 38%, rgba(239, 246, 255, 0.88) 72%, #FFFFFF 100%)",
        }}
      >
        {/* Animated SVG Connector Lines (Desktop) */}
        <svg
          viewBox="0 0 1000 420"
          preserveAspectRatio="none"
          className="pointer-events-none hidden lg:block absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <path d="M 305 210 L 385 210" fill="none" stroke="rgba(37, 99, 235, 0.25)" strokeWidth="1.75" />
          <path
            d="M 305 210 L 385 210"
            fill="none"
            stroke="#2563EB"
            strokeWidth="2"
            strokeLinecap="round"
            className="animate-flow-dash"
          />

          {[
            "M 455 210 C 495 210, 495 56, 535 56",
            "M 455 210 C 495 210, 495 158, 535 158",
            "M 455 210 C 495 210, 495 262, 535 262",
            "M 455 210 C 495 210, 495 364, 535 364",
          ].map((d, idx) => (
            <g key={idx}>
              <path d={d} fill="none" stroke="rgba(37, 99, 235, 0.22)" strokeWidth="1.75" />
              <path
                d={d}
                fill="none"
                stroke="#2563EB"
                strokeWidth="2"
                strokeLinecap="round"
                className="animate-flow-dash"
                style={{ animationDelay: `${idx * 0.25}s` }}
              />
            </g>
          ))}
        </svg>

        <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
          {/* Left Trigger Node (Dark Card) */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl bg-[#0B1120] text-white p-5 shadow-[0_18px_40px_rgba(11,17,32,0.28)] border border-white/10">
              <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                <span className="inline-flex items-center gap-2 font-medium text-white">
                  <ShieldCheck className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
                  {cfg.triggerTitle}
                </span>
                <span>{cfg.triggerStatus}</span>
              </div>

              <div className="mt-4 rounded-xl bg-white/[0.06] border border-white/10 p-3.5 text-[13px] leading-relaxed text-white/90">
                {cfg.triggerPrefix}{" "}
                <span className="rounded bg-[#2563EB]/35 px-1.5 py-0.5 text-[#93C5FD] font-medium">
                  {cfg.triggerHighlight}
                </span>{" "}
                {cfg.triggerSuffix}
              </div>

              <p className="mt-3.5 text-xs text-white/75 leading-relaxed">{cfg.triggerNote}</p>

              <div className="mt-4 flex items-center gap-2 text-[11px] text-white/55">
                <ExavyaLogo variant="mark" size="sm" />
                <span>{cfg.triggerFooter}</span>
              </div>
            </div>
          </div>

          {/* Center Exavya Engine Hub */}
          <div className="lg:col-span-2 flex flex-col items-center justify-center py-2">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-[0_12px_32px_rgba(37,99,235,0.22)] border border-[#BFDBFE]">
              <ExavyaLogo variant="mark" size="md" />
            </div>
            <span className="mt-2 text-xs font-semibold tracking-tight text-[#172B4D]">
              Exavya
            </span>
          </div>

          {/* Right 4 Branching Outcome Cards */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            {cfg.nodes.map((node) => {
              const Icon = node.icon;
              return (
                <div
                  key={node.id}
                  className={`rounded-2xl px-4 py-3.5 transition-transform duration-200 hover:-translate-y-0.5 ${
                    node.dark
                      ? "bg-[#0B1120] text-white border border-white/10 shadow-[0_14px_30px_rgba(11,17,32,0.22)]"
                      : "bg-white text-[#172B4D] border border-[#E2E8F0] shadow-[0_10px_28px_rgba(23,43,77,0.06)]"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Icon className={`mt-1 h-4 w-4 shrink-0 ${node.iconTint}`} aria-hidden="true" />
                    <div className="min-w-0 text-[13px] leading-snug">
                      <p
                        className={`text-xs font-medium ${
                          node.dark ? "text-white/60" : "text-[#64748B]"
                        }`}
                      >
                        {node.header}
                      </p>
                      <p className={`mt-1 ${node.dark ? "text-white/90" : "text-[#172B4D]"}`}>
                        {node.prefix}{" "}
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            node.dark
                              ? "bg-[#2563EB]/35 text-[#93C5FD]"
                              : "bg-[#DBEAFE] text-[#1D4ED8]"
                          }`}
                        >
                          {node.highlight}
                        </span>
                        {node.suffix.startsWith(".") ? node.suffix : ` ${node.suffix}`}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3 Clean Summary Columns Below Diagram */}
      <div className="mt-10 grid gap-8 sm:grid-cols-3 px-1">
        {cfg.columns.map((col) => (
          <div key={col.title}>
            <h3 className="text-base font-medium text-[#172B4D]">{col.title}</h3>
            <p className="mt-1.5 text-sm text-[#64748B] leading-relaxed">{col.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

const EXAM_COLLECTION_CARDS = [
  {
    number: "01",
    category: "ANALYTICS",
    title: "Unified Analytics.",
    description:
      "Subject-wise score breakdowns, attempt history, and verified result publishing in one clear workspace.",
    bgClass: "bg-[#0F766E]",
    to: "/login",
  },
  {
    number: "02",
    category: "READINESS",
    title: "Seamless Readiness.",
    description:
      "Pair your phone over Wi-Fi via QR in seconds when your laptop camera or microphone is unavailable.",
    bgClass: "bg-[#1877F2]",
    to: "/ai-interview",
  },
  {
    number: "03",
    category: "SAFEGUARDS",
    title: "Automated Safeguards.",
    description:
      "Server-enforced deadlines, instant PostgreSQL autosave, and human-reviewed integrity signals.",
    bgClass: "bg-[#1E293B]",
    to: "/proctoring-notice",
  },
] as const;

const PORTAL_MODES = {
  exams: {
    label: "Exam Workspace",
    to: "/login",
    cta: "Open Candidate Portal",
    rows: [
      { title: "Server-Authoritative Timer", detail: "UTC deadlines enforced independently of browser clocks." },
      { title: "Instant PostgreSQL Autosave", detail: "Every answer revision is persisted as you progress." },
      { title: "Phone QR & Optional SEB", detail: "Wi-Fi companion camera pairing or Safe Exam Browser lockdown." },
      { title: "Staff Review & Appeals", detail: "Integrity flags and score releases require human sign-off." },
    ],
  },
  interviews: {
    label: "AI Voice Studio",
    to: "/ai-interview",
    cta: "Explore AI Interview",
    rows: [
      { title: "Resume-Grounded Questions", detail: "Optional PDF/DOCX extraction of verified skills and projects." },
      { title: "Multilingual Voice Pipeline", detail: "NVIDIA Nemotron, Faster-Whisper STT, and Edge TTS in EN/HI/Hinglish." },
      { title: "Non-Consuming Audio Checks", detail: "Microphone tests and repeat requests never advance question numbers." },
      { title: "Advisory Rubric + Staff Publish", detail: "Six-category AI rubric reviewed and published by authorized staff." },
    ],
  },
} as const;

export function DashboardShowcaseSection() {
  const [mode, setMode] = useState<"exams" | "interviews">("exams");
  const active = PORTAL_MODES[mode];

  return (
    <section className="bg-[#F8F9FA] py-20 border-b border-[#DADCE0]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-20">
        {/* Block 1: Single Signature 3-Card Showcase */}
        <div>
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="heading-sharp text-3xl sm:text-4xl font-medium text-[#172B4D]">
              Stop switching tools.{" "}
              <span className="text-[#1877F2]">Run verified exams.</span>
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#5F6368]">
              Everything from candidate onboarding and QR camera pairing to subject analytics in
              one unified workspace.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {EXAM_COLLECTION_CARDS.map((card) => (
              <Link
                key={card.number}
                to={card.to}
                className={`group relative overflow-hidden rounded-[20px] ${card.bgClass} p-8 min-h-[340px] flex flex-col justify-between text-white shadow-[0_14px_34px_rgba(23,43,77,0.12)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_48px_rgba(23,43,77,0.18)]`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/80">
                  {card.number} — {card.category}
                </span>

                <div className="mt-auto pt-12 pr-14">
                  <h3 className="text-2xl font-medium tracking-tight leading-snug">
                    {card.title}
                  </h3>
                  <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                    {card.description}
                  </p>
                </div>

                <span
                  aria-hidden="true"
                  className="absolute bottom-7 right-7 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#172B4D] shadow-md transition-transform duration-300 group-hover:scale-105"
                >
                  <ArrowRight className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        </div>

        {/* Block 2: Clean White Interactive Panel + Copy Split (Zero extra colored cards) */}
        <div className="grid gap-10 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-[0_10px_30px_rgba(23,43,77,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div role="tablist" aria-label="Portal capabilities" className="inline-flex rounded-xl bg-[#F5F8FF] p-1 border border-[#DCE6F7]">
                {(["exams", "interviews"] as const).map((key) => {
                  const selected = mode === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setMode(key)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? "bg-white text-[#1877F2] shadow-2xs"
                          : "text-[#5F6368] hover:text-[#172B4D]"
                      }`}
                    >
                      {PORTAL_MODES[key].label}
                    </button>
                  );
                })}
              </div>

              <Link
                to={active.to}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1877F2] hover:underline"
              >
                <span>{active.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <dl className="divide-y divide-[#E2E8F0] mt-2">
              {active.rows.map((row) => (
                <div key={row.title} className="py-3.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                  <dt className="text-sm font-medium text-[#172B4D]">{row.title}</dt>
                  <dd className="text-xs text-[#5F6368] sm:text-right max-w-sm">{row.detail}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1877F2]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              All-in-one portal
            </span>
            <h2 className="heading-sharp text-3xl sm:text-4xl font-medium text-[#172B4D]">
              Manage exams and interviews in one place.
            </h2>
            <p className="text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Candidates view assigned assessments, complete AI voice interviews, run readiness
              checks, and track published results from one clean interface.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2 text-sm text-[#172B4D]">
              {[
                "Server UTC Timer",
                "Instant Autosave",
                "AISHE Verified",
                "Human Appeals",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#1877F2] shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

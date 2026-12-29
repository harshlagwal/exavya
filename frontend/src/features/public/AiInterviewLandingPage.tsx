import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  Code2,
  Cpu,
  Mic,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PublicLayout } from "../../app/layouts/PublicLayout";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";
import { Button } from "../../components/ui/Button";
import { useMe } from "../../lib/auth/useAuth";
import { useSmoothScroll } from "../../lib/motion/SmoothScrollProvider";
import { EXAVYA_MOTION, gsap } from "../../lib/motion/gsapConfig";
import { useMotionScope } from "../../lib/motion/useMotionScope";
import { HeroDotMatrix } from "../landing/HeroDotMatrix";
import { PlatformFlowDiagram } from "../landing/PlatformFlowDiagram";
import { AnimatedWhiteDots } from "./AnimatedWhiteDots";
import { EditorialCollectionCards } from "./EditorialCollectionCards";

import { LiveOrb, type LiveOrbState } from "../../components/ui/live-orb";

const ORB_DEMO_CYCLE: Array<{ state: LiveOrbState; label: string; dot: string }> = [
  { state: "ready", label: "Ready for voice or typed response", dot: "bg-[#1877F2]" },
  { state: "listening", label: "Listening to candidate answer", dot: "bg-[#14B8A6] animate-pulse" },
  { state: "thinking", label: "Preparing next question", dot: "bg-[#1877F2] animate-pulse" },
  { state: "speaking", label: "Exavya AI is speaking", dot: "bg-[#1877F2] animate-pulse" },
];

const DISCIPLINES = [
  {
    name: "IT and Computer Science",
    icon: Code2,
    note: "Software engineering, Python, data structures, databases, web APIs, and system projects.",
  },
  {
    name: "Engineering",
    icon: Cpu,
    note: "Core engineering fundamentals, design trade-offs, tooling, and applied problem-solving.",
  },
  {
    name: "Business Administration",
    icon: Briefcase,
    note: "Operations, management scenarios, strategy, stakeholder communication, and case reasoning.",
  },
  {
    name: "Commerce",
    icon: Building2,
    note: "Accounting principles, financial analysis, reconciliation, taxation, and reporting.",
  },
  {
    name: "Arts and Humanities",
    icon: BookOpen,
    note: "Research methodology, critical analysis, structured argumentation, and domain inquiry.",
  },
] as const;

const HOW_IT_WORKS_STAGES = [
  {
    step: "01",
    title: "Prepare your profile",
    detail: "Choose your discipline and language, and optionally upload a text-based PDF, DOCX, or TXT resume.",
  },
  {
    step: "02",
    title: "Check camera and microphone",
    detail: "Test your microphone level and verify local camera preview—or pair your phone camera via QR.",
  },
  {
    step: "03",
    title: "Start your AI conversation",
    detail: "Listen to spoken questions, answer via voice or typed transcript, and review before submitting.",
  },
  {
    step: "04",
    title: "Receive a human-reviewed outcome",
    detail: "Staff inspect your transcript and AI advisory rubric before publishing your final decision.",
  },
] as const;

export function AiInterviewLandingPage() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { scrollToTarget } = useSmoothScroll();
  const [orbStep, setOrbStep] = useState(0);
  const scopeRef = useRef<HTMLDivElement>(null);

  useMotionScope(scopeRef, () => {
    const mm = gsap.matchMedia();
    mm.add(
      {
        isDesktop: "(min-width: 768px)",
        isMobile: "(max-width: 767px)",
      },
      (context) => {
        const isMobile = Boolean(context.conditions?.isMobile);
        const cfg = isMobile ? EXAVYA_MOTION.mobile : EXAVYA_MOTION.desktop;

        gsap.from("[data-motion='ai-hero']", {
          y: cfg.y,
          opacity: 0,
          duration: cfg.duration,
          stagger: cfg.stagger,
          ease: EXAVYA_MOTION.ease,
          clearProps: "transform,opacity",
        });

        if (!isMobile) {
          gsap.to("[data-motion='hero-dots-layer']", {
            y: -14,
            ease: "none",
            scrollTrigger: {
              trigger: "[data-motion='ai-hero-section']",
              start: "top top",
              end: "bottom top",
              scrub: 0.6,
            },
          });
        }

        gsap.from("[data-motion='discipline-item']", {
          y: cfg.y,
          opacity: 0,
          duration: cfg.duration,
          stagger: cfg.stagger,
          ease: EXAVYA_MOTION.ease,
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: "[data-motion='discipline-grid']",
            start: "top 86%",
            once: true,
          },
        });

        gsap.from("[data-motion='stage-item']", {
          y: cfg.y,
          opacity: 0,
          duration: cfg.duration,
          stagger: cfg.stagger,
          ease: EXAVYA_MOTION.ease,
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: "[data-motion='stage-grid']",
            start: "top 86%",
            once: true,
          },
        });
      },
    );
    return () => mm.revert();
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setOrbStep((prev) => (prev + 1) % ORB_DEMO_CYCLE.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  const currentOrb = ORB_DEMO_CYCLE[orbStep];

  const handleStartInterview = () => {
    if (me?.roles?.includes("CANDIDATE")) {
      navigate("/candidate/interview");
    } else {
      navigate("/login?next=/candidate/interview");
    }
  };

  return (
    <PublicLayout>
      <div ref={scopeRef}>
      {/* 1. Editorial Hero with Exavya Dot Matrix & Centered Brand Lockup */}
      <section
        data-motion="ai-hero-section"
        className="relative overflow-hidden bg-white pt-28 pb-20 sm:pt-36 sm:pb-24 border-b border-[#E2E8F0]"
      >
        <div data-motion="hero-dots-layer" className="absolute inset-0 pointer-events-none">
          <HeroDotMatrix />
        </div>
        <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 text-center">
          <div data-motion="ai-hero" className="inline-flex items-center justify-center gap-2">
            <ExavyaLogo variant="full" size="md" />
            <span className="text-xl font-bold tracking-tight text-[#1877F2]">ai</span>
          </div>
          <h1
            data-motion="ai-hero"
            className="heading-sharp mt-6 text-4xl sm:text-6xl font-medium tracking-tight text-[#172B4D] leading-[1.08]"
          >
            An interview beyond the ordinary.
          </h1>
          <p
            data-motion="ai-hero"
            className="mx-auto mt-6 max-w-2xl text-base sm:text-xl text-[#5F6368] leading-relaxed"
          >
            A more thoughtful way to understand your experience, skills and potential.
          </p>
          <div data-motion="ai-hero" className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => scrollToTarget("experience-cards", { offset: -72 })}
            >
              <span>Explore AI Interview</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="secondary" size="lg" onClick={handleStartInterview}>
              <span>Start Your Interview</span>
            </Button>
          </div>
        </div>
      </section>

      {/* 2. Three Editorial Collection Cards + Quick-View Modal */}
      <EditorialCollectionCards onStartInterview={handleStartInterview} />

      {/* 3. Resume Intelligence Section */}
      <section className="bg-white py-20 sm:py-24 border-b border-[#E2E8F0]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
              Resume Intelligence
            </p>
            <h2 className="heading-sharp text-2xl sm:text-4xl font-medium text-[#172B4D]">
              Grounded in what you actually built.
            </h2>
            <p className="text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Upload an optional PDF, DOCX, or TXT resume during setup. Exavya extracts your
              verified education, skills, projects, and experience—never inventing unmentioned
              companies or tools—so follow-up questions reflect your real background.
            </p>
            <ul className="space-y-3 text-sm text-[#172B4D]">
              {[
                "PDF and DOCX resume upload with server-side text extraction.",
                "Identifies education, technical or domain skills, projects, and experience.",
                "Resume is completely optional—you can continue without a resume anytime.",
                "Unsupported scanned or image-only PDFs require OCR or a text-based file.",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="h-4 w-4 text-[#14B8A6] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-7 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#172B4D]">
                Extraction Status Lifecycle
              </span>
              <span className="text-xs font-semibold text-[#137333]">Analysed</span>
            </div>

            <ol className="grid grid-cols-3 gap-4 text-xs">
              {[
                { step: "01", label: "Uploaded", note: "File validated" },
                { step: "02", label: "Processing", note: "PDF / DOCX parsed" },
                { step: "03", label: "Analysed", note: "Encrypted in DB" },
              ].map((s) => (
                <li key={s.step} className="space-y-1.5 border-t-2 border-[#1877F2] pt-3">
                  <span className="font-mono text-[11px] font-semibold text-[#1877F2]">
                    {s.step}
                  </span>
                  <p className="font-semibold text-[#172B4D]">{s.label}</p>
                  <p className="text-[11px] text-[#5F6368]">{s.note}</p>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4 text-xs text-[#5F6368]">
              <span>
                If extraction fails (<strong className="text-[#172B4D]">Failed</strong>), choose{" "}
                <strong className="text-[#172B4D]">Continue without resume</strong>.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Conversational AI Interview Section */}
      <section className="bg-[#F5F8FF] py-20 sm:py-24 border-b border-[#E2E8F0]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 rounded-2xl border border-[#E2E8F0] bg-white p-7 sm:p-9 flex flex-col items-center text-center">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#5F6368]">
              Illustrative Preview — Sign in to start a live session
            </span>
            <div className="mt-4 flex items-center justify-center">
              <LiveOrb
                variant="exavya"
                state={currentOrb.state}
                audioLevel={currentOrb.state === "speaking" ? 0.62 : currentOrb.state === "listening" ? 0.25 : 0}
                size={208}
              />
            </div>
            <div className="mt-2 text-xs font-bold tracking-[0.22em] text-[#172B4D] uppercase">
              EXAVYA AI
            </div>
            <div
              aria-live="polite"
              className="mt-2.5 inline-flex items-center gap-2 rounded-full bg-white/85 border border-[#BFDBFE]/80 px-4 py-1.5 text-xs font-medium text-[#172B4D] shadow-[0_6px_20px_rgba(24,119,242,0.08)]"
            >
              <span className={`h-2 w-2 rounded-full ${currentOrb.dot}`} aria-hidden="true" />
              <span>{currentOrb.label}</span>
            </div>
            <p className="mt-4 max-w-md text-sm text-[#172B4D] leading-relaxed">
              “You mentioned building an AI Interview Assessment System using FastAPI and
              PostgreSQL. What was your role in developing it?”
            </p>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
              Conversational Voice Pipeline
            </p>
            <h2 className="heading-sharp text-2xl sm:text-4xl font-medium text-[#172B4D]">
              Natural voice interaction with transparent safeguards.
            </h2>
            <p className="text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Built on server-side AI orchestration so credentials never reach the browser, and
              candidates can speak or edit transcripts before submitting.
            </p>
            <dl className="divide-y divide-[#DCE6F7] border-y border-[#DCE6F7] text-sm">
              <div className="py-4">
                <dt className="font-semibold text-[#172B4D]">NVIDIA Nemotron Reasoning</dt>
                <dd className="mt-1 text-xs text-[#5F6368] leading-relaxed">
                  Generates contextual follow-ups grounded in your verified resume and prior
                  answers, plus structured 6-category advisory evaluations.
                </dd>
              </div>
              <div className="py-4">
                <dt className="font-semibold text-[#172B4D]">
                  Faster-Whisper Transcription &amp; Edge TTS
                </dt>
                <dd className="mt-1 text-xs text-[#5F6368] leading-relaxed">
                  CPU Faster-Whisper with FFmpeg audio decoding and RMS voice-activity detection,
                  paired with Edge TTS neural voices (`en-IN` / `hi-IN`).
                </dd>
              </div>
              <div className="py-4">
                <dt className="font-semibold text-[#172B4D]">
                  English, Hindi &amp; Hinglish Support
                </dt>
                <dd className="mt-1 text-xs text-[#5F6368] leading-relaxed">
                  Supports English, Hindi, and Hinglish code-switching. Background noise, strong
                  regional accents, or rapid code-switching can reduce speech accuracy—editable
                  transcripts and typed answers remain available at every step.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* 5. Academic Disciplines */}
      <section className="bg-white py-20 sm:py-24 border-b border-[#E2E8F0]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
              Academic Disciplines
            </p>
            <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#172B4D]">
              Questions adapted to your field of study.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Interviews adjust terminology, difficulty progression, and evaluation context to match
              the candidate&apos;s academic discipline.
            </p>
          </div>

          <div
            data-motion="discipline-grid"
            className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border-y border-[#E2E8F0] divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]"
          >
            {DISCIPLINES.map((disc) => {
              const Icon = disc.icon;
              return (
                <div
                  key={disc.name}
                  data-motion="discipline-item"
                  className="py-6 sm:px-5 first:sm:pl-0 last:sm:pr-0 space-y-2.5"
                >
                  <Icon className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[#172B4D]">{disc.name}</h3>
                  <p className="text-xs text-[#5F6368] leading-relaxed">{disc.note}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. How Exavya AI Interview Works (Interactive Flow Diagram) */}
      <section className="bg-[#F5F8FF] py-20 sm:py-24 border-b border-[#E2E8F0]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
              How Exavya AI Interview Works
            </p>
            <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#172B4D]">
              Engineered for grounded conversations and human oversight.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#5F6368] leading-relaxed">
              Every voice interview runs through one server-controlled pipeline—from encrypted
              resume parsing and intent checks to staff publishing.
            </p>
          </div>

          <PlatformFlowDiagram variant="interview" />

          <div
            data-motion="stage-grid"
            className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            {HOW_IT_WORKS_STAGES.map((item) => (
              <div
                key={item.step}
                data-motion="stage-item"
                className="border-t-2 border-[#1877F2]/30 pt-5 space-y-2"
              >
                <span className="font-mono text-sm font-semibold text-[#1877F2]">{item.step}</span>
                <h3 className="text-base font-semibold text-[#172B4D]">{item.title}</h3>
                <p className="text-xs text-[#5F6368] leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Final CTA — Navy Editorial Band with Animated White Dots */}
      <section className="relative overflow-hidden bg-[#172B4D] py-20 sm:py-24 text-white">
        <AnimatedWhiteDots pattern="drift" />
        <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 text-center">
          <h2 className="heading-sharp text-3xl sm:text-5xl font-medium text-white">
            Your experience deserves to be heard.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base text-white/80">
            Sign in with your candidate account to prepare your resume, check your microphone, and
            begin your interview.
          </p>
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={handleStartInterview}
              className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-semibold text-[#172B4D] shadow-md hover:bg-[#F5F8FF] transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer motion-reduce:transition-none"
            >
              <Mic className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <span>Start Your AI Interview</span>
            </button>
          </div>
        </div>
      </section>
      </div>
    </PublicLayout>
  );
}

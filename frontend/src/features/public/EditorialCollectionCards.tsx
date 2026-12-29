import { ArrowRight, CheckCircle2, ClipboardCheck, FileText, Mic, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { EXAVYA_MOTION, gsap } from "../../lib/motion/gsapConfig";
import { useMotionScope } from "../../lib/motion/useMotionScope";
import { AnimatedWhiteDots, type DotPattern } from "./AnimatedWhiteDots";

export interface CollectionCardSpec {
  id: "preparation" | "conversation" | "review";
  number: "01" | "02" | "03";
  category: string;
  title: string;
  content: string;
  bgClass: string;
  dotPattern: DotPattern;
  whatToExpect: string[];
  supportedCapabilities: string[];
  ctaLabel: string;
}

export const COLLECTION_CARDS: CollectionCardSpec[] = [
  {
    id: "preparation",
    number: "01",
    category: "PREPARATION",
    title: "Your experience, understood.",
    content: "Resume intelligence, education, verified extracted skills and projects.",
    bgClass: "bg-[#1877F2]",
    dotPattern: "arc",
    whatToExpect: [
      "Upload an optional text-based PDF, DOCX, or TXT resume—or paste key highlights.",
      "Inspect verified extracted education, skills, projects, and experience before starting.",
      "Continue without a resume anytime for general discipline-appropriate questions.",
    ],
    supportedCapabilities: [
      "Server-side PDF (pypdf) and DOCX XML extraction with unreadable/scanned PDF detection",
      "Encrypted-at-rest profile storage in PostgreSQL and untrusted-data prompt fencing",
      "Live setup lifecycle badges: Uploaded, Processing, Analysed, Failed, Continue without resume",
    ],
    ctaLabel: "Prepare & Start Interview",
  },
  {
    id: "conversation",
    number: "02",
    category: "CONVERSATION",
    title: "A conversation that adapts.",
    content: "Live AI interview, voice interaction, contextual follow-up questions.",
    bgClass: "bg-[#1D4ED8]",
    dotPattern: "drift",
    whatToExpect: [
      "Natural progression across basic, intermediate, and role-relevant interview questions.",
      "Audio checks such as 'Can you hear me?' and repeat requests never consume your question.",
      "Speak with live editable captions or type your response in English, Hindi, or Hinglish.",
    ],
    supportedCapabilities: [
      "NVIDIA Nemotron contextual follow-ups grounded in verified resume details and prior answers",
      "Faster-Whisper transcription and Edge TTS voice output with Test Microphone check",
      "Laptop Mode, Phone Camera Mode (QR WebRTC), and Mobile Interview Mode",
    ],
    ctaLabel: "Enter Interview Studio",
  },
  {
    id: "review",
    number: "03",
    category: "REVIEW",
    title: "Feedback with evidence.",
    content: "Six-category advisory assessment, transcript evidence and human staff review.",
    bgClass: "bg-[#172B4D]",
    dotPattern: "orbit",
    whatToExpect: [
      "Every question and accepted response is saved with timestamps in PostgreSQL.",
      "AI produces an advisory 6-category rubric backed by verbatim transcript quotes.",
      "Human staff review your transcript, adjust scores if needed, and publish your final outcome.",
    ],
    supportedCapabilities: [
      "Six-dimension 0–10 advisory rubric with explicit confidence and uncertainty notes",
      "Strict separation between advisory AI scores and final staff-published scores",
      "Single-publication audit trail and portal notification on staff sign-off",
    ],
    ctaLabel: "Start Your Interview",
  },
];

function CardArtwork({ id }: { id: CollectionCardSpec["id"] }) {
  if (id === "preparation") {
    return (
      <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-xs">
        <div className="flex items-center justify-between text-[11px] font-medium text-white/90">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Resume Profile</span>
          </span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
            Analysed
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {["B.Tech CS", "Python", "FastAPI", "PostgreSQL"].map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] text-white/95"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    );
  }
  if (id === "conversation") {
    return (
      <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
            <Mic className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold text-white">Adaptive Follow-Up</p>
            <p className="text-[11px] text-white/80">EN · HI · Hinglish</p>
          </div>
        </div>
        <div className="flex items-center gap-1 h-5" aria-hidden="true">
          {[36, 70, 95, 55, 82, 44].map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} className="w-1 rounded-full bg-white/80" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-xs space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-medium text-white/90">
        <span className="inline-flex items-center gap-1.5">
          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>6-Category Rubric</span>
        </span>
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
          Human Reviewed
        </span>
      </div>
      <div className="space-y-1.5">
        {["86%", "90%", "82%"].map((w, idx) => (
          <div key={idx} className="h-1.5 w-full rounded-full bg-white/20">
            <div style={{ width: w }} className="h-full rounded-full bg-white/85" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ModalLeftVisual({ card }: { card: CollectionCardSpec }) {
  return (
    <div
      className={`relative overflow-hidden h-full min-h-[260px] ${card.bgClass} p-7 sm:p-9 flex flex-col justify-between text-white`}
    >
      <AnimatedWhiteDots pattern={card.dotPattern} isHovered />
      <div className="relative z-10">
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">
          {card.number} — {card.category}
        </span>
        <h3 className="mt-3 text-2xl sm:text-3xl font-medium leading-tight">{card.title}</h3>
      </div>
      <div className="relative z-10 mt-6">
        <CardArtwork id={card.id} />
      </div>
    </div>
  );
}

export function EditorialCollectionCards({
  onStartInterview,
}: {
  onStartInterview: () => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<CollectionCardSpec | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const sectionRef = useRef<HTMLElement>(null);

  useMotionScope(sectionRef, () => {
    const mm = gsap.matchMedia();
    mm.add(
      {
        isDesktop: "(min-width: 768px)",
        isMobile: "(max-width: 767px)",
      },
      (context) => {
        const isMobile = Boolean(context.conditions?.isMobile);
        const cfg = isMobile ? EXAVYA_MOTION.mobile : EXAVYA_MOTION.desktop;

        gsap.from("[data-motion='collection-card']", {
          y: cfg.y,
          opacity: 0,
          duration: cfg.duration,
          stagger: cfg.stagger,
          ease: EXAVYA_MOTION.ease,
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: "[data-motion='collection-grid']",
            start: "top 86%",
            once: true,
          },
        });
      },
    );
    return () => mm.revert();
  });

  const openModal = (card: CollectionCardSpec, trigger: HTMLButtonElement | null) => {
    lastTriggerRef.current = trigger;
    setSelectedCard(card);
  };

  const closeModal = () => {
    setSelectedCard(null);
    window.setTimeout(() => {
      lastTriggerRef.current?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!selectedCard) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedCard]);

  return (
    <section
      ref={sectionRef}
      id="experience-cards"
      className="bg-white py-20 sm:py-24 border-b border-[#E2E8F0]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
            The Interview Collection
          </p>
          <h2 className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#172B4D]">
            Three deliberate stages, built around clarity.
          </h2>
        </div>

        <div data-motion="collection-grid" className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {COLLECTION_CARDS.map((card) => {
            const isHovered = hoveredId === card.id;
            return (
              <button
                key={card.id}
                data-motion="collection-card"
                type="button"
                onMouseEnter={() => setHoveredId(card.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(card.id)}
                onBlur={() => setHoveredId(null)}
                onClick={(e) => openModal(card, e.currentTarget)}
                className={`group relative overflow-hidden rounded-[20px] ${card.bgClass} p-8 sm:p-9 min-h-[470px] flex flex-col justify-between text-left text-white shadow-[0_14px_34px_rgba(23,43,77,0.14)] transition-all duration-300 motion-reduce:transition-none hover:-translate-y-1 hover:shadow-[0_22px_48px_rgba(23,43,77,0.20)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1877F2] cursor-pointer`}
              >
                <AnimatedWhiteDots pattern={card.dotPattern} isHovered={isHovered} />

                <div className="relative z-10">
                  <span className="inline-block text-[11px] font-semibold uppercase tracking-[0.22em] text-white/80">
                    {card.number} — {card.category}
                  </span>
                </div>

                <div className="relative z-10 mt-auto pt-24 pr-14">
                  <h3 className="text-[26px] sm:text-[28px] font-medium tracking-tight leading-[1.18]">
                    {card.title}
                  </h3>
                  <p className="mt-3 text-[15px] text-white/85 leading-relaxed">{card.content}</p>
                </div>

                <span
                  aria-hidden="true"
                  className="absolute bottom-7 right-7 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#172B4D] shadow-md transition-transform duration-300 motion-reduce:transition-none group-hover:scale-105"
                >
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editorial Quick-View Modal (Mobile full-screen sheet, Desktop large rounded dialog) */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/50 backdrop-blur-xs sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-modal-title"
            aria-describedby="collection-modal-desc"
            className="relative w-full h-full sm:h-auto sm:max-w-4xl sm:max-h-[90vh] overflow-y-auto rounded-none sm:rounded-[22px] border border-[#E2E8F0] bg-white shadow-2xl grid grid-cols-1 md:grid-cols-12"
          >
            <button
              ref={closeButtonRef}
              type="button"
              aria-label="Close modal"
              onClick={closeModal}
              className="absolute right-4 top-4 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#172B4D] shadow-sm hover:bg-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1877F2] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="md:col-span-5">
              <ModalLeftVisual card={selectedCard} />
            </div>

            <div className="md:col-span-7 p-6 sm:p-9 space-y-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1877F2]">
                  {selectedCard.number} — {selectedCard.category}
                </p>
                <h3
                  id="collection-modal-title"
                  className="mt-2 text-2xl sm:text-3xl font-semibold text-[#172B4D]"
                >
                  {selectedCard.title}
                </h3>
                <p
                  id="collection-modal-desc"
                  className="mt-2.5 text-sm sm:text-base text-[#5F6368] leading-relaxed"
                >
                  {selectedCard.content}
                </p>
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#172B4D]">
                  What to expect
                </h4>
                <ul className="space-y-2 text-sm text-[#5F6368]">
                  {selectedCard.whatToExpect.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="h-4 w-4 text-[#14B8A6] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#172B4D]">
                  Supported functionality
                </h4>
                <ul className="space-y-1.5 text-xs text-[#5F6368] rounded-xl bg-[#F5F8FF] border border-[#DCE6F7] p-4">
                  {selectedCard.supportedCapabilities.map((cap) => (
                    <li key={cap}>• {cap}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <Button type="button" variant="primary" size="md" onClick={onStartInterview}>
                  <span>{selectedCard.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button type="button" variant="secondary" size="md" onClick={closeModal}>
                  <span>Close</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

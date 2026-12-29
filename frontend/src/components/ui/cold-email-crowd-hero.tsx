"use client";

import {
  ArrowRight,
  Clock,
  FileText,
  Mic,
  QrCode,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExavyaLogo } from "../brand/ExavyaLogo";
import { HeroDotMatrix } from "../../features/landing/HeroDotMatrix";

// Visual order left-to-right: outer -> middle -> inner (closest to EXAVYA logo)
const LEFT_NODES = [
  { label: "Proctor Guard", short: "Guard", Icon: ShieldCheck, step: 3 },
  { label: "Server Timer", short: "Timer", Icon: Clock, step: 2 },
  { label: "QR Readiness", short: "QR Scan", Icon: QrCode, step: 1 },
] as const;

// Visual order left-to-right: inner (closest to EXAVYA logo) -> middle -> outer
const RIGHT_NODES = [
  { label: "Resume Parse", short: "Resume", Icon: FileText, step: 1 },
  { label: "Voice AI", short: "Voice AI", Icon: Mic, step: 2 },
  { label: "Human Publish", short: "Publish", Icon: UserCheck, step: 3 },
] as const;

const STEP_CAPTIONS = [
  "Exavya Engine · Ready",
  "01 · QR Camera Readiness & Resume Extraction",
  "02 · Server-Timed Exam & Multilingual Voice AI",
  "03 · Proctor Guard & Human-Reviewed Publishing",
] as const;

export interface ColdEmailCrowdHeroProps {
  className?: string;
}

export function ColdEmailCrowdHero({ className = "" }: ColdEmailCrowdHeroProps) {
  // 0 = center logo active, 1 = inner nodes, 2 = middle nodes, 3 = outer nodes
  const [step, setStep] = useState(1);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStep(3);
      return;
    }
    const timer = window.setInterval(() => {
      setStep((prev) => (prev + 1) % 4);
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  const linePct = step === 0 ? 0 : step === 1 ? 34 : step === 2 ? 68 : 100;

  return (
    <section
      id="top"
      className={`relative overflow-hidden pt-28 sm:pt-36 pb-20 border-b border-[#DADCE0] ${className}`}
      style={{
        background:
          "radial-gradient(65% 55% at 50% 0%, #E8F0FE 0%, rgba(232, 240, 254, 0.45) 48%, #FFFFFF 100%)",
      }}
    >
      <HeroDotMatrix />

      {/* Hero Header Copy */}
      <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#E8F0FE] px-3.5 py-1 text-xs font-medium text-[#1877F2]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#1877F2] animate-pulse" aria-hidden="true" />
          <span>Server-Authoritative Online Assessments</span>
        </div>

        <h1 className="heading-sharp mt-5 text-4xl sm:text-5xl lg:text-[54px] leading-[1.08] font-medium text-[#172B4D]">
          Assessments <span className="text-[#1877F2]">verified</span> before results go live.
        </h1>

        <p className="mt-5 text-base sm:text-[17px] text-[#5F6368] max-w-2xl mx-auto leading-relaxed">
          Built for universities and technical hiring—combining server-enforced exams, AI voice
          interviews, QR phone readiness, and human-reviewed integrity.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/candidate/dashboard"
            className="inline-flex items-center gap-2 px-7 py-2.5 rounded-full bg-gradient-to-b from-[#1877F2] to-[#166FE5] text-white text-sm font-medium shadow-sm hover:shadow-lg transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            <span>Open Candidate Portal</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            to="/ai-interview"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE6F7] bg-white px-5 py-2.5 text-sm font-medium text-[#172B4D] hover:border-[#1877F2]/40 hover:bg-[#F5F8FF] transition-colors duration-300"
          >
            <span>Explore AI Interview</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#1877F2]" aria-hidden="true" />
          </Link>
          <Link
            to="/staff/login"
            className="inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-[#5F6368] hover:text-[#1877F2] transition-colors duration-300"
          >
            <span>Staff Portal</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Compact Outward-Flowing Rail: EXAVYA Logo -> Scanner/Resume -> Timer/Voice -> Guard/Publish */}
      <div className="relative z-10 mx-auto max-w-[680px] px-3 sm:px-6 mt-12 sm:mt-16">
        <div className="relative flex items-center justify-between gap-1 sm:gap-2">
          {/* Left outward line (grows right-to-left from center logo) */}
          <div
            className="pointer-events-none absolute left-4 right-1/2 top-[18px] sm:top-[22px] h-[2px] bg-[#E2E8F0] overflow-hidden rounded-full"
            aria-hidden="true"
          >
            <div
              className="ml-auto h-full bg-gradient-to-l from-[#1877F2] to-[#3B82F6] transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${linePct}%` }}
            />
          </div>

          {/* Right outward line (grows left-to-right from center logo) */}
          <div
            className="pointer-events-none absolute left-1/2 right-4 top-[18px] sm:top-[22px] h-[2px] bg-[#E2E8F0] overflow-hidden rounded-full"
            aria-hidden="true"
          >
            <div
              className="h-full bg-gradient-to-r from-[#1877F2] to-[#14B8A6] transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${linePct}%` }}
            />
          </div>

          {/* Left 3 Nodes (Assessments) */}
          <div className="relative z-10 flex items-center gap-1.5 sm:gap-8">
            {LEFT_NODES.map(({ label, short, Icon, step: nodeStep }) => {
              const reached = step >= nodeStep;
              const current = step === nodeStep;
              return (
                <div key={label} title={label} className="flex flex-col items-center gap-1.5 sm:gap-2">
                  <div
                    className={`grid h-9 w-9 sm:h-11 sm:w-11 place-items-center rounded-full border bg-white transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      current
                        ? "border-[#1877F2] text-[#1877F2] scale-110 shadow-[0_8px_20px_rgba(24,119,242,0.22)]"
                        : reached
                          ? "border-[#93C5FD] text-[#1877F2]"
                          : "border-[#E2E8F0] text-[#94A3B8]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  </div>
                  <span
                    className={`text-[9px] sm:text-[11px] font-medium whitespace-nowrap transition-colors duration-500 ${
                      reached ? "text-[#172B4D]" : "text-[#94A3B8]"
                    }`}
                  >
                    {short}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Center EXAVYA Tile (matching PlatformFlowDiagram) */}
          <div className="relative z-10 flex flex-col items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className={`relative flex h-12 w-12 sm:h-16 sm:w-16 -mt-2 sm:-mt-3 items-center justify-center rounded-2xl bg-white border border-[#BFDBFE] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                step === 0
                  ? "scale-105 shadow-[0_14px_36px_rgba(37,99,235,0.28)]"
                  : "shadow-[0_12px_32px_rgba(37,99,235,0.22)]"
              }`}
            >
              <ExavyaLogo variant="mark" size="md" />
            </div>
            <span className="text-[10px] sm:text-xs font-semibold tracking-tight text-[#172B4D]">Exavya</span>
          </div>

          {/* Right 3 Nodes (AI Interview) */}
          <div className="relative z-10 flex items-center gap-1.5 sm:gap-8">
            {RIGHT_NODES.map(({ label, short, Icon, step: nodeStep }) => {
              const reached = step >= nodeStep;
              const current = step === nodeStep;
              return (
                <div key={label} title={label} className="flex flex-col items-center gap-1.5 sm:gap-2">
                  <div
                    className={`grid h-9 w-9 sm:h-11 sm:w-11 place-items-center rounded-full border bg-white transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      current
                        ? "border-[#14B8A6] text-[#0F766E] scale-110 shadow-[0_8px_20px_rgba(20,184,166,0.22)]"
                        : reached
                          ? "border-[#99F6E4] text-[#0F766E]"
                          : "border-[#E2E8F0] text-[#94A3B8]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                  </div>
                  <span
                    className={`text-[9px] sm:text-[11px] font-medium whitespace-nowrap transition-colors duration-500 ${
                      reached ? "text-[#172B4D]" : "text-[#94A3B8]"
                    }`}
                  >
                    {short}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <p
          aria-live="polite"
          className="mt-7 text-center text-xs font-medium text-[#5F6368] transition-opacity duration-500"
        >
          {STEP_CAPTIONS[step]}
        </p>
      </div>
    </section>
  );
}

export default ColdEmailCrowdHero;

/**
 * Signature EXAVYA Step Hero Cards.
 * Matches the platform's deep navy-to-electric-blue liquid canvas with soft
 * AnimatedWhiteDots, crisp white typography, and ONE minimal icon per card.
 */
import { FileText, KeyRound, Mic, QrCode, ShieldCheck, Video } from "lucide-react";
import type { ReactNode } from "react";
import { AnimatedWhiteDots, type DotPattern } from "../../features/public/AnimatedWhiteDots";
import { LiveOrb } from "../ui/live-orb";

function LiquidStepCard({
  pattern,
  icon,
  eyebrow,
  title,
  status,
  accentReady = false,
}: {
  pattern: DotPattern;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  status?: string;
  accentReady?: boolean;
}) {
  return (
    <div className="bg-black-blue-liquid relative mx-auto flex min-h-[156px] w-full flex-col justify-between overflow-hidden rounded-2xl p-5 sm:p-6 text-white shadow-[0_8px_24px_rgba(9,16,34,0.18)]">
      <AnimatedWhiteDots pattern={pattern} />

      <div className="relative z-10 flex items-center justify-between gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-sm">
          {icon}
        </span>
        {status && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
              accentReady
                ? "border-[#14B8A6]/50 bg-[#14B8A6]/20 text-[#99F6E4]"
                : "border-white/20 bg-white/10 text-white/90"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${accentReady ? "bg-[#14B8A6]" : "bg-white/75"}`}
            />
            {status}
          </span>
        )}
      </div>

      <div className="relative z-10 mt-6 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/65">
          {eyebrow}
        </p>
        <p className="text-lg sm:text-xl font-semibold tracking-tight text-white leading-snug">
          {title}
        </p>
      </div>
    </div>
  );
}

/* ============================================================
 * Assessment — "Before You Begin" (4 Signature Blue Cards)
 * ============================================================ */

export function FairRulesPreview() {
  return (
    <LiquidStepCard
      pattern="arc"
      icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      eyebrow="Step 01 · Fair Monitoring"
      title="Event-only focus tracking, always reviewed by humans."
      status="Privacy First"
      accentReady
    />
  );
}

export function DevicePairingPreview({
  cameraReady,
  micReady,
  phonePaired,
}: {
  cameraReady: boolean;
  micReady: boolean;
  phonePaired: boolean;
}) {
  const ready = cameraReady && micReady;
  const status = phonePaired
    ? "Phone Paired"
    : ready
      ? "Devices Ready"
      : cameraReady
        ? "Mic Pending"
        : micReady
          ? "Camera Pending"
          : "Pending Check";
  return (
    <LiquidStepCard
      pattern="drift"
      icon={
        phonePaired ? (
          <QrCode className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Video className="h-5 w-5" aria-hidden="true" />
        )
      }
      eyebrow="Step 02 · Hardware Check"
      title="Use your laptop camera & mic, or pair your phone via QR."
      status={status}
      accentReady={ready || phonePaired}
    />
  );
}

export function FramingCheckPreview() {
  return (
    <LiquidStepCard
      pattern="orbit"
      icon={<Video className="h-5 w-5" aria-hidden="true" />}
      eyebrow="Step 03 · Framing"
      title="Eye-level camera, even front lighting, single fullscreen tab."
      status="Quick Check"
    />
  );
}

export function ReadyLaunchPreview({
  devicesReady,
  consentChecked,
}: {
  devicesReady: boolean;
  consentChecked: boolean;
}) {
  const ready = devicesReady && consentChecked;
  return (
    <LiquidStepCard
      pattern="arc"
      icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
      eyebrow="Final Step · Launch"
      title="Accept consent and enter secure fullscreen to begin."
      status={ready ? "Ready to Start" : "Consent Required"}
      accentReady={ready}
    />
  );
}

/* ============================================================
 * AI Interview Studio (5 Signature Blue Cards)
 * ============================================================ */

export function LanguageRolePreview({
  languageLabel,
  discipline,
  roleTitle,
}: {
  languageLabel: string;
  discipline: string;
  roleTitle: string;
}) {
  const target = roleTitle.trim() ? `${roleTitle.trim()} · ${discipline}` : discipline;
  return (
    <LiquidStepCard
      pattern="arc"
      icon={<Mic className="h-5 w-5" aria-hidden="true" />}
      eyebrow={`Step 01 · ${languageLabel}`}
      title={target}
      status="Session Setup"
    />
  );
}

export function VoiceKeyPreview({ hasKey }: { hasKey: boolean }) {
  return (
    <LiquidStepCard
      pattern="drift"
      icon={<KeyRound className="h-5 w-5" aria-hidden="true" />}
      eyebrow="Step 02 · Live Voice Access"
      title="5-minute ephemeral session key — kept in memory only."
      status={hasKey ? "Key Ready" : "Required"}
      accentReady={hasKey}
    />
  );
}

export function ResumeChipsPreview({
  filename,
  skills,
}: {
  filename: string | null;
  skills: string[];
}) {
  const hasResume = Boolean(filename) || skills.length > 0;
  const title =
    skills.length > 0
      ? skills.slice(0, 4).join(" · ")
      : filename
        ? filename
        : "Add resume or skills for tailored interview questions.";
  return (
    <LiquidStepCard
      pattern="orbit"
      icon={<FileText className="h-5 w-5" aria-hidden="true" />}
      eyebrow="Step 03 · Resume Context"
      title={title}
      status={hasResume ? "Added" : "Optional"}
      accentReady={skills.length > 0}
    />
  );
}

export function AudioCheckPreview({
  rmsLevel,
  isTestingMic,
  camActive,
  phoneMode,
  phoneConnected,
}: {
  rmsLevel: number;
  isTestingMic: boolean;
  camActive: boolean;
  phoneMode: boolean;
  phoneConnected: boolean;
}) {
  const level = Math.min(100, Math.max(0, rmsLevel));
  const status = isTestingMic
    ? `Mic Live · ${level}%`
    : phoneConnected
      ? "Phone Connected"
      : camActive
        ? "Camera Verified"
        : phoneMode
          ? "QR Selected"
          : "Standby";
  return (
    <LiquidStepCard
      pattern="drift"
      icon={
        phoneMode ? (
          <QrCode className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Mic className="h-5 w-5" aria-hidden="true" />
        )
      }
      eyebrow="Step 04 · Audio & Camera"
      title="Check your microphone level and framing before going live."
      status={status}
      accentReady={isTestingMic || camActive || phoneConnected}
    />
  );
}

export function MeetOrbPreview({
  ready,
  languageLabel,
}: {
  ready: boolean;
  languageLabel: string;
}) {
  return (
    <div className="bg-black-blue-liquid relative mx-auto flex min-h-[156px] w-full items-center justify-between gap-4 overflow-hidden rounded-2xl p-5 sm:p-6 text-white shadow-[0_8px_24px_rgba(9,16,34,0.18)]">
      <AnimatedWhiteDots pattern="orbit" />

      <div className="relative z-10 space-y-2 min-w-0">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
            ready
              ? "border-[#14B8A6]/50 bg-[#14B8A6]/20 text-[#99F6E4]"
              : "border-white/20 bg-white/10 text-white/90"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${ready ? "bg-[#14B8A6]" : "bg-white/75"}`}
          />
          {ready ? "Ready to Begin" : "Consent Needed"}
        </span>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/65">
          Final Step · {languageLabel}
        </p>
        <p className="text-lg sm:text-xl font-semibold tracking-tight text-white leading-snug">
          Enter EXAVYA AI Interview Studio.
        </p>
      </div>

      <div className="relative z-10 shrink-0">
        <LiveOrb state={ready ? "listening" : "ready"} size={72} />
      </div>
    </div>
  );
}

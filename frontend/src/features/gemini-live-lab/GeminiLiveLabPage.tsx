import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  ShieldAlert,
  Volume2,
} from "lucide-react";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { LiveOrb } from "../../components/ui/live-orb";
import { useMe } from "../../lib/auth/useAuth";
import { type GeminiLiveLanguage, getGeminiLiveStatus } from "./geminiLiveService";
import { useGeminiLiveSession } from "./useGeminiLiveSession";

function formatDuration(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getStartButtonLabel(state: string): string {
  switch (state) {
    case "REQUESTING_MICROPHONE":
      return "Microphone permission required...";
    case "CREATING_SESSION":
      return "Preparing session...";
    case "CONNECTING":
      return "Waiting for Gemini...";
    case "ERROR":
      return "Retry Gemini Live";
    default:
      return "Connect Gemini Live";
  }
}

export function GeminiLiveLabPage() {
  const { data: me, isLoading } = useMe();

  const isAdmin =
    Boolean(me?.roles?.includes("SUPER_ADMIN")) || Boolean(me?.permissions?.includes("role:assign"));

  const statusQuery = useQuery({
    queryKey: ["gemini-live-status"],
    queryFn: getGeminiLiveStatus,
    enabled: isAdmin,
    retry: false,
  });

  const lab = useGeminiLiveSession({
    initialMaxSessionSeconds: statusQuery.data?.max_session_seconds ?? 600,
    initialModelName: statusQuery.data?.model ?? "gemini-live-1",
  });

  const isConnecting =
    lab.state === "REQUESTING_MICROPHONE" ||
    lab.state === "CREATING_SESSION" ||
    lab.state === "CONNECTING";

  const isConnected =
    lab.state === "LISTENING" ||
    lab.state === "THINKING" ||
    lab.state === "SPEAKING" ||
    lab.state === "RECONNECTING";

  const isActive = isConnecting || isConnected;
  const maxMinutes = Math.round(lab.maxSessionSeconds / 60);
  const statusData = statusQuery.data;

  if (!isLoading && !isAdmin) {
    return (
      <OperationsLayout title="Gemini Live Lab">
        <Card className="max-w-lg mx-auto mt-8">
          <CardBody className="space-y-2 text-sm text-[#991B1B]">
            <p className="font-semibold flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Platform Administrator Access Required</span>
            </p>
            <p className="text-xs text-[#5B6779]">
              This isolated Gemini Live WebRTC prototype is restricted to authorized platform
              administrators.
            </p>
          </CardBody>
        </Card>
      </OperationsLayout>
    );
  }

  return (
    <OperationsLayout title="Gemini Live Lab (Isolated Prototype)">
      <div className="mx-auto max-w-5xl space-y-5 min-w-0">
        {/* Safe Runtime Configuration Status Banner */}
        {statusData && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
              statusData.available && !statusData.api_key_source_conflict
                ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                : statusData.available
                  ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
                  : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              {statusData.available && !statusData.api_key_source_conflict ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-semibold">{statusData.message}</p>
                <p className="mt-0.5 opacity-90">
                  Key: <strong>{statusData.api_key_configured ? "Configured" : "Missing"}</strong> ·
                  Model: <code>{statusData.model}</code> · Duration:{" "}
                  <strong>{formatDuration(statusData.max_session_seconds)}</strong> · SDK:{" "}
                  <code>google-genai {statusData.sdk_version}</code>
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => void statusQuery.refetch()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh Status</span>
            </Button>
          </div>
        )}

        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Prototype Cost &amp; Privacy Notice:</strong> Live sessions connect directly to
            Google Gemini Live (<code>{lab.modelName}</code>) via ephemeral tokens and may incur
            API usage charges. A {maxMinutes}-minute ({lab.maxSessionSeconds}s) UI countdown timer
            is active alongside server-side token expiry. No audio, webcam, or transcripts are
            persisted.
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          <Card className="lg:col-span-5 min-w-0 bg-[#F5F8FF] border-[#E2E7EF]">
            <CardBody className="p-5 sm:p-6 flex flex-col items-center text-center gap-5">
              <div className="w-full flex items-center justify-between text-xs text-[#5B6779]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#172B4D]">
                  <Radio
                    className={`h-3.5 w-3.5 ${
                      isConnected
                        ? "text-[#14B8A6] animate-pulse"
                        : isConnecting
                          ? "text-[#1877F2] animate-pulse"
                          : "text-[#94A3B8]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{lab.state}</span>
                </span>
                <span className="tabular-nums font-medium" aria-label="Session timer">
                  {formatDuration(lab.remainingSeconds)} / {formatDuration(lab.maxSessionSeconds)}
                </span>
              </div>

              <div className="h-44 w-44 flex items-center justify-center">
                <LiveOrb
                  variant="custom"
                  color={lab.state === "SPEAKING" ? "#14B8A6" : "#1877F2"}
                  eyeColor="#FFFFFF"
                />
              </div>

              <div className="w-full space-y-2 text-left">
                <label
                  htmlFor="gemini-live-language"
                  className="block text-xs font-semibold text-[#172B4D]"
                >
                  Conversation Language
                </label>
                <select
                  id="gemini-live-language"
                  disabled={isActive}
                  value={lab.language}
                  onChange={(e) => lab.setLanguage(e.target.value as GeminiLiveLanguage)}
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#172B4D]"
                >
                  <option value="en-IN">English (India)</option>
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="hinglish">Hinglish (Natural Mix)</option>
                </select>
              </div>

              {lab.state === "EXPIRED" && (
                <div
                  role="status"
                  className="w-full rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]"
                >
                  Session expired after {formatDuration(lab.maxSessionSeconds)}. Start a new session
                  to continue testing.
                </div>
              )}

              {lab.audioPlaybackBlocked && (
                <div
                  role="alert"
                  className="w-full rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#172B4D] flex items-center justify-between gap-2"
                >
                  <span>Browser blocked audio playback.</span>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void lab.resumeAudioPlayback()}
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Enable Audio</span>
                  </Button>
                </div>
              )}

              {lab.error && (
                <div
                  role="alert"
                  className="w-full rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] text-left break-words"
                >
                  {lab.error}
                </div>
              )}

              <div className="w-full flex flex-wrap items-center justify-center gap-2.5">
                {!isConnected ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    disabled={isConnecting || (statusData !== undefined && !statusData.available)}
                    onClick={() => void lab.startSession()}
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>{getStartButtonLabel(lab.state)}</span>
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant={lab.muted ? "primary" : "secondary"}
                      size="sm"
                      onClick={lab.toggleMute}
                    >
                      {lab.muted ? (
                        <>
                          <MicOff className="h-4 w-4" aria-hidden="true" />
                          <span>Unmute Mic</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
                          <span>Mute Mic</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void lab.endSession()}
                    >
                      <PhoneOff className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                      <span>End Session</span>
                    </Button>
                  </>
                )}
              </div>
            </CardBody>
          </Card>

          <Card className="lg:col-span-7 min-w-0">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#172B4D]">
                  Real-Time Live Transcript (Transient In-Memory)
                </h2>
                <span className="text-[11px] text-[#5B6779]">
                  Mic: {lab.muted ? "Muted" : isConnected ? "Live" : isConnecting ? "Starting" : "Idle"}
                </span>
              </div>
            </CardHeader>
            <CardBody className="min-h-[300px] max-h-[420px] overflow-y-auto space-y-3 text-xs">
              {lab.transcripts.length === 0 ? (
                <p className="text-[#5B6779]">
                  Connect to Gemini Live and speak naturally. Interrupt anytime while the AI is
                  speaking to test barge-in.
                </p>
              ) : (
                lab.transcripts.map((entry) => (
                  <div
                    key={`${entry.role}-${entry.id}`}
                    className={`rounded-xl border p-3 ${
                      entry.role === "model"
                        ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#172B4D]"
                        : "border-[#E2E7EF] bg-white text-[#172235]"
                    }`}
                  >
                    <p className="font-semibold text-[11px] uppercase tracking-wide mb-1 text-[#1877F2]">
                      {entry.role === "model" ? "EXAVYA Gemini Live" : "Candidate (You)"}
                    </p>
                    <p className="leading-relaxed break-words">{entry.text}</p>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </OperationsLayout>
  );
}

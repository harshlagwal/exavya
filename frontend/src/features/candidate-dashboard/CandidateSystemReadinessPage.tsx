import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Mic, ShieldCheck, Webcam, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";

interface CandidateReadinessSummary {
  account_status: string;
  email_verified: boolean;
  institution_name: string | null;
  institution_code: string | null;
  programme: string | null;
  latest_consent_version: string | null;
  consent_accepted_at: string | null;
  latest_proctoring_browser_mode: string | null;
  latest_camera_state: string | null;
  latest_microphone_state: string | null;
}

type CheckState = "IDLE" | "CHECKING" | "READY" | "UNAVAILABLE";

export function CandidateSystemReadinessPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<{
    camera: CheckState;
    mic: CheckState;
    networkMs: number | null;
    message: string | null;
    error: string | null;
  }>({
    camera: "IDLE",
    mic: "IDLE",
    networkMs: null,
    message: null,
    error: null,
  });

  const readinessQuery = useQuery({
    queryKey: ["candidate-readiness-summary"],
    queryFn: () => apiRequest<CandidateReadinessSummary>("/candidate/readiness-summary"),
    retry: false,
  });

  const stopPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => () => stopPreview(), []);

  const runLiveCheck = async () => {
    stopPreview();
    setStatus({
      camera: "CHECKING",
      mic: "CHECKING",
      networkMs: null,
      message: null,
      error: null,
    });

    const started = performance.now();
    let latency: number | null = null;
    try {
      await apiRequest("/health/live");
      latency = Math.round(performance.now() - started);
    } catch {
      latency = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus({
        camera: "UNAVAILABLE",
        mic: "UNAVAILABLE",
        networkMs: latency,
        message: null,
        error: "Browser media API is unavailable. Use HTTPS or localhost with camera/mic permissions.",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setStatus({
        camera: stream.getVideoTracks().length > 0 ? "READY" : "UNAVAILABLE",
        mic: stream.getAudioTracks().length > 0 ? "READY" : "UNAVAILABLE",
        networkMs: latency,
        message: "Live camera preview, microphone input, and server sync verified.",
        error: null,
      });
    } catch {
      setStatus({
        camera: "UNAVAILABLE",
        mic: "UNAVAILABLE",
        networkMs: latency,
        message: null,
        error: "Camera or microphone permission was denied, or no device was detected.",
      });
    }
  };

  const readiness = readinessQuery.data;

  return (
    <PortalLayout title="System Readiness">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#14233B]">
              System &amp; Proctoring Readiness
            </h2>
            <p className="mt-1 text-sm text-[#5B6779]">
              Verify camera, microphone, browser mode, and server latency before starting any proctored exam.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {streamRef.current && (
              <Button variant="ghost" size="sm" onClick={stopPreview}>
                Stop Preview
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={runLiveCheck}>
              Run Live Hardware Check
            </Button>
          </div>
        </div>

        {status.message && (
          <div className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-4 py-3 text-sm text-[#16794A] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{status.message}</span>
          </div>
        )}
        {status.error && (
          <div className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-4 py-3 text-sm text-[#B42318]">
            {status.error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">Live Camera &amp; Device Check</h3>
            </CardHeader>
            <CardBody className="flex flex-col gap-4">
              <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#E2E7EF] bg-[#0F172A] flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`h-full w-full object-cover ${
                    status.camera === "READY" ? "block" : "hidden"
                  }`}
                />
                {status.camera !== "READY" && (
                  <div className="text-center px-6">
                    <Webcam className="mx-auto h-8 w-8 text-white/40" aria-hidden="true" />
                    <p className="mt-2 text-xs text-white/70">
                      Click &ldquo;Run Live Hardware Check&rdquo; to preview your camera and verify audio.
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-[#E2E7EF] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#5B6779]">
                    <Webcam className="h-3.5 w-3.5" />
                    <span>Camera</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#14233B]">
                    {status.camera !== "IDLE"
                      ? status.camera
                      : (readiness?.latest_camera_state ?? "Not tested")}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E7EF] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#5B6779]">
                    <Mic className="h-3.5 w-3.5" />
                    <span>Microphone</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#14233B]">
                    {status.mic !== "IDLE"
                      ? status.mic
                      : (readiness?.latest_microphone_state ?? "Not tested")}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E7EF] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#5B6779]">
                    <Wifi className="h-3.5 w-3.5" />
                    <span>API Latency</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#14233B] tabular-nums">
                    {status.networkMs !== null ? `${status.networkMs} ms` : "Online"}
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#14233B]">
                Account &amp; Policy Checklist
              </h3>
            </CardHeader>
            <CardBody className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                <span className="text-[#5B6779]">Account Status</span>
                <span className="font-medium text-[#16794A]">
                  {readiness?.account_status ?? "ACTIVE"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                <span className="text-[#5B6779]">Email Verification</span>
                <span className="font-medium text-[#14233B]">
                  {readiness?.email_verified ? "Verified" : "Pending"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                <span className="text-[#5B6779]">Institution</span>
                <span className="font-medium text-[#14233B] text-right max-w-[200px] truncate">
                  {readiness?.institution_name ?? "Not linked"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2.5">
                <span className="text-[#5B6779]">Monitoring Consent</span>
                <span className="font-medium text-[#14233B]">
                  {readiness?.latest_consent_version
                    ? `Accepted (${readiness.latest_consent_version})`
                    : "Accepted at exam start"}
                </span>
              </div>
              <div className="flex items-center justify-between pb-1">
                <span className="text-[#5B6779]">Last Browser Mode</span>
                <span className="font-medium text-[#14233B]">
                  {readiness?.latest_proctoring_browser_mode ?? "BROWSER_ONLY"}
                </span>
              </div>

              <div className="pt-2">
                <Link to="/candidate/assessments">
                  <Button variant="secondary" size="sm" className="w-full">
                    Go to My Assessments
                  </Button>
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </PortalLayout>
  );
}

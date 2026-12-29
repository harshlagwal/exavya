import { Camera, CheckCircle2, Mic, QrCode, ShieldAlert, Smartphone, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import {
  DevicePairingPreview,
  FairRulesPreview,
  FramingCheckPreview,
  ReadyLaunchPreview,
} from "../../components/onboarding/GuidedIllustrations";
import {
  GuidedSetupWizard,
  type GuidedWizardStep,
} from "../../components/onboarding/GuidedSetupWizard";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";

type DeviceState = "UNCHECKED" | "READY" | "DENIED" | "UNAVAILABLE";

export function ReadinessPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();

  const [consentChecked, setConsentChecked] = useState(false);
  const [cameraState, setCameraState] = useState<DeviceState>("UNCHECKED");
  const [micState, setMicState] = useState<DeviceState>("UNCHECKED");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // QR Phone Companion state
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [companionBaseUrl, setCompanionBaseUrl] = useState(() =>
    typeof window !== "undefined" ? window.location.origin : "",
  );
  const [companionConnected, setCompanionConnected] = useState(false);
  const [companionSnapshot, setCompanionSnapshot] = useState<string | null>(null);
  const [companionStream, setCompanionStream] = useState<MediaStream | null>(null);
  const [generatingQr, setGeneratingQr] = useState(false);
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const companionVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = companionVideoRef.current;
    if (!el) return;
    if (companionStream) {
      el.srcObject = companionStream;
      void el.play().catch(() => undefined);
    } else {
      el.srcObject = null;
    }
  }, [companionStream]);

  const checkMicOnly = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState("UNAVAILABLE");
      setError("Laptop microphone unavailable. Allow mic on your phone companion instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach((track) => track.stop());
      setMicState("READY");
    } catch {
      setMicState("DENIED");
      setError("Laptop microphone permission denied. Allow mic in browser settings or on phone.");
    }
  };

  const checkDevices = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("UNAVAILABLE");
      setMicState("UNAVAILABLE");
      setError(
        "Laptop camera/microphone unavailable. You can pair your phone via QR Code below or continue in Hardware-Unavailable mode.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setCameraState("READY");
      setMicState("READY");
    } catch {
      setCameraState("UNAVAILABLE");
      setMicState("UNAVAILABLE");
      setError(
        "Laptop camera or microphone is unavailable. Pair your phone via QR Code below, or proceed with Hardware-Unavailable status.",
      );
    }
  };

  const generateCompanionQr = async () => {
    setError(null);
    setGeneratingQr(true);
    try {
      const [resp, net] = await Promise.all([
        apiRequest<{ pairing_code: string }>("/proctoring/companion/create", {
          method: "POST",
        }),
        apiRequest<{ lan_ip: string }>("/proctoring/companion/network-info").catch(() => null),
      ]);
      if (net?.lan_ip && net.lan_ip !== "127.0.0.1") {
        const port = window.location.port ? `:${window.location.port}` : "";
        setCompanionBaseUrl(`https://${net.lan_ip}${port}`);
      }
      setPairingCode(resp.pairing_code);
      try {
        window.sessionStorage.setItem("exavya_companion_code", resp.pairing_code);
      } catch {
        // Ignore storage error
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not generate phone pairing QR code.",
      );
    } finally {
      setGeneratingQr(false);
    }
  };

  useEffect(() => {
    if (!pairingCode) return;
    let ws: WebSocket | null = null;
    let pc: RTCPeerConnection | null = null;

    if (typeof RTCPeerConnection !== "undefined") {
      try {
        const proto = window.location.protocol === "https:" ? "wss" : "ws";
        ws = new WebSocket(
          `${proto}://${window.location.host}/api/v1/proctoring/companion/ws/${pairingCode}?role=laptop`,
        );
        pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc.ontrack = (ev) => {
          const remote = ev.streams[0];
          if (!remote) return;
          setCompanionStream(remote);
          setCompanionConnected(true);
          if (remote.getVideoTracks().length > 0) setCameraState("READY");
          if (remote.getAudioTracks().length > 0) setMicState("READY");
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate && ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ice", candidate: ev.candidate }));
          }
        };
        ws.onmessage = async (ev) => {
          if (!pc || !ws) return;
          try {
            const msg = JSON.parse(String(ev.data)) as {
              type?: string;
              sdp?: RTCSessionDescriptionInit;
              candidate?: RTCIceCandidateInit;
            };
            if (msg.type === "offer" && msg.sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              ws.send(JSON.stringify({ type: "answer", sdp: pc.localDescription }));
            } else if (msg.type === "ice" && msg.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            }
          } catch {
            // Ignore transient signalling errors
          }
        };
      } catch {
        // Fallback to HTTP status polling
      }
    }

    const poll = async () => {
      try {
        const st = await apiRequest<{
          connected: boolean;
          camera_ready: boolean;
          mic_ready: boolean;
          snapshot_data_url: string | null;
        }>(`/proctoring/companion/${pairingCode}/status`);
        if (st.connected) setCompanionConnected(true);
        if (st.snapshot_data_url) {
          setCompanionSnapshot(st.snapshot_data_url);
        }
        if (st.connected && st.camera_ready) setCameraState("READY");
        if (st.connected && st.mic_ready) setMicState("READY");
      } catch {
        // Ignore transient poll errors
      }
    };
    void poll();
    const timer = window.setInterval(poll, 2500);
    return () => {
      window.clearInterval(timer);
      if (pc) pc.close();
      if (ws) ws.close();
    };
  }, [pairingCode]);

  const devicesReady = cameraState === "READY" && micState === "READY";

  const handleStartExam = async () => {
    if (!assignmentId || !consentChecked || !devicesReady) return;
    setError(null);
    setStarting(true);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => undefined);
      }
      await apiRequest("/consent", {
        method: "POST",
        json: {
          notice_version: "v1",
          purpose_code: "EXAM_MONITORING",
          capture_mode: "READINESS_AND_EVENTS_ONLY",
        },
      });

      const idempotencyKey = crypto.randomUUID();
      const attempt = await apiRequest<{ attempt_id: string }>(
        `/assignments/${assignmentId}/attempts`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        },
      );

      await apiRequest(`/attempts/${attempt.attempt_id}/proctoring-session`, {
        method: "POST",
        json: {
          camera_state: cameraState === "READY" ? "READY" : "UNAVAILABLE",
          microphone_state: micState === "READY" ? "READY" : "UNAVAILABLE",
        },
      });

      navigate(`/candidate/exam/${attempt.attempt_id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Could not start assessment. Please retry.");
      }
    } finally {
      setStarting(false);
    }
  };

  const normalizedBase = companionBaseUrl.trim().replace(/\/+$/, "");
  const companionUrl = pairingCode && normalizedBase ? `${normalizedBase}/companion/${pairingCode}` : "";

  const deviceStatusGrid = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-[#E2E7EF] bg-white p-3.5 flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-medium text-[#172B4D]">
          <Camera className="h-4 w-4 text-[#1877F2]" /> Camera
        </span>
        <span
          className={`text-xs font-semibold ${
            cameraState === "READY" ? "text-[#14B8A6]" : "text-[#5B6779]"
          }`}
        >
          {cameraState}
        </span>
      </div>
      <div className="rounded-xl border border-[#E2E7EF] bg-white p-3.5 flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-medium text-[#172B4D]">
          <Mic className="h-4 w-4 text-[#1877F2]" /> Microphone
        </span>
        <span
          className={`text-xs font-semibold ${
            micState === "READY" ? "text-[#14B8A6]" : "text-[#5B6779]"
          }`}
        >
          {micState}
        </span>
      </div>
    </div>
  );

  const companionQrPanel = pairingCode && (
    <div className="rounded-xl border border-[#1877F2]/30 bg-[#1877F2]/[0.03] p-4 flex flex-col sm:flex-row items-center gap-5">
      <div className="rounded-xl bg-white p-3 border border-[#E2E7EF] shrink-0">
        <QRCodeSVG value={companionUrl} size={136} />
      </div>
      <div className="flex-1 text-xs text-[#5B6779] space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#14233B]">
          <Smartphone className="h-4 w-4 text-[#1877F2]" />
          <span>Scan with Phone Camera</span>
        </div>
        <p>
          Paste your HTTPS tunnel URL (e.g. from{" "}
          <code className="font-mono text-[#14233B]">
            cloudflared tunnel --url http://localhost:5173
          </code>
          ) and scan the QR with your phone:
        </p>
        <input
          type="url"
          aria-label="Phone Tunnel URL"
          value={companionBaseUrl}
          onChange={(e) => setCompanionBaseUrl(e.target.value)}
          placeholder="https://xxxx.trycloudflare.com"
          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#14233B] focus:border-[#1877F2] focus:outline-none"
        />
        <p className="font-mono text-[11px] text-[#1877F2] break-all select-all">{companionUrl}</p>
        {companionConnected ? (
          <div className="flex items-center gap-2 text-[#16794A] font-medium">
            <CheckCircle2 className="h-4 w-4" />
            <span>Phone companion connected and streaming</span>
          </div>
        ) : (
          <p className="text-[#64748B]">Waiting for phone connection…</p>
        )}
        {companionStream ? (
          <video
            ref={companionVideoRef}
            autoPlay
            muted
            playsInline
            className="mt-2 h-24 w-32 rounded-lg object-cover border border-[#E2E7EF] bg-[#0F172A]"
          />
        ) : companionSnapshot ? (
          <img
            src={companionSnapshot}
            alt="Phone companion preview"
            className="mt-2 h-24 w-32 rounded-lg object-cover border border-[#E2E7EF]"
          />
        ) : null}
      </div>
    </div>
  );

  const guidedSteps: GuidedWizardStep[] = [
    {
      id: "fair-rules",
      label: "Fair Rules",
      title: "Fair & Transparent Monitoring",
      description:
        "We track focus changes, fullscreen exits, and camera/mic readiness. Automated signals never auto-fail your attempt — humans review everything.",
      illustration: <FairRulesPreview />,
      content: (
        <div className="rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-3.5 text-xs text-[#172235] flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium text-[#172B4D]">
            <ShieldAlert className="h-4 w-4 text-[#1877F2]" />
            <span>Privacy-first, event-only monitoring</span>
          </span>
          <button
            type="button"
            onClick={() => setNoticeModalOpen(true)}
            className="text-[#1877F2] font-semibold hover:underline cursor-pointer"
          >
            Read full notice
          </button>
        </div>
      ),
    },
    {
      id: "device-check",
      label: "Camera & Mic",
      title: "Connect Camera & Microphone",
      description:
        "Run a quick laptop check, or pair your phone camera & mic seamlessly using a QR code.",
      illustration: (
        <DevicePairingPreview
          cameraReady={cameraState === "READY"}
          micReady={micState === "READY"}
          phonePaired={companionConnected}
        />
      ),
      canProceed: devicesReady,
      hint: devicesReady ? "Both devices ready" : "Verify Camera & Mic to continue",
      content: (
        <div className="space-y-3">
          {deviceStatusGrid}
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button variant="secondary" onClick={checkDevices}>
              Run Laptop Camera &amp; Mic Check
            </Button>
            <Button variant="secondary" onClick={checkMicOnly}>
              <Mic className="h-4 w-4 text-[#14B8A6]" />
              <span>Allow Laptop Mic</span>
            </Button>
            <Button variant="ghost" disabled={generatingQr} onClick={generateCompanionQr}>
              <QrCode className="h-4 w-4" />
              <span>{generatingQr ? "Generating QR..." : "Use Phone Camera & Mic (QR)"}</span>
            </Button>
          </div>
          {companionQrPanel}
        </div>
      ),
    },
    {
      id: "framing",
      label: "Framing",
      title: "Quick Lighting & Framing Check",
      description:
        "Sit centered with even front lighting and keep your workspace quiet and uncluttered for the smoothest exam experience.",
      illustration: <FramingCheckPreview />,
      content: (
        <div className="grid gap-2.5 sm:grid-cols-3 text-xs text-center">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
            <p className="font-semibold text-[#172B4D]">Front Lighting</p>
            <p className="mt-0.5 text-[#5B6779]">Face clearly visible</p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
            <p className="font-semibold text-[#172B4D]">Centered Frame</p>
            <p className="mt-0.5 text-[#5B6779]">Eye-level webcam</p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3">
            <p className="font-semibold text-[#172B4D]">Single Tab</p>
            <p className="mt-0.5 text-[#5B6779]">Stay in fullscreen</p>
          </div>
        </div>
      ),
    },
    {
      id: "launch",
      label: "Start Exam",
      title: "All Set — Ready to Begin",
      description:
        "Confirm your consent below to enter secure fullscreen mode. The server timer starts immediately after launch.",
      illustration: (
        <ReadyLaunchPreview devicesReady={devicesReady} consentChecked={consentChecked} />
      ),
      content: (
        <div className="space-y-3">
          <label className="flex items-start gap-3 rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-3.5 text-sm text-[#172235] cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#1877F2]"
            />
            <span>
              I have read the monitoring notice and consent to readiness and event monitoring for
              this assessment.
            </span>
          </label>
          {!devicesReady && (
            <p className="text-xs text-[#B42318] text-center">
              Both Camera and Microphone must be <strong>READY</strong> before starting.
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <PortalLayout title="Assessment Readiness & Consent">
      <div className="mx-auto max-w-2xl flex flex-col gap-6">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#14233B]">Before You Begin</h2>
            <p className="mt-1 text-sm text-[#5B6779]">
              Confirm device readiness (or pair your phone camera/mic via QR code) before the
              server timer begins.
            </p>
          </CardHeader>
          <CardBody className="flex flex-col gap-5">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800"
              >
                {error}
              </div>
            )}

            <GuidedSetupWizard
              steps={guidedSteps}
              activeIndex={wizardStep}
              onIndexChange={setWizardStep}
              finalAction={
                <Button
                  variant="primary"
                  size="md"
                  disabled={!consentChecked || !devicesReady || starting}
                  onClick={handleStartExam}
                >
                  {starting ? "Starting..." : "Enter Secure Fullscreen & Start Exam"}
                </Button>
              }
            />
          </CardBody>
        </Card>
      </div>

      {noticeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#14233B]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-lg bg-white">
            <CardBody className="space-y-4 text-xs text-[#172235]">
              <div className="flex items-center justify-between border-b border-[#E2E7EF] pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#14233B]">
                  <ShieldAlert className="h-4 w-4 text-[#1877F2]" />
                  <span>EXAVYA Exam Monitoring Notice</span>
                </div>
                <button
                  type="button"
                  aria-label="Close monitoring notice"
                  onClick={() => setNoticeModalOpen(false)}
                  className="text-[#5B6779] hover:text-[#14233B] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 leading-relaxed text-[#5B6779]">
                <p>
                  <strong className="text-[#14233B]">1. Readiness &amp; Live Camera:</strong> Your
                  laptop or paired phone camera runs local on-device object detection to flag
                  prohibited mobile devices. Continuous video is not recorded by default.
                </p>
                <p>
                  <strong className="text-[#14233B]">2. Event-Linked Snapshots:</strong> Only when
                  a confirmed alert occurs is a single frame securely uploaded to private storage
                  for human staff verification.
                </p>
                <p>
                  <strong className="text-[#14233B]">3. Human Review &amp; Appeals:</strong> AI
                  signals never automatically fail an attempt. All flagged sessions enter staff
                  review and you retain the right to submit an appeal after report publication.
                </p>
              </div>
              <div className="flex justify-end">
                <Button variant="primary" size="sm" onClick={() => setNoticeModalOpen(false)}>
                  Close &amp; Continue Readiness
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </PortalLayout>
  );
}

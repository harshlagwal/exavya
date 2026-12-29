import { RefreshCw, ShieldCheck, VideoOff, Webcam, Wifi, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";
import { Button } from "../../components/ui/Button";
import { apiRequest } from "../../lib/api/client";

interface ClaimResponse {
  interview_id: string;
  ws_ticket: string;
  ice_servers: RTCIceServer[];
}

function buildCompanionWsUrl(interviewId: string, ticket: string): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  if (apiBase.startsWith("http")) {
    const u = new URL(apiBase);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    return `${u.origin}${u.pathname.replace(/\/$/, "")}/interviews/${interviewId}/companion/ws?ticket=${encodeURIComponent(ticket)}&role=phone`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${apiBase.replace(/\/$/, "")}/interviews/${interviewId}/companion/ws?ticket=${encodeURIComponent(ticket)}&role=phone`;
}

export function InterviewCompanionPage() {
  const { token } = useParams<{ token: string }>();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [status, setStatus] = useState<"idle" | "connecting" | "streaming" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cleanup = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setStatus("idle");
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const startCameraLink = async () => {
    if (!token) {
      setErrorMsg("Missing QR pairing token.");
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        "Mobile camera access requires a trusted HTTPS connection. Open this link over HTTPS.",
      );
      setStatus("error");
      return;
    }

    setErrorMsg(null);
    setStatus("connecting");

    try {
      // Phone audio disabled in Phone Camera Mode so laptop microphone stays primary
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      const claim = await apiRequest<ClaimResponse>("/interviews/companion/claim", {
        method: "POST",
        json: { pairing_token: token },
      });

      const pc = new RTCPeerConnection({ iceServers: claim.ice_servers });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const ws = new WebSocket(buildCompanionWsUrl(claim.interview_id, claim.ws_ticket));
      wsRef.current = ws;

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ice_candidate", candidate: ev.candidate }));
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          setStatus("streaming");
        } else if (pc.iceConnectionState === "disconnected" || pc.iceConnectionState === "failed") {
          setErrorMsg("Connection interrupted. Scan a fresh QR code from your laptop to reconnect.");
          setStatus("error");
        }
      };

      const sendOffer = async () => {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "offer", sdp: offer }));
        }
      };

      ws.onopen = () => {
        void sendOffer();
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
          };
          if (msg.type === "peer_ready") {
            void sendOffer();
          } else if (msg.type === "answer" && msg.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            setStatus("streaming");
          } else if (msg.type === "ice_candidate" && msg.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } else if (msg.type === "peer_disconnected") {
            setErrorMsg("Laptop interview session ended or disconnected.");
            cleanup();
          }
        } catch {
          // ignore malformed signalling frames
        }
      };

      ws.onerror = () => {
        setErrorMsg("WebRTC signalling connection failed.");
        setStatus("error");
      };
    } catch (err) {
      cleanup();
      setStatus("error");
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Camera permission denied or QR pairing token expired.",
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#0F172A] text-white flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/5 p-6 backdrop-blur-xl space-y-4">
        <div className="flex items-center justify-between">
          <ExavyaLogo variant="full" size="sm" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1877F2]/25 px-3 py-1 text-xs font-semibold text-[#93C5FD]">
            {status === "streaming" ? (
              <Wifi className="h-3.5 w-3.5 text-[#14B8A6]" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{status === "streaming" ? "WebRTC Live" : "Phone Camera"}</span>
          </span>
        </div>

        <div>
          <h1 className="text-lg font-semibold">Exavya Companion Camera</h1>
          <p className="mt-1 text-xs text-slate-300">
            Peer-to-peer camera preview for your laptop AI Interview. Phone microphone stays off so
            your laptop/Bluetooth mic stays primary.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/15 bg-[#020617] flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${status === "idle" ? "hidden" : ""}`}
          />
          {status === "idle" && (
            <div className="flex flex-col items-center gap-2 text-slate-400 text-xs">
              <VideoOff className="h-6 w-6" aria-hidden="true" />
              <span>Camera inactive until paired</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-300">
          <ShieldCheck className="h-4 w-4 text-[#14B8A6] shrink-0" aria-hidden="true" />
          <span>Encrypted P2P WebRTC preview · Never recorded or uploaded to server.</span>
        </div>

        {status === "idle" || status === "error" ? (
          <Button variant="primary" size="md" onClick={() => void startCameraLink()}>
            <Webcam className="h-4 w-4" aria-hidden="true" />
            <span>{status === "error" ? "Retry Camera Link" : "Allow Camera & Connect"}</span>
          </Button>
        ) : (
          <Button variant="secondary" size="md" onClick={cleanup}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Disconnect Camera</span>
          </Button>
        )}
      </div>
    </div>
  );
}

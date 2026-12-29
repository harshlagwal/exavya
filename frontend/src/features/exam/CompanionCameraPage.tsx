import { CheckCircle2, Mic, Webcam } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";
import { Button } from "../../components/ui/Button";
import { apiRequest } from "../../lib/api/client";

export function CompanionCameraPage() {
  const { pairingCode } = useParams<{ pairingCode: string }>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [webrtcConnected, setWebrtcConnected] = useState(false);

  const [active, setActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [submittedEnded, setSubmittedEnded] = useState(false);

  const stopStream = () => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWebrtcConnected(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setActive(false);
  };

  useEffect(() => () => stopStream(), []);

  const startCompanion = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Mobile browser blocked camera/mic access. Ensure this page is opened over HTTPS or localhost.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraReady(stream.getVideoTracks().length > 0);
      setMicReady(stream.getAudioTracks().length > 0);
      setActive(true);

      // Start smooth WebRTC P2P stream over FastAPI signalling
      if (pairingCode && typeof RTCPeerConnection !== "undefined") {
        const proto = window.location.protocol === "https:" ? "wss" : "ws";
        const ws = new WebSocket(`${proto}://${window.location.host}/api/v1/proctoring/companion/ws/${pairingCode}?role=phone`);
        wsRef.current = ws;
        const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pcRef.current = pc;
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        pc.onicecandidate = (ev) => {
          if (ev.candidate && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ice", candidate: ev.candidate }));
          }
        };
        pc.onconnectionstatechange = () => {
          setWebrtcConnected(pc.connectionState === "connected");
        };

        const sendOffer = async () => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: "offer", sdp: pc.localDescription }));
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
            if (msg.type === "peer_joined") {
              await sendOffer();
            } else if (msg.type === "answer" && msg.sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            } else if (msg.type === "ice" && msg.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            }
          } catch {
            // Ignore malformed signalling
          }
        };
      }
    } catch {
      setError("Permission denied or camera/microphone unavailable on this phone.");
    }
  };

  useEffect(() => {
    if (!active || !pairingCode) return;

    const sendHeartbeat = async () => {
      let snapshot: string | undefined;
      // Skip heavy base64 JPEG encoding when smooth WebRTC video is already connected
      if (!webrtcConnected && videoRef.current && canvasRef.current && videoRef.current.videoWidth > 0) {
        const ctx = canvasRef.current.getContext("2d");
        if (ctx) {
          canvasRef.current.width = 320;
          canvasRef.current.height = 240;
          ctx.drawImage(videoRef.current, 0, 0, 320, 240);
          snapshot = canvasRef.current.toDataURL("image/jpeg", 0.55);
        }
      }
      try {
        const res = await apiRequest<{ ok: boolean; ended?: boolean }>(
          `/proctoring/companion/${pairingCode}/heartbeat`,
          {
            method: "POST",
            json: {
              camera_ready: cameraReady,
              mic_ready: micReady,
              snapshot_data_url: snapshot,
            },
          },
        );
        if (res.ended) {
          stopStream();
          setCameraReady(false);
          setMicReady(false);
          setSubmittedEnded(true);
          return;
        }
        setLastSync(new Date().toLocaleTimeString());
      } catch {
        setError("Pairing link expired or unreachable.");
      }
    };

    void sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 2500);
    return () => window.clearInterval(timer);
  }, [active, pairingCode, cameraReady, micReady, webrtcConnected]);

  return (
    <div className="min-h-screen bg-[#020617] text-white flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/5 p-6 backdrop-blur-xl flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <ExavyaLogo variant="full" size="sm" />
          <span className="rounded-full bg-[#1877F2]/20 px-2.5 py-1 text-[11px] font-medium text-[#93C5FD]">
            Phone Companion
          </span>
        </div>

        <div>
          <h1 className="text-lg font-semibold">Mobile Camera &amp; Mic Link</h1>
          <p className="mt-1 text-xs text-white/70">
            Keep this page open on your phone during your exam so your camera and microphone stay paired with your laptop.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/15 bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${active ? "block" : "hidden"}`}
          />
          {!active && (
            <div className="text-center px-4">
              <Webcam className="mx-auto h-8 w-8 text-white/40" />
              <p className="mt-2 text-xs text-white/60">Tap below to connect phone camera &amp; mic</p>
            </div>
          )}
        </div>
        <canvas ref={canvasRef} className="hidden" />

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg border border-white/10 bg-white/5 p-2.5 flex items-center gap-2">
            <Webcam className="h-4 w-4 text-[#60A5FA]" />
            <span>Camera: {cameraReady ? "Ready" : "Off"}</span>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/5 p-2.5 flex items-center gap-2">
            <Mic className="h-4 w-4 text-[#60A5FA]" />
            <span>Mic: {micReady ? "Ready" : "Off"}</span>
          </div>
        </div>

        {active ? (
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#34D399]">
              <CheckCircle2 className="h-4 w-4" />
              Streaming {lastSync ? `(${lastSync})` : ""}
            </span>
            <Button variant="secondary" size="sm" onClick={stopStream}>
              Disconnect
            </Button>
          </div>
        ) : (
          <Button variant="primary" size="lg" onClick={startCompanion}>
            Enable Phone Camera &amp; Mic
          </Button>
        )}
      </div>

      {submittedEnded && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#020617]/85 backdrop-blur-sm flex items-center justify-center p-5"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0F172A] p-6 text-center space-y-3 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#16794A]/20 text-[#34D399]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-white">Assessment Submitted</h2>
            <p className="text-xs text-white/75 leading-relaxed">
              Your exam was submitted on your laptop. Your phone camera and microphone have been
              automatically disconnected. You can close this tab now.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

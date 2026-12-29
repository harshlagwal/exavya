import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  FileText,
  Mic,
  MicOff,
  QrCode,
  Sparkles,
  Square,
  Video,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { type ChangeEvent, Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { FeedbackCard } from "../feedback/FeedbackCard";
import {
  AudioCheckPreview,
  LanguageRolePreview,
  MeetOrbPreview,
  ResumeChipsPreview,
  VoiceKeyPreview,
} from "../../components/onboarding/GuidedIllustrations";
import {
  GuidedSetupWizard,
  type GuidedWizardStep,
} from "../../components/onboarding/GuidedSetupWizard";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";
import { LiveOrb } from "../../components/ui/live-orb";
import { CandidateCameraPreview } from "./CandidateCameraPreview";
import { InterviewTranscript } from "./InterviewTranscript";

const InterviewCompanionModal = lazy(() =>
  import("./InterviewCompanionModal").then((m) => ({
    default: m.InterviewCompanionModal,
  })),
);
import type {
  InterviewDetail,
  InterviewLanguage,
  LiveVoiceLanguage,
  NextTurnResponse,
  PaginatedInterviews,
  ResumeAnalyzePreviewResponse,
  ResumeProfile,
  ResumeStatus,
  ResumeUploadResponse,
  WSTicketResponse,
} from "./types";
import { useInterviewGazeMonitor } from "./useInterviewGazeMonitor";
import { useLiveVoiceInterview } from "./useLiveVoiceInterview";
import { useMediaDevices } from "./useMediaDevices";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type InterviewMode = "laptop" | "phone_camera" | "mobile";

const DISCIPLINES = [
  "IT / Computer Science",
  "Engineering",
  "Business Administration",
  "Commerce",
  "Arts and Humanities",
  "Other",
];

const ACTIVE_INTERVIEW_STATUSES = new Set([
  "CREATED",
  "RESUME_PROCESSING",
  "READY",
  "IN_PROGRESS",
  "PROCESSING",
]);

const IDLE_BARS: number[] = Array(12).fill(14);

const formatTime = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function InterviewElapsedTimer({
  active,
  sessionKey,
}: {
  active: boolean;
  sessionKey?: string | null;
}) {
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    setElapsedSec(0);
  }, [sessionKey]);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return <span>{formatTime(elapsedSec)}</span>;
}

function sanitizeResumeSummary(raw: string): string {
  return raw
    .replace(/\/(?:phone|github|linkedin|globe|map-marker-alt|envelope|home|link|mail)\b/gi, " ")
    .replace(/[\u2700-\u27BF\uE000-\uF8FF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function speakWithBrowserFallback(text: string, lang: InterviewLanguage) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore if speech synthesis is unavailable
  }
}

function buildWsUrl(interviewId: string, ticket: string): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  if (apiBase.startsWith("http")) {
    const url = new URL(apiBase);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${url.origin}${url.pathname.replace(/\/$/, "")}/interviews/${interviewId}/ws?ticket=${encodeURIComponent(ticket)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${apiBase.replace(/\/$/, "")}/interviews/${interviewId}/ws?ticket=${encodeURIComponent(ticket)}`;
}

function buildCompanionWsUrl(interviewId: string, ticket: string): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
  if (apiBase.startsWith("http")) {
    const url = new URL(apiBase);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${url.origin}${url.pathname.replace(/\/$/, "")}/interviews/${interviewId}/companion/ws?ticket=${encodeURIComponent(ticket)}&role=laptop`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${apiBase.replace(/\/$/, "")}/interviews/${interviewId}/companion/ws?ticket=${encodeURIComponent(ticket)}&role=laptop`;
}

export function CandidateInterviewPage() {
  const queryClient = useQueryClient();
  const {
    audioInputs,
    videoInputs,
    selectedMicId,
    setSelectedMicId,
    selectedCamId,
    setSelectedCamId,
    permissionError,
    deviceNotice,
    rmsLevel,
    waveformBars,
    isTestingMic,
    activeAudioStreamRef,
    startAudioStream,
    stopAudioMonitor,
    toggleMicTest,
  } = useMediaDevices();

  const [language, setLanguage] = useState<InterviewLanguage>("en-IN");
  const [voiceEngine] = useState<"live_byok" | "standard">("live_byok");
  const [liveLanguage, setLiveLanguage] = useState<LiveVoiceLanguage>("hinglish");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [discipline, setDiscipline] = useState<string>("IT / Computer Science");
  const [roleTitle, setRoleTitle] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeFilename, setResumeFilename] = useState<string | null>(null);
  const [resumeStatus, setResumeStatus] = useState<ResumeStatus>("NONE");
  const [resumeProfile, setResumeProfile] = useState<ResumeProfile | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [setupStep, setSetupStep] = useState(0);

  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<InterviewMode>("laptop");
  const [activeId, setActiveIdState] = useState<string | null>(() =>
    searchParams.get("interviewId"),
  );
  const setActiveId = useCallback(
    (id: string | null) => {
      setActiveIdState(id);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) {
            next.set("interviewId", id);
          } else {
            next.delete("interviewId");
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [transcriptInput, setTranscriptInput] = useState("");
  const [assistantNotice, setAssistantNotice] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [readyToSpeak, setReadyToSpeak] = useState(false);
  const [autoListen, setAutoListen] = useState(false);
  const prevSpeakingRef = useRef(false);
  const [wsState, setWsState] = useState<"disconnected" | "connecting" | "connected">(
    "disconnected",
  );
  const [camActive, setCamActive] = useState(false);
  const [camDenied, setCamDenied] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakBars, setSpeakBars] = useState<number[]>(() => Array(12).fill(18));
  const [ttsLevel, setTtsLevel] = useState(0);

  // Phone Camera WebRTC Pairing state
  const [qrOpen, setQrOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrStarting, setQrStarting] = useState(false);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [prePairedInterviewId, setPrePairedInterviewId] = useState<string | null>(null);
  const [transcriptOpenMobile, setTranscriptOpenMobile] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const phoneStreamRef = useRef<MediaStream | null>(null);
  const prePairedInterviewIdRef = useRef<string | null>(null);
  const companionPcRef = useRef<RTCPeerConnection | null>(null);
  const companionWsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const questionStartRef = useRef<number>(Date.now());

  const liveVoice = useLiveVoiceInterview({
    onCompleted: (completedInterviewId) => {
      setActiveId(completedInterviewId);
      void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
      void queryClient.invalidateQueries({
        queryKey: ["candidate-interview-detail", completedInterviewId],
      });
    },
  });

  const isLiveVoiceActive =
    liveVoice.state === "CONNECTING" ||
    liveVoice.state === "LISTENING" ||
    liveVoice.state === "SPEAKING" ||
    liveVoice.state === "COMPLETING";

  const handleGazeMaxWarnings = useCallback(
    (warnings: string[]) => {
      void liveVoice.finishSession("PROCTORING_TERMINATED", warnings);
    },
    [liveVoice.finishSession],
  );

  const gazeMonitor = useInterviewGazeMonitor({
    active:
      liveVoice.state === "LISTENING" || liveVoice.state === "SPEAKING",
    videoRef,
    onMaxWarnings: handleGazeMaxWarnings,
  });

  const { data: historyPage } = useQuery({
    queryKey: ["candidate-interviews"],
    queryFn: () => apiRequest<PaginatedInterviews>("/interviews?limit=20&offset=0"),
  });
  const history = historyPage?.items ?? [];
  const existingActiveInterview = history.find((item) =>
    ACTIVE_INTERVIEW_STATUSES.has(item.status),
  );

  const cancelStuckMutation = useMutation({
    mutationFn: (interviewId: string) =>
      apiRequest<void>(`/interviews/${interviewId}`, { method: "DELETE" }),
    onSuccess: (_data, cancelledId) => {
      setErrorMsg(null);
      if (prePairedInterviewIdRef.current === cancelledId) {
        prePairedInterviewIdRef.current = null;
        setPrePairedInterviewId(null);
        stopCompanionWebRTC();
      }
      void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Could not cancel the existing interview session.");
    },
  });

  const detailQuery = useQuery({
    queryKey: ["candidate-interview-detail", activeId],
    queryFn: () => apiRequest<InterviewDetail>(`/interviews/${activeId}`),
    enabled: Boolean(activeId),
  });
  // Strict identity guard: never display a stale interview whose ID does not match activeId
  const detail =
    activeId && detailQuery.data?.id === activeId ? detailQuery.data : undefined;

  const resumeReadyMutation = useMutation({
    mutationFn: (interviewId: string) =>
      apiRequest<InterviewDetail>(`/interviews/${interviewId}/start`, { method: "POST" }),
    onSuccess: (started) => {
      setErrorMsg(null);
      setActiveId(started.id);
      queryClient.setQueryData(["candidate-interview-detail", started.id], started);
      void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
      const firstQ = started.questions[0];
      if (firstQ) {
        questionStartRef.current = Date.now();
        void playQuestionVoice(firstQ.question_text, firstQ.audio_url, started.language);
      }
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Could not start this interview session.");
    },
  });

  // Animated envelope when AI is speaking (or real TTS audio RMS)
  useEffect(() => {
    if (!isSpeaking) {
      setTtsLevel(0);
      return;
    }
    const id = window.setInterval(() => {
      const bars = Array.from({ length: 12 }, (_, i) => {
        const base = 30 + Math.sin(Date.now() / 140 + i * 0.65) * 28;
        return Math.max(18, Math.min(92, Math.round(base)));
      });
      setSpeakBars(bars);
      const nextLevel = (bars[4] ?? 45) / 100;
      setTtsLevel((prev) => (Math.abs(prev - nextLevel) > 0.03 ? nextLevel : prev));
    }, 150);
    return () => window.clearInterval(id);
  }, [isSpeaking]);

  const stopAiVoice = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const playQuestionVoice = useCallback(
    async (text: string, audioUrl: string | null, lang: InterviewLanguage) => {
      setIsSpeaking(true);
      if (audioUrl) {
        try {
          if (audioRef.current) {
            audioRef.current.pause();
          }
          const audio = new Audio(audioUrl);
          audio.crossOrigin = "anonymous";
          audioRef.current = audio;
          let ttsRaf = 0;
          let ttsCtx: AudioContext | null = null;
          try {
            ttsCtx = new AudioContext();
            if (ttsCtx.state === "suspended") {
              void ttsCtx.resume().catch(() => {});
            }
            const src = ttsCtx.createMediaElementSource(audio);
            const analyser = ttsCtx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            analyser.connect(ttsCtx.destination);
            const buf = new Uint8Array(analyser.frequencyBinCount);
            let lastSampleAt = 0;
            const sampleTts = (now: number) => {
              if (now - lastSampleAt >= 80) {
                lastSampleAt = now;
                analyser.getByteFrequencyData(buf);
                let sum = 0;
                for (let i = 0; i < buf.length; i++) sum += buf[i];
                const nextLevel = Math.min(1, sum / (buf.length * 140));
                setTtsLevel((prev) => (Math.abs(prev - nextLevel) > 0.03 ? nextLevel : prev));
              }
              ttsRaf = requestAnimationFrame(sampleTts);
            };
            ttsRaf = requestAnimationFrame(sampleTts);
          } catch {
            // fallback to envelope if Web Audio is restricted
          }
          audio.onended = () => {
            if (ttsRaf) cancelAnimationFrame(ttsRaf);
            if (ttsCtx) void ttsCtx.close().catch(() => {});
            setIsSpeaking(false);
          };
          audio.onerror = () => {
            if (ttsRaf) cancelAnimationFrame(ttsRaf);
            if (ttsCtx) void ttsCtx.close().catch(() => {});
            speakWithBrowserFallback(text, lang);
            setIsSpeaking(false);
          };
          await audio.play();
          return;
        } catch {
          // Fall through to browser speechSynthesis
        }
      }
      speakWithBrowserFallback(text, lang);
      window.setTimeout(
        () => setIsSpeaking(false),
        Math.min(6000, Math.max(2000, text.length * 55)),
      );
    },
    [],
  );

  // Local camera preview (strictly in-browser; skipped in Phone Camera Mode when WebRTC remote stream is used)
  useEffect(() => {
    if (!detail || detail.status !== "IN_PROGRESS" || mode === "phone_camera") {
      if (videoStreamRef.current) {
        videoStreamRef.current.getTracks().forEach((t) => t.stop());
        videoStreamRef.current = null;
      }
      if (mode !== "phone_camera") {
        setCamActive(false);
      }
      return;
    }

    let cancelled = false;
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({
          video: selectedCamId ? { deviceId: { exact: selectedCamId } } : true,
          audio: false,
        })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          videoStreamRef.current = stream;
          const camTrack = stream.getVideoTracks()[0];
          if (camTrack) {
            camTrack.onended = () => {
              if (!cancelled) {
                setCamActive(false);
                setCamDenied(true);
                setMediaNotice(
                  "Camera disconnected or permission revoked. Your interview continues with audio & transcript.",
                );
              }
            };
          }
          setCamActive(true);
          setCamDenied(false);
          setMediaNotice(null);
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch(() => {
          setCamActive(false);
          setCamDenied(true);
          setMediaNotice(
            "Camera unavailable or permission denied. Interview continues with audio/text.",
          );
        });
    }

    return () => {
      cancelled = true;
    };
  }, [detail, mode, selectedCamId]);

  // Connect live interview WebSocket with one-time ticket + auto-reconnect
  useEffect(() => {
    if (!detail || detail.status !== "IN_PROGRESS") {
      wsRef.current?.close();
      wsRef.current = null;
      setWsState("disconnected");
      return;
    }

    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      if (disposed) return;
      setWsState("connecting");
      try {
        const { ticket } = await apiRequest<WSTicketResponse>(
          `/interviews/${detail.id}/ws-ticket`,
          { method: "POST" },
        );
        if (disposed) return;
        const ws = new WebSocket(buildWsUrl(detail.id, ticket));
        wsRef.current = ws;
        ws.onopen = () => {
          if (!disposed) setWsState("connected");
        };
        ws.onmessage = (ev) => {
          if (disposed || typeof ev.data !== "string") return;
          try {
            const payload = JSON.parse(ev.data) as {
              type?: string;
              partial_transcript?: string | null;
              text?: string;
            };
            if (payload.type === "audio_ack" && payload.partial_transcript) {
              setTranscriptInput(payload.partial_transcript);
            } else if (payload.type === "final_transcript" && payload.text) {
              setTranscriptInput(payload.text);
            }
          } catch {
            // ignore
          }
        };
        ws.onclose = () => {
          if (!disposed) {
            setWsState("disconnected");
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
        ws.onerror = () => ws.close();
      } catch {
        if (!disposed) {
          setWsState("disconnected");
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [detail?.id, detail?.status]);

  // Live session timer
  // Elapsed timer is isolated inside <InterviewElapsedTimer /> to avoid 1 Hz full-page re-renders.

  const stopCompanionWebRTC = useCallback(() => {
    companionWsRef.current?.close();
    companionWsRef.current = null;
    companionPcRef.current?.close();
    companionPcRef.current = null;
    if (phoneStreamRef.current) {
      phoneStreamRef.current.getTracks().forEach((t) => t.stop());
      phoneStreamRef.current = null;
    }
    setPhoneConnected(false);
  }, []);

  // Re-attach pre-paired phone stream as soon as the studio <video> element mounts.
  useEffect(() => {
    if (phoneConnected && phoneStreamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== phoneStreamRef.current) {
        videoRef.current.srcObject = phoneStreamRef.current;
      }
    }
  }, [phoneConnected, detail?.id]);

  useEffect(
    () => () => {
      stopCompanionWebRTC();
      if (videoStreamRef.current) {
        videoStreamRef.current.getTracks().forEach((t) => t.stop());
        videoStreamRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      recorderRef.current = null;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    },
    [stopCompanionWebRTC],
  );

  const startPhoneCameraPairing = async (explicitInterviewId?: string) => {
    if (qrStarting) return;
    stopCompanionWebRTC();
    setErrorMsg(null);
    setQrStarting(true);
    try {
      let targetInterviewId =
        explicitInterviewId || detail?.id || prePairedInterviewIdRef.current;

      if (!targetInterviewId) {
        // Reuse an existing READY interview if one already exists (avoids 409 Conflict).
        const existingReady = history.find((item) => item.status === "READY");
        if (existingReady) {
          targetInterviewId = existingReady.id;
        } else {
          const draft = await apiRequest<InterviewDetail>("/interviews", {
            method: "POST",
            json: {
              discipline,
              role_title: roleTitle.trim() || null,
              language: voiceEngine === "live_byok" && liveLanguage === "hi-IN" ? "hi-IN" : language,
              resume_text: resumeText.trim() || null,
              resume_filename: resumeFilename,
              consent_accepted: false,
            },
          });
          targetInterviewId = draft.id;
          void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
        }
        prePairedInterviewIdRef.current = targetInterviewId;
        setPrePairedInterviewId(targetInterviewId);
      }

      const [pairRes, netRes, ticketRes] = await Promise.all([
        apiRequest<{ pairing_token: string; expires_in_seconds: number }>(
          `/interviews/${targetInterviewId}/companion/pair`,
          { method: "POST" },
        ),
        apiRequest<{ lan_ip: string }>("/proctoring/companion/network-info").catch(() => ({
          lan_ip: window.location.hostname,
        })),
        apiRequest<WSTicketResponse>(`/interviews/${targetInterviewId}/ws-ticket`, {
          method: "POST",
        }),
      ]);

      const host =
        window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
          ? netRes.lan_ip || window.location.hostname
          : window.location.hostname;
      const port = window.location.port ? `:${window.location.port}` : "";
      const url = `https://${host}${port}/companion/interview/${encodeURIComponent(pairRes.pairing_token)}`;
      setQrUrl(url);
      setQrOpen(true);

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }],
      });
      companionPcRef.current = pc;

      pc.ontrack = (ev) => {
        if (ev.streams[0]) {
          phoneStreamRef.current = ev.streams[0];
          if (videoRef.current) {
            videoRef.current.srcObject = ev.streams[0];
          }
          setCamActive(true);
          setPhoneConnected(true);
          setQrOpen(false);
        }
      };

      const ws = new WebSocket(buildCompanionWsUrl(targetInterviewId, ticketRes.ticket));
      companionWsRef.current = ws;

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ice_candidate", candidate: ev.candidate }));
        }
      };

      ws.onmessage = async (ev) => {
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
            ws.send(JSON.stringify({ type: "answer", sdp: answer }));
          } else if (msg.type === "ice_candidate" && msg.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } else if (msg.type === "peer_disconnected") {
            phoneStreamRef.current = null;
            setPhoneConnected(false);
            setCamActive(false);
          }
        } catch {
          // ignore
        }
      };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to start phone camera pairing.");
    } finally {
      setQrStarting(false);
    }
  };

  const stopSpeechRecognition = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    try {
      recorderRef.current?.stop();
    } catch {
      // ignore
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "end_of_speech", language }));
    }
    recognitionRef.current = null;
    recorderRef.current = null;
    setIsListening(false);
    stopAudioMonitor();
  }, [language, stopAudioMonitor]);

  const toggleSpeechRecognition = async () => {
    if (isListening) {
      stopSpeechRecognition();
      return;
    }
    if (isSpeaking) {
      stopAiVoice();
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "barge_in" }));
      }
    }

    const micStream = await startAudioStream(selectedMicId || undefined);
    if (micStream && typeof MediaRecorder !== "undefined") {
      try {
        const recorder = new MediaRecorder(micStream);
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
            void ev.data.arrayBuffer().then((buf) => wsRef.current?.send(buf));
          }
        };
        recorder.start(1000);
        recorderRef.current = recorder;
      } catch {
        // fallback silently
      }
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsListening(Boolean(micStream));
      if (!micStream) {
        setErrorMsg("Live speech recognition unavailable — type your answer below.");
      }
      return;
    }
    setErrorMsg(null);
    const rec = new SpeechRec();
    rec.lang = language;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let combined = "";
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i][0]?.transcript ?? "";
      }
      setTranscriptInput(combined.trim());
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
    recognitionRef.current = rec;
    setReadyToSpeak(false);
    setIsListening(true);
  };

  // Sync language changes to active WebSocket for rolling STT
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "set_language", language }));
    }
  }, [language]);

  const testLaptopCamera = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamDenied(true);
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: selectedCamId ? { deviceId: { exact: selectedCamId } } : true,
        audio: false,
      });
      s.getTracks().forEach((t) => t.stop());
      setCamActive(true);
      setCamDenied(false);
    } catch {
      setCamDenied(true);
    }
  };

  // Highlight/blink Speak Answer (and optionally auto-start mic) as soon as AI finishes speaking
  useEffect(() => {
    const wasSpeaking = prevSpeakingRef.current;
    prevSpeakingRef.current = isSpeaking;
    if (isSpeaking) {
      setReadyToSpeak(false);
      return;
    }
    if (wasSpeaking && !isSpeaking && !isListening) {
      setReadyToSpeak(true);
      if (autoListen) {
        const t = window.setTimeout(() => {
          void toggleSpeechRecognition();
        }, 250);
        return () => window.clearTimeout(t);
      }
    }
  }, [isSpeaking, isListening, autoListen]);

  const handleMicChange = async (newMicId: string) => {
    setSelectedMicId(newMicId);
    if (isListening) {
      await startAudioStream(newMicId);
    }
  };

  const startMutation = useMutation({
    mutationFn: async () => {
      stopAudioMonitor();
      setUploadProgress(null);
      if (voiceEngine === "live_byok" && geminiApiKey.trim().length < 10) {
        throw new Error("Please paste your Live Voice API key to start EXAVYA Live Voice.");
      }

      const created = prePairedInterviewIdRef.current
        ? await apiRequest<InterviewDetail>(`/interviews/${prePairedInterviewIdRef.current}`)
        : await apiRequest<InterviewDetail>("/interviews", {
            method: "POST",
            json: {
              discipline,
              role_title: roleTitle.trim() || null,
              language: voiceEngine === "live_byok" && liveLanguage === "hi-IN" ? "hi-IN" : language,
              resume_text: resumeText.trim() || null,
              resume_filename: resumeFilename,
              consent_accepted: false,
            },
          });

      try {
        if (resumeFile) {
          setUploadProgress(40);
          const form = new FormData();
          form.append("file", resumeFile);
          await apiRequest<ResumeUploadResponse>(`/interviews/${created.id}/resume`, {
            method: "POST",
            body: form,
          });
          setUploadProgress(100);
        }

        await apiRequest<InterviewDetail>(`/interviews/${created.id}/consent`, {
          method: "POST",
          json: { consent_accepted: consentAccepted },
        });

        if (voiceEngine === "live_byok") {
          const keyToUse = geminiApiKey.trim();
          setGeminiApiKey("");
          const ok = await liveVoice.startLiveSession({
            interviewId: created.id,
            geminiApiKey: keyToUse,
            language: liveLanguage,
            selectedMicId,
          });
          if (!ok) {
            throw new Error(liveVoice.error || "Could not connect EXAVYA Live Voice session.");
          }
          return created;
        }

        return await apiRequest<InterviewDetail>(`/interviews/${created.id}/start`, {
          method: "POST",
        });
      } catch (stepErr) {
        // Preserve the candidate's interview (do NOT auto-DELETE on transient provider failure).
        // Refresh history and surface the exact preserved READY/active interview for retry.
        void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
        setActiveId(created.id);
        throw new Error(
          stepErr instanceof Error
            ? `Unable to connect to the AI interviewer. Your interview setup and resume have been preserved. ${stepErr.message}`
            : "Unable to connect to the AI interviewer. Your interview setup and resume have been preserved. Please retry the voice connection.",
        );
      }
    },
    onSuccess: (started) => {
      prePairedInterviewIdRef.current = null;
      setPrePairedInterviewId(null);
      setErrorMsg(null);
      setUploadProgress(null);
      setActiveId(started.id);
      queryClient.setQueryData(["candidate-interview-detail", started.id], started);
      queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
      if (voiceEngine === "standard") {
        const firstQ = started.questions[0];
        if (firstQ) {
          questionStartRef.current = Date.now();
          void playQuestionVoice(firstQ.question_text, firstQ.audio_url, started.language);
        }
      }
    },
    onError: (err: Error) => {
      setUploadProgress(null);
      setErrorMsg(err.message);
      void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
    },
  });

  const answerMutation = useMutation({
    mutationFn: ({ questionId, text }: { questionId: string; text: string }) => {
      const durationSec = Math.max(1, (Date.now() - questionStartRef.current) / 1000);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: "transcript", question_id: questionId, text }),
        );
      }
      return apiRequest<NextTurnResponse>(`/interviews/${activeId}/answer`, {
        method: "POST",
        json: {
          question_id: questionId,
          transcript: text,
          duration_sec: durationSec,
        },
      });
    },
    onSuccess: (res) => {
      stopSpeechRecognition();
      setTranscriptInput("");
      setErrorMsg(null);
      if (res.consumed_question === false && res.assistant_message) {
        setAssistantNotice(res.assistant_message);
        void playQuestionVoice(
          res.assistant_message,
          res.assistant_audio_url ?? null,
          detail?.language ?? language,
        );
        return;
      }
      setAssistantNotice(null);
      queryClient.invalidateQueries({ queryKey: ["candidate-interview-detail", activeId] });
      queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
      if (res.next_question) {
        questionStartRef.current = Date.now();
        void playQuestionVoice(
          res.next_question.question_text,
          res.next_question.audio_url,
          detail?.language ?? language,
        );
      }
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const completeMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/interviews/${activeId}/complete`, {
        method: "POST",
      }),
    onSuccess: () => {
      stopSpeechRecognition();
      stopAiVoice();
      stopCompanionWebRTC();
      queryClient.invalidateQueries({ queryKey: ["candidate-interview-detail", activeId] });
      queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleResumeFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResumeFile(file);
    setResumeFilename(file.name);
    setResumeError(null);
    setResumeProfile(null);
    setResumeStatus("UPLOADED");
    setUploadProgress(25);
    if (file.name.endsWith(".txt") || file.name.endsWith(".md")) {
      try {
        const text = await file.text();
        setResumeText(text.slice(0, 10000));
      } catch {
        // ignore
      }
    }
    try {
      setResumeStatus("PROCESSING");
      setUploadProgress(60);
      const form = new FormData();
      form.append("file", file);
      const preview = await apiRequest<ResumeAnalyzePreviewResponse>("/interviews/analyze-resume", {
        method: "POST",
        body: form,
      });
      setResumeStatus("ANALYSED");
      setResumeProfile(preview.resume_profile);
      if (preview.resume_summary && !resumeText.trim()) {
        setResumeText(sanitizeResumeSummary(preview.resume_summary));
      }
      if (preview.discipline && preview.discipline !== "Other") {
        setDiscipline(preview.discipline);
      }
      setUploadProgress(null);
    } catch (err) {
      setResumeStatus("FAILED");
      setResumeProfile(null);
      setResumeError(err instanceof Error ? err.message : "Resume extraction failed.");
      setUploadProgress(null);
    }
  };

  const handleContinueWithoutResume = () => {
    setResumeFile(null);
    setResumeFilename(null);
    setResumeProfile(null);
    setResumeError(null);
    setResumeText("");
    setResumeStatus("NONE");
    setUploadProgress(null);
  };

  const currentQuestion =
    detail?.questions.find((q) => q.answer_transcript === null) ??
    detail?.questions[detail.questions.length - 1];

  const activeBars = isListening ? waveformBars : isSpeaking ? speakBars : IDLE_BARS;
  const studioState = answerMutation.isPending
    ? "thinking"
    : wsState !== "connected"
      ? "reconnecting"
      : isSpeaking
        ? "speaking"
        : isListening
          ? "listening"
          : "ready";
  const orbAudioLevel = isListening ? rmsLevel / 100 : isSpeaking ? ttsLevel : 0;

  const stateLabel =
    studioState === "thinking"
      ? "Thinking"
      : studioState === "reconnecting"
        ? "Reconnecting"
        : studioState === "speaking"
          ? "AI is speaking"
          : studioState === "listening"
            ? "Listening to your answer"
            : "Ready";

  const statusDotClass =
    studioState === "speaking"
      ? "bg-[#1877F2] animate-pulse"
      : studioState === "listening"
        ? "bg-[#14B8A6] animate-pulse"
        : studioState === "thinking"
          ? "bg-[#2563EB] animate-ping"
          : studioState === "reconnecting"
            ? "bg-[#F59E0B] animate-pulse"
            : "bg-[#94A3B8]";

  return (
    <PortalLayout title="AI Voice Interview Studio">
      <div className="candidate-interview-page space-y-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[#172B4D]">
              Exavya AI Interview Studio
            </h1>
            <p className="mt-0.5 text-sm text-[#5F6368]">
              Conversational voice interview in English, Hindi, or Hinglish — advisory AI, human
              reviewed.
            </p>
          </div>
          {activeId && (
            <Button
              variant="secondary"
              size="sm"
              className="whitespace-nowrap shrink-0"
              onClick={() => {
                stopSpeechRecognition();
                stopAiVoice();
                stopCompanionWebRTC();
                liveVoice.resetLiveSession();
                setActiveId(null);
              }}
            >
              Back to Setup &amp; History
            </Button>
          )}
        </div>

        {(errorMsg || permissionError || deviceNotice || mediaNotice || liveVoice.error) && (
          <div
            role="alert"
            className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-sm text-[#92400E]"
          >
            {errorMsg || permissionError || deviceNotice || mediaNotice || liveVoice.error}
          </div>
        )}

        {/* EXAVYA LIVE VOICE (BYOK WEBRTC) STUDIO */}
        {isLiveVoiceActive && (
          <div className="rounded-2xl border border-[#DBEAFE] bg-gradient-to-b from-[#F8FAFC] to-white shadow-sm overflow-hidden flex flex-col lg:h-[calc(100dvh-10.5rem)] lg:min-h-[520px]">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#1877F2]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>EXAVYA Live Voice</span>
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    gazeMonitor.warningCount > 0
                      ? "bg-[#FEF2F2] text-[#B91C1C]"
                      : "bg-[#ECFDF5] text-[#065F46]"
                  }`}
                >
                  Camera &amp; Gaze Warnings: {gazeMonitor.warningCount}/{gazeMonitor.maxWarnings}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 font-mono text-xs font-semibold text-[#172B4D] whitespace-nowrap">
                  <Clock className="h-3.5 w-3.5 text-[#1877F2]" aria-hidden="true" />
                  <span>
                    {formatTime(Math.max(0, liveVoice.maxSessionSeconds - liveVoice.elapsedSeconds))}{" "}
                    left
                  </span>
                </span>
              </div>
            </div>

            {gazeMonitor.latestAlert && (
              <div
                role="alert"
                className="mx-5 mt-4 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2.5 text-xs font-semibold text-[#991B1B]"
              >
                {gazeMonitor.latestAlert}
              </div>
            )}

            {(liveVoice.audioBlocked || liveVoice.sessionInterrupted) && (
              <div
                role="status"
                className="mx-4 sm:mx-5 mt-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2.5"
              >
                <span className="flex-1 min-w-[180px]">
                  {liveVoice.sessionInterrupted && liveVoice.interruptReason
                    ? liveVoice.interruptReason
                    : "Tap Enable Audio so you can hear EXAVYA AI on this device."}
                </span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {liveVoice.audioBlocked && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="max-md:min-h-[44px]"
                      onClick={liveVoice.unlockAudio}
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Resume Audio</span>
                    </Button>
                  )}
                  {liveVoice.sessionInterrupted && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="max-md:min-h-[44px]"
                      onClick={liveVoice.dismissInterrupt}
                    >
                      Dismiss
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="exavya-studio-orb-stage shrink-0 px-5 py-3.5 flex flex-col items-center text-center border-b border-[#E2E8F0] bg-[radial-gradient(circle_at_top,_rgba(24,119,242,0.06),_transparent_65%)]">
              <div className="exavya-studio-orb">
                <LiveOrb
                  variant="exavya"
                  state={
                    liveVoice.state === "SPEAKING"
                      ? "speaking"
                      : liveVoice.state === "LISTENING"
                        ? "listening"
                        : "thinking"
                  }
                  audioLevel={liveVoice.state === "SPEAKING" ? 0.65 : liveVoice.state === "LISTENING" ? 0.35 : 0.15}
                  size={140}
                />
              </div>
              <div className="mt-1 text-xs font-bold tracking-[0.22em] text-[#172B4D] uppercase">
                EXAVYA AI
              </div>
              <div
                aria-live="polite"
                className="mt-1.5 inline-flex items-center gap-2 rounded-full bg-white/75 backdrop-blur-md border border-[#BFDBFE]/80 shadow-[0_6px_20px_rgba(24,119,242,0.10)] px-4 py-1 text-xs font-medium text-[#172B4D]"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    liveVoice.state === "SPEAKING"
                      ? "bg-[#1877F2] animate-pulse"
                      : liveVoice.state === "LISTENING"
                        ? "bg-[#14B8A6] animate-pulse"
                        : "bg-[#F59E0B] animate-pulse"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {liveVoice.state === "CONNECTING"
                    ? "Connecting EXAVYA Live..."
                    : liveVoice.state === "SPEAKING"
                      ? "AI is speaking..."
                      : liveVoice.state === "COMPLETING"
                        ? "Saving & sending to Staff Portal..."
                        : "Listening to your answer — look straight at camera"}
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto lg:overflow-hidden">
              <CandidateCameraPreview
                mode={mode}
                phoneConnected={phoneConnected}
                camActive={camActive}
                camDenied={camDenied}
                videoRef={videoRef}
                onPairPhone={() => void startPhoneCameraPairing()}
                onRetryCamera={() => {
                  setCamDenied(false);
                  setMode("laptop");
                }}
              />

              <div className="lg:col-span-7 rounded-2xl border border-[#E2E8F0] bg-white p-4 flex flex-col min-h-0 overflow-hidden">
                <div className="flex items-center justify-between gap-2 pb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
                    Live Conversation Transcript
                  </div>
                  <button
                    type="button"
                    aria-expanded={transcriptOpenMobile}
                    onClick={() => setTranscriptOpenMobile((v) => !v)}
                    className="md:hidden inline-flex min-h-[44px] items-center rounded-lg border border-[#E2E8F0] px-3 text-xs font-medium text-[#1877F2] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    {transcriptOpenMobile ? "Hide Transcript" : `Show Transcript (${liveVoice.turns.length})`}
                  </button>
                </div>

                <div
                  className={`flex-1 min-h-0 space-y-2.5 overflow-y-auto pr-1 ${
                    transcriptOpenMobile ? "max-md:max-h-[42vh]" : "max-md:hidden"
                  }`}
                >
                  {liveVoice.turns.length === 0 ? (
                    <p className="text-xs text-[#5F6368]">
                      EXAVYA AI is greeting you. Speak naturally once you hear the prompt.
                    </p>
                  ) : (
                    liveVoice.turns.map((turn, idx) => (
                      <div
                        key={`${turn.id}-${idx}`}
                        className={`rounded-xl px-3 py-2 text-xs ${
                          turn.speaker === "model"
                            ? "bg-[#EFF6FF] text-[#172B4D]"
                            : "bg-[#F0FDFA] text-[#134E4A]"
                        }`}
                      >
                        <span className="font-semibold uppercase tracking-wide mr-1.5">
                          {turn.speaker === "model" ? "EXAVYA AI:" : "You:"}
                        </span>
                        <span>{turn.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="mt-4 pt-3 pb-[max(0px,env(safe-area-inset-bottom))] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="max-md:min-h-[44px]"
                    onClick={liveVoice.toggleMute}
                    disabled={liveVoice.state === "COMPLETING"}
                  >
                    {liveVoice.muted ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unmute Mic</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mute Mic</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="max-md:min-h-[44px]"
                    onClick={() => void liveVoice.finishSession("COMPLETED", gazeMonitor.warnings)}
                    disabled={liveVoice.state === "COMPLETING"}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {liveVoice.state === "COMPLETING"
                        ? "Submitting to Staff Portal..."
                        : "Finish & Send to Staff"}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 10A: LIVE CONVERSATIONAL STUDIO */}
        {!isLiveVoiceActive && detail && detail.status === "IN_PROGRESS" && currentQuestion && (
          <div className="rounded-2xl border border-[#DBEAFE] bg-gradient-to-b from-[#F8FAFC] to-white shadow-sm overflow-hidden flex flex-col lg:h-[calc(100dvh-10.5rem)] lg:min-h-[540px]">
            {/* Top Studio Bar */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#1877F2]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Question {currentQuestion.sequence_number} of 8</span>
                </span>
                {currentQuestion.difficulty_level && (
                  <span className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-semibold uppercase text-[#475569]">
                    {currentQuestion.difficulty_level}
                  </span>
                )}
                <span className="text-xs font-medium text-[#5F6368] hidden sm:inline">
                  · {detail.discipline}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                    wsState === "connected"
                      ? "bg-[#F0FDFA] text-[#0F766E]"
                      : "bg-[#FEF3C7] text-[#92400E]"
                  }`}
                >
                  {wsState === "connected" ? (
                    <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{wsState === "connected" ? "Live Stream" : "Reconnecting"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 font-mono text-xs font-semibold text-[#172B4D] whitespace-nowrap">
                  <Clock className="h-3.5 w-3.5 text-[#1877F2]" aria-hidden="true" />
                  <InterviewElapsedTimer
                    active={Boolean(detail && detail.status === "IN_PROGRESS")}
                    sessionKey={detail?.id}
                  />
                </span>
              </div>
            </div>

            {/* Central Stage: WebGPU Bloop Orb + EXAVYA AI + Liquid-Glass Status Capsule */}
            <div className="exavya-studio-orb-stage shrink-0 px-5 py-3 flex flex-col items-center text-center border-b border-[#E2E8F0] bg-[radial-gradient(circle_at_top,_rgba(24,119,242,0.06),_transparent_65%)]">
              <div className="exavya-studio-orb relative flex items-center justify-center">
                <LiveOrb variant="exavya" state={studioState} audioLevel={orbAudioLevel} size={136} />
              </div>

              <div className="mt-1 text-xs font-bold tracking-[0.22em] text-[#172B4D] uppercase">
                EXAVYA AI
              </div>

              {/* Liquid-glass status capsule */}
              <div
                aria-live="polite"
                className="mt-1.5 inline-flex items-center gap-2 rounded-full bg-white/75 backdrop-blur-md border border-[#BFDBFE]/80 shadow-[0_6px_20px_rgba(24,119,242,0.10)] px-4 py-1 text-xs font-medium text-[#172B4D]"
              >
                <span className={`h-2 w-2 rounded-full ${statusDotClass}`} aria-hidden="true" />
                <span>{stateLabel}</span>
              </div>

              {/* Audio-synchronized 12-bar waveform */}
              <div
                className="flex items-center justify-center gap-1.5 h-7 mt-3 mb-2"
                aria-label="Audio waveform"
              >
                {activeBars.map((val, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${val}%` }}
                    className={`w-1.5 rounded-full transition-all duration-100 ${
                      isListening
                        ? "bg-[#14B8A6]"
                        : isSpeaking
                          ? "bg-[#1877F2]"
                          : "bg-[#CBD5E1]"
                    }`}
                  />
                ))}
              </div>

              <p
                aria-live="polite"
                className="max-w-3xl mt-1 text-lg sm:text-xl font-medium text-[#172B4D] leading-relaxed"
              >
                {currentQuestion.question_text}
              </p>
            </div>

            {/* Secondary Split: Candidate Camera PiP + Live Editable Transcript */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto">
              <CandidateCameraPreview
                mode={mode}
                phoneConnected={phoneConnected}
                camActive={camActive}
                camDenied={camDenied}
                videoRef={videoRef}
                onPairPhone={() => void startPhoneCameraPairing()}
                onRetryCamera={() => {
                  setCamDenied(false);
                  setMode("laptop");
                }}
              />

              <InterviewTranscript
                micStatusLabel={
                  permissionError ? "Denied" : activeAudioStreamRef.current ? "Granted" : "Ready"
                }
                isListening={isListening}
                assistantNotice={assistantNotice}
                questionSequence={currentQuestion.sequence_number}
                transcriptInput={transcriptInput}
                onTranscriptChange={setTranscriptInput}
                isSubmitting={answerMutation.isPending}
                onSubmit={() =>
                  answerMutation.mutate({
                    questionId: currentQuestion.id,
                    text: transcriptInput.trim(),
                  })
                }
                onPass={() =>
                  answerMutation.mutate({
                    questionId: currentQuestion.id,
                    text: "pass",
                  })
                }
              />
            </div>

            {/* Fixed, Responsive Studio Dock */}
            <div className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Microphone device"
                  value={selectedMicId}
                  onChange={(e) => void handleMicChange(e.target.value)}
                  className="max-w-[190px] max-md:min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-2 text-base md:text-xs text-[#172B4D]"
                >
                  {audioInputs.length === 0 ? (
                    <option value="">Default Microphone</option>
                  ) : (
                    audioInputs.map((m) => (
                      <option key={m.deviceId} value={m.deviceId}>
                        {m.label}
                      </option>
                    ))
                  )}
                </select>

                <select
                  aria-label="Interview camera mode"
                  value={mode}
                  onChange={(e) => {
                    const next = e.target.value as InterviewMode;
                    setMode(next);
                    if (next === "phone_camera") {
                      void startPhoneCameraPairing();
                    } else {
                      stopCompanionWebRTC();
                      setQrOpen(false);
                    }
                  }}
                  className="max-md:min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-2 text-base md:text-xs text-[#172B4D]"
                >
                  <option value="laptop">Laptop Mode</option>
                  <option value="phone_camera">Phone Camera Mode (QR)</option>
                  <option value="mobile">Mobile Mode</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant={isListening ? "primary" : "secondary"}
                  size="sm"
                  className={`whitespace-nowrap shrink-0 transition-all ${
                    !isListening && readyToSpeak
                      ? "animate-pulse ring-2 ring-[#14B8A6] border-[#14B8A6] text-[#0F766E] shadow-[0_0_16px_rgba(20,184,166,0.35)]"
                      : ""
                  }`}
                  onClick={() => void toggleSpeechRecognition()}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-4 w-4" aria-hidden="true" />
                      <span>Stop Listening</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>{readyToSpeak ? "Speak Now" : "Speak Answer"}</span>
                    </>
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => setAutoListen((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    autoListen
                      ? "border-[#14B8A6] bg-[#ECFDF5] text-[#065F46]"
                      : "border-[#CBD5E1] bg-white text-[#5B6779] hover:text-[#172B4D]"
                  }`}
                  title="Automatically start listening after AI finishes speaking"
                >
                  {autoListen ? "Auto-Listen: ON" : "Auto-Listen: OFF"}
                </button>

                <div
                  className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-[11px]"
                  role="group"
                  aria-label="Speech language"
                >
                  <button
                    type="button"
                    onClick={() => setLanguage("en-IN")}
                    className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                      language === "en-IN" ? "bg-[#1877F2] text-white" : "text-[#5B6779]"
                    }`}
                  >
                    EN / Hinglish
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage("hi-IN")}
                    className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                      language === "hi-IN" ? "bg-[#1877F2] text-white" : "text-[#5B6779]"
                    }`}
                  >
                    हिंदी
                  </button>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => void toggleMicTest()}
                >
                  <Mic className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
                  <span>{isTestingMic ? `Mic Level ${rmsLevel}%` : "Test Microphone"}</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap shrink-0"
                  onClick={() =>
                    void playQuestionVoice(
                      currentQuestion.question_text,
                      currentQuestion.audio_url,
                      detail.language,
                    )
                  }
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  <span>Replay Question</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap shrink-0"
                  disabled={completeMutation.isPending}
                  onClick={() => completeMutation.mutate()}
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop &amp; Finish</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* QR PAIRING MODAL FOR PHONE CAMERA MODE (Lazy-loaded) */}
        {qrOpen && qrUrl && (
          <Suspense fallback={null}>
            <InterviewCompanionModal
              qrUrl={qrUrl}
              onClose={() => setQrOpen(false)}
              onRegenerate={() => void startPhoneCameraPairing()}
            />
          </Suspense>
        )}

        {/* LOADING / ERROR STATE FOR SELECTED INTERVIEW */}
        {activeId && !detail && detailQuery.isLoading && (
          <Card className="p-6 text-sm text-[#5F6368]">
            Loading interview session details...
          </Card>
        )}
        {activeId && !detail && detailQuery.isError && (
          <Card className="p-6 space-y-3 border-[#FECACA] bg-[#FEF2F2]">
            <h2 className="text-base font-semibold text-[#991B1B]">
              Unable to load selected interview
            </h2>
            <p className="text-xs text-[#991B1B]">
              {detailQuery.error instanceof Error
                ? detailQuery.error.message
                : "The selected interview session could not be loaded."}
            </p>
            <Button variant="secondary" size="sm" onClick={() => setActiveId(null)}>
              Back to Setup &amp; History
            </Button>
          </Card>
        )}

        {/* READY / CREATED / UNSTARTED ACTIVE SESSION VIEW */}
        {detail &&
          (detail.status === "READY" ||
            detail.status === "CREATED" ||
            detail.status === "RESUME_PROCESSING" ||
            detail.status === "PROCESSING") && (
            <Card className="p-6 space-y-4 border-[#BFDBFE] bg-[#F5F8FF]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DBEAFE] pb-4">
                <div>
                  <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1877F2]">
                    {detail.status}
                  </span>
                  <h2 className="mt-1.5 text-lg font-semibold text-[#172B4D]">
                    {detail.role_title || detail.discipline}
                  </h2>
                  <p className="text-xs text-[#5F6368]">
                    {detail.discipline} · {detail.language} · Created{" "}
                    {new Date(detail.created_at).toLocaleDateString()} · {detail.questions.length}{" "}
                    questions recorded
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {detail.status === "READY" && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={resumeReadyMutation.isPending}
                      onClick={() => resumeReadyMutation.mutate(detail.id)}
                    >
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {resumeReadyMutation.isPending ? "Starting..." : "Resume Session"}
                      </span>
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={cancelStuckMutation.isPending}
                    onClick={() => {
                      cancelStuckMutation.mutate(detail.id, {
                        onSuccess: () => setActiveId(null),
                      });
                    }}
                  >
                    {cancelStuckMutation.isPending ? "Cancelling..." : "Cancel Session"}
                  </Button>
                </div>
              </div>
              <p className="text-sm text-[#475569]">
                {detail.status === "READY"
                  ? "This interview is prepared and has not started yet. Click Resume Session to begin Question 1, or Cancel Session to discard it and start fresh."
                  : detail.status === "PROCESSING"
                    ? "Your interview is currently being processed. Please refresh shortly."
                    : "This interview session is still being set up. Cancel it if you want to start a new session."}
              </p>
            </Card>
          )}

        {/* COMPLETED / PUBLISHED / CANCELLED / FAILED VIEW */}
        {detail &&
          (detail.status === "AI_REVIEW_READY" ||
            detail.status === "STAFF_REVIEW" ||
            detail.status === "PUBLISHED" ||
            detail.status === "CANCELLED" ||
            detail.status === "FAILED") && (
            <Card className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 text-[#14B8A6]" aria-hidden="true" />
                  <div>
                    <h2 className="text-lg font-semibold text-[#202124]">
                      {detail.status === "PUBLISHED"
                        ? "Interview Result Published"
                        : detail.status === "CANCELLED"
                          ? "Interview Cancelled"
                          : detail.status === "FAILED"
                            ? "Interview Processing Failed"
                            : detail.questions.length === 0
                              ? "Session Ended Without Recorded Questions"
                              : "Interview Completed — Pending Staff Review"}
                    </h2>
                    <p className="text-xs text-[#5F6368]">
                      {detail.role_title ? `${detail.role_title} · ` : ""}
                      {detail.discipline} · {detail.questions.length} questions recorded
                    </p>
                  </div>
                </div>
              {detail.status === "PUBLISHED" && detail.final_score !== null && (
                <div className="rounded-2xl bg-[#E8F0FE] px-4 py-2 text-right">
                  <div className="text-[11px] font-semibold uppercase text-[#1877F2]">
                    Final Score ({detail.staff_decision})
                  </div>
                  <div className="text-2xl font-bold text-[#172B4D]">
                    {detail.final_score} / 10
                  </div>
                </div>
              )}
            </div>

            {detail.status === "PUBLISHED" ? (
              <div className="space-y-4">
                {detail.staff_feedback && (
                  <div className="rounded-xl border border-[#BFDBFE] bg-[#E8F0FE]/50 p-4 text-sm text-[#172B4D]">
                    <strong>Staff Note:</strong> {detail.staff_feedback}
                  </div>
                )}
                {detail.ai_report && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-[#E2E8F0] p-4">
                      <h3 className="text-xs font-semibold uppercase text-[#1877F2]">Strengths</h3>
                      <ul className="mt-2 list-disc list-inside text-sm text-[#202124] space-y-1">
                        {detail.ai_report.strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] p-4">
                      <h3 className="text-xs font-semibold uppercase text-[#5F6368]">
                        Growth Suggestions
                      </h3>
                      <ul className="mt-2 list-disc list-inside text-sm text-[#202124] space-y-1">
                        {detail.ai_report.gaps.map((g) => (
                          <li key={g}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#5F6368]">
                {detail.error_message
                  ? detail.error_message
                  : "Thank you for completing your AI Interview! Your responses are saved securely and will be reviewed by faculty/staff before your final scorecard is published."}
              </p>
            )}
          </Card>
        )}

        {/* Post-interview feedback (ONLY for genuinely finished interviews, never cancelled/live) */}
        {detail &&
          (detail.status === "AI_REVIEW_READY" ||
            detail.status === "STAFF_REVIEW" ||
            detail.status === "PUBLISHED") && (
            <FeedbackCard targetType="INTERVIEW" targetId={detail.id} />
          )}

        {/* SETUP, PRE-FLIGHT DEVICE CHECK & HISTORY */}
        {!activeId && !isLiveVoiceActive && (() => {
          const apiKeyValid = voiceEngine !== "live_byok" || geminiApiKey.trim().length >= 10;

          const voiceKeyBlock = (
            <div className="rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#172B4D]">
                  EXAVYA Live Voice (Real-Time WebRTC)
                </span>
                <span className="inline-flex items-center rounded-full bg-[#1877F2] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  Active
                </span>
              </div>

              {voiceEngine === "live_byok" && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#172B4D]">
                    Your Live Voice API Key (5-Min Ephemeral Session · Never Saved)
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="Paste your API key (AIza...)"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                  />
                  <p className="text-[11px] text-[#5F6368]">
                    Used once in-memory to open a 5-minute WebRTC voice session. Never stored in
                    the database or browser storage. Auto-submits to Staff Portal at 05:00.
                  </p>
                </div>
              )}
            </div>
          );

          const langRoleBlock = (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#5F6368] mb-1.5">
                    Voice &amp; Captions Language
                  </label>
                  {voiceEngine === "live_byok" ? (
                    <select
                      value={liveLanguage}
                      onChange={(e) => setLiveLanguage(e.target.value as LiveVoiceLanguage)}
                      className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                    >
                      <option value="hinglish">Hinglish (Natural Mix)</option>
                      <option value="en-IN">English (India)</option>
                      <option value="hi-IN">Hindi (हिन्दी)</option>
                    </select>
                  ) : (
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as InterviewLanguage)}
                      className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                    >
                      <option value="en-IN">English (India) · Hinglish Auto</option>
                      <option value="hi-IN">Hindi / Hinglish (हिन्दी)</option>
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5F6368] mb-1.5">
                    Discipline / Field
                  </label>
                  <select
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                  >
                    {DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#5F6368] mb-1.5">
                    Target Role (Optional)
                  </label>
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Data Science Intern, Finance Analyst"
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3.5 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5F6368] mb-1.5">
                    Interview Device Mode
                  </label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as InterviewMode)}
                    className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-base md:text-sm text-[#202124] max-md:min-h-[44px]"
                  >
                    <option value="laptop">Laptop Mode (Cam + Mic)</option>
                    <option value="phone_camera">Phone Camera Mode (QR + Laptop Mic)</option>
                    <option value="mobile">Mobile Interview Mode</option>
                  </select>
                </div>
              </div>
            </div>
          );

          const deviceCheckBlock = (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#172B4D]">
                  Microphone &amp; Camera Check
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap shrink-0"
                  onClick={() => void toggleMicTest()}
                >
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isTestingMic ? "Stop Mic Test" : "Test Microphone"}</span>
                </Button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <select
                  aria-label="Select microphone"
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  className="w-full max-md:min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-xs text-[#172B4D]"
                >
                  {audioInputs.length === 0 ? (
                    <option value="">Default Microphone</option>
                  ) : (
                    audioInputs.map((m) => (
                      <option key={m.deviceId} value={m.deviceId}>
                        {m.label}
                      </option>
                    ))
                  )}
                </select>

                <select
                  aria-label="Select camera"
                  value={selectedCamId}
                  onChange={(e) => setSelectedCamId(e.target.value)}
                  className="w-full max-md:min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-base md:text-xs text-[#172B4D]"
                >
                  {videoInputs.length === 0 ? (
                    <option value="">Default Camera</option>
                  ) : (
                    videoInputs.map((c) => (
                      <option key={c.deviceId} value={c.deviceId}>
                        {c.label}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      phoneConnected
                        ? "bg-[#ECFDF5] text-[#065F46]"
                        : mode === "phone_camera"
                          ? qrOpen
                            ? "bg-[#E8F0FE] text-[#1877F2]"
                            : "bg-[#F0FDFA] text-[#0F766E]"
                          : camActive
                            ? "bg-[#ECFDF5] text-[#065F46]"
                            : "bg-[#FFFBEB] text-[#92400E]"
                    }`}
                  >
                    <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {mode === "phone_camera"
                        ? phoneConnected
                          ? "Phone Camera Connected"
                          : qrOpen
                            ? "Phone Camera Pairing (QR Active)"
                            : "Phone Camera (QR) Ready — Scan Before Start"
                        : camActive
                          ? "Laptop Camera Ready"
                          : "Camera Not Checked Yet"}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => {
                      setMode("laptop");
                      void testLaptopCamera();
                    }}
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{camActive ? "Camera Verified" : "Enable Laptop Camera"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant={mode === "phone_camera" ? "primary" : "secondary"}
                    size="sm"
                    className="whitespace-nowrap"
                    disabled={qrStarting}
                    onClick={() => {
                      setMode("phone_camera");
                      void startPhoneCameraPairing();
                    }}
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {qrStarting
                        ? "Preparing QR..."
                        : mode === "phone_camera"
                          ? phoneConnected
                            ? "Phone Connected (Re-pair)"
                            : qrOpen
                              ? "QR Active"
                              : "Show Phone QR"
                          : "Use Phone Camera (QR)"}
                    </span>
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#5F6368]">
                  <span>Mic Input Level (RMS)</span>
                  <span
                    className={`font-semibold ${
                      isTestingMic || activeAudioStreamRef.current
                        ? "text-[#0F766E]"
                        : permissionError
                          ? "text-[#C5221F]"
                          : "text-[#5F6368]"
                    }`}
                  >
                    {permissionError
                      ? "Denied"
                      : isTestingMic
                        ? `Listening · ${rmsLevel}%`
                        : activeAudioStreamRef.current
                          ? `Ready · ${rmsLevel}%`
                          : "Idle"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, rmsLevel / 100))})`,
                    }}
                    className="h-full w-full origin-left bg-[#14B8A6] transition-transform duration-100 will-change-transform"
                  />
                </div>
              </div>
            </div>
          );

          const resumeBlock = (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between mb-1.5 gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <label className="text-xs font-semibold text-[#5F6368]">
                    Resume Summary / Skills (Optional)
                  </label>
                  {resumeStatus !== "NONE" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                        resumeStatus === "ANALYSED"
                          ? "bg-[#E6F4EA] text-[#137333]"
                          : resumeStatus === "FAILED"
                            ? "bg-[#FCE8E6] text-[#C5221F]"
                            : "bg-[#E8F0FE] text-[#1877F2]"
                      }`}
                    >
                      {resumeStatus === "ANALYSED"
                        ? "Analysed"
                        : resumeStatus === "FAILED"
                          ? "Failed"
                          : resumeStatus === "PROCESSING"
                            ? "Processing"
                            : "Uploaded"}
                    </span>
                  )}
                </div>
                <label className="relative inline-flex items-center gap-1.5 text-xs font-medium text-[#1877F2] cursor-pointer hover:underline max-w-full min-w-0">
                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {resumeFilename ?? "Upload .txt/.md/.pdf/.docx resume"}
                  </span>
                  <input
                    type="file"
                    accept=".txt,.md,.pdf,.docx"
                    onChange={handleResumeFile}
                    className="sr-only"
                  />
                </label>
              </div>
              {uploadProgress !== null && (
                <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E8F0FE]">
                  <div
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, uploadProgress / 100))})`,
                    }}
                    className="h-full w-full origin-left bg-[#1877F2] transition-transform duration-200 will-change-transform"
                  />
                </div>
              )}
              {resumeStatus === "ANALYSED" && resumeProfile && (
                <div className="mb-2 rounded-xl border border-[#CEEAD6] bg-[#F6FEF9] p-3 text-xs text-[#172B4D] space-y-1.5 min-w-0 break-words overflow-hidden">
                  {resumeProfile.skills.length > 0 && (
                    <div className="min-w-0">
                      <span className="font-semibold">Verified Skills: </span>
                      <span className="break-words">{resumeProfile.skills.join(", ")}</span>
                    </div>
                  )}
                  {resumeProfile.projects.length > 0 && (
                    <div className="min-w-0">
                      <span className="font-semibold">Projects: </span>
                      <span className="break-words">{resumeProfile.projects.join(" | ")}</span>
                    </div>
                  )}
                </div>
              )}
              {resumeStatus === "FAILED" && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FAD2CF] bg-[#FEF7F6] p-2.5 text-xs text-[#C5221F] break-words">
                  <span className="min-w-0 flex-1">
                    {resumeError ?? "Could not extract text from this resume."}
                  </span>
                  <button
                    type="button"
                    onClick={handleContinueWithoutResume}
                    className="rounded-lg border border-[#C5221F]/30 bg-white px-2.5 py-1 font-medium text-[#C5221F] hover:bg-[#FCE8E6] cursor-pointer shrink-0"
                  >
                    Continue without resume
                  </button>
                </div>
              )}
              <textarea
                rows={3}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste key skills or projects (e.g. Python, NumPy, Pandas, Matplotlib, SQL)..."
                className="w-full rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3 text-sm text-[#202124]"
              />
            </div>
          );

          const consentLabel = (
            <label className="flex items-start gap-2.5 rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] p-3.5 text-xs text-[#172B4D] cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#DADCE0] accent-[#1877F2]"
              />
              <span>
                I consent to voice transcription for this interview. Camera preview remains local in
                my browser, and AI scores are advisory only pending staff review.
              </span>
            </label>
          );

          const startInterviewButton = (
            <Button
              variant="primary"
              size="md"
              className="w-full sm:w-auto whitespace-nowrap shrink-0"
              disabled={!consentAccepted || startMutation.isPending || !apiKeyValid}
              onClick={async () => {
                if (mode === "laptop" && !camActive) {
                  await testLaptopCamera();
                }
                startMutation.mutate();
              }}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>{startMutation.isPending ? "Preparing..." : "Start AI Interview"}</span>
            </Button>
          );

          const activeLangLabel =
            voiceEngine === "live_byok"
              ? liveLanguage === "hinglish"
                ? "Hinglish"
                : liveLanguage === "hi-IN"
                  ? "Hindi"
                  : "English (IN)"
              : language === "hi-IN"
                ? "Hindi / Hinglish"
                : "English (IN)";

          const interviewSteps: GuidedWizardStep[] = [
            {
              id: "language-role",
              label: "Language & Role",
              title: "Choose Language & Target Role",
              description:
                "Pick English, Hindi, or natural Hinglish along with your discipline and device preference.",
              illustration: (
                <LanguageRolePreview
                  languageLabel={activeLangLabel}
                  discipline={discipline}
                  roleTitle={roleTitle}
                />
              ),
              content: langRoleBlock,
            },
            {
              id: "voice-key",
              label: "Voice Key",
              title: "Connect Your Live Voice Key",
              description:
                "Used only in-memory for a single 5-minute WebRTC session. Never stored anywhere.",
              illustration: <VoiceKeyPreview hasKey={apiKeyValid} />,
              canProceed: apiKeyValid,
              hint: apiKeyValid ? "Key ready" : "Paste your key to continue",
              content: voiceKeyBlock,
            },
            {
              id: "resume",
              label: "Resume",
              title: "Add Your Resume (Optional)",
              description:
                "Upload a PDF/DOCX or paste skills so EXAVYA asks focused questions grounded in your actual work.",
              illustration: (
                <ResumeChipsPreview
                  filename={resumeFilename}
                  skills={resumeProfile?.skills ?? []}
                />
              ),
              hint: "Optional step",
              content: resumeBlock,
            },
            {
              id: "device-check",
              label: "Audio & Camera",
              title: "Check Microphone & Camera",
              description:
                "Test your mic RMS level and choose laptop webcam or Phone Camera (QR) before entering the studio.",
              illustration: (
                <AudioCheckPreview
                  rmsLevel={rmsLevel}
                  isTestingMic={isTestingMic}
                  camActive={camActive}
                  phoneMode={mode === "phone_camera"}
                  phoneConnected={phoneConnected}
                />
              ),
              content: deviceCheckBlock,
            },
            {
              id: "go-live",
              label: "Start Studio",
              title: "Ready for Your AI Interview",
              description:
                "Accept consent below to enter the studio. Your responses are saved securely for staff review.",
              illustration: (
                <MeetOrbPreview ready={consentAccepted && apiKeyValid} languageLabel={activeLangLabel} />
              ),
              hint: consentAccepted ? "Ready to launch" : "Accept consent to enable Start",
              content: consentLabel,
            },
          ];

          return (
            <div className="mx-auto w-full max-w-2xl">
              <Card className="min-w-0 p-4 sm:p-6 space-y-5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#172B4D]">Start a New AI Interview</h2>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F8FF] border border-[#DBEAFE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1877F2]">
                      {voiceEngine === "live_byok" ? "Live Voice (BYOK)" : "Standard Mode"}
                    </span>
                    <Link
                      to="/candidate/interview-history"
                      className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5B6779] hover:border-[#1877F2]/40 hover:text-[#1877F2] transition-colors"
                    >
                      History
                    </Link>
                  </div>
                </div>

                {existingActiveInterview &&
                  existingActiveInterview.id !== prePairedInterviewId && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-semibold">
                        Active interview session already exists ({existingActiveInterview.status})
                      </p>
                      <p className="text-[11px]">
                        Resume it or cancel it below before starting a new interview (prevents 409
                        Conflict).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(existingActiveInterview.status === "IN_PROGRESS" ||
                        existingActiveInterview.status === "READY") && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setActiveId(existingActiveInterview.id)}
                        >
                          Resume Session
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={cancelStuckMutation.isPending}
                        onClick={() => cancelStuckMutation.mutate(existingActiveInterview.id)}
                      >
                        {cancelStuckMutation.isPending ? "Cancelling..." : "Cancel & Start New"}
                      </Button>
                    </div>
                  </div>
                )}

                <GuidedSetupWizard
                  steps={interviewSteps}
                  activeIndex={setupStep}
                  onIndexChange={setSetupStep}
                  finalAction={startInterviewButton}
                />
              </Card>

          </div>
          );
        })()}
      </div>
    </PortalLayout>
  );
}

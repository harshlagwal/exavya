import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError } from "../../lib/api/client";
import {
  createGeminiLiveSession,
  GEMINI_LIVE_GREETINGS,
  type GeminiLiveLanguage,
  type GeminiLiveSessionState,
  type GeminiTranscriptEntry,
} from "./geminiLiveService";

interface GeminiLiveDeps {
  initialMaxSessionSeconds?: number;
  initialModelName?: string;
  createSessionFn?: typeof createGeminiLiveSession;
  createClientFn?: (authToken: string) => GoogleGenAI;
  createTransportFn?: (options: {
    mediaStream: MediaStream;
    audioElement: HTMLAudioElement;
  }) => InteractionWebRTCTransport;
}

function classifyMediaError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : "";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || /not found|no device/i.test(msg)) {
    return "No microphone device was found. Connect a microphone and retry.";
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || /permission|denied/i.test(msg)) {
    return "Microphone permission denied. Allow microphone access in your browser and retry.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your microphone is busy or unavailable in another application.";
  }
  return "Microphone permission denied or unavailable.";
}

function formatApiError(err: unknown): string {
  if (err instanceof ApiClientError) {
    const reqSuffix = err.requestId ? ` (Ref: ${err.requestId})` : "";
    return `${err.message}${reqSuffix}`;
  }
  return err instanceof Error ? err.message : "Failed to create Gemini Live session.";
}

export function useGeminiLiveSession(deps: GeminiLiveDeps = {}) {
  const {
    initialMaxSessionSeconds = 600,
    initialModelName = "gemini-live-1",
    createSessionFn = createGeminiLiveSession,
    createClientFn = (authToken) => new GoogleGenAI({ apiKey: authToken, apiVersion: "v1beta" }),
    createTransportFn = (opts) => new InteractionWebRTCTransport(opts),
  } = deps;

  const [state, setState] = useState<GeminiLiveSessionState>("IDLE");
  const [language, setLanguage] = useState<GeminiLiveLanguage>("en-IN");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [transcripts, setTranscripts] = useState<GeminiTranscriptEntry[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxSessionSeconds, setMaxSessionSeconds] = useState(initialMaxSessionSeconds);
  const [modelName, setModelName] = useState(initialModelName);

  const streamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const transportRef = useRef<InteractionWebRTCTransport | null>(null);
  const connectionRef = useRef<{
    complete?: () => Promise<void>;
    cancel?: () => Promise<void>;
    send?: (input: string) => void | Promise<void>;
    receive?: () => AsyncGenerator<Record<string, unknown>>;
  } | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const sessionGenRef = useRef(0);

  // Sync authoritative server-provided defaults before a session starts
  useEffect(() => {
    if (state === "IDLE" || state === "COMPLETED" || state === "EXPIRED" || state === "ERROR") {
      setMaxSessionSeconds(initialMaxSessionSeconds);
    }
  }, [initialMaxSessionSeconds, state]);

  useEffect(() => {
    if (state === "IDLE" || state === "COMPLETED" || state === "EXPIRED" || state === "ERROR") {
      setModelName(initialModelName);
    }
  }, [initialModelName, state]);

  const releaseResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (transportRef.current) {
      try {
        transportRef.current.close();
      } catch {
        // Ignore close error
      }
      transportRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.srcObject = null;
      audioElRef.current.remove();
      audioElRef.current = null;
    }
    connectionRef.current = null;
  }, []);

  const attemptAudioPlay = useCallback(async (el: HTMLAudioElement | null) => {
    if (!el || !el.srcObject) return;
    try {
      const p = el.play();
      if (p && typeof p.then === "function") {
        await p;
      }
      if (mountedRef.current) {
        setAudioPlaybackBlocked(false);
      }
    } catch {
      if (mountedRef.current) {
        setAudioPlaybackBlocked(true);
      }
    }
  }, []);

  const resumeAudioPlayback = useCallback(async () => {
    await attemptAudioPlay(audioElRef.current);
  }, [attemptAudioPlay]);

  const upsertTranscript = useCallback(
    (id: string, role: "user" | "model", delta: string, isFinal: boolean) => {
      if (!delta && !isFinal) return;
      setTranscripts((prev) => {
        const idx = prev.findIndex((item) => item.id === id && item.role === role);
        if (idx === -1) {
          return [...prev, { id, role, text: delta, isFinal }];
        }
        const next = [...prev];
        const existing = next[idx];
        next[idx] = {
          ...existing,
          text: existing.text + delta,
          isFinal: isFinal || existing.isFinal,
        };
        return next;
      });
    },
    [],
  );

  const finishSession = useCallback(
    async (terminalState: "COMPLETED" | "EXPIRED") => {
      sessionGenRef.current += 1;
      startingRef.current = false;
      const conn = connectionRef.current;
      if (conn?.complete) {
        try {
          await conn.complete();
        } catch {
          // Ignore completion error on teardown
        }
      }
      releaseResources();
      setMuted(false);
      setAudioPlaybackBlocked(false);
      if (terminalState === "COMPLETED") {
        setTranscripts([]);
      }
      if (mountedRef.current) {
        setState(terminalState);
      }
    },
    [releaseResources],
  );

  const endSession = useCallback(async () => {
    await finishSession("COMPLETED");
  }, [finishSession]);

  useEffect(() => {
    mountedRef.current = true;
    const onBeforeUnload = () => releaseResources();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      mountedRef.current = false;
      sessionGenRef.current += 1;
      startingRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      const conn = connectionRef.current;
      if (conn?.complete) {
        void conn.complete().catch(() => undefined);
      }
      releaseResources();
    };
  }, [releaseResources]);

  const startSession = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    const myGen = sessionGenRef.current + 1;
    sessionGenRef.current = myGen;

    const isStale = () => !mountedRef.current || sessionGenRef.current !== myGen;

    // Clean up any leftover resources before retrying/starting
    releaseResources();
    setError(null);
    setAudioPlaybackBlocked(false);
    setTranscripts([]);
    setElapsedSeconds(0);
    setMuted(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      startingRef.current = false;
      setError("Browser microphone API is unavailable in this context.");
      setState("ERROR");
      return;
    }

    setState("REQUESTING_MICROPHONE");
    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (isStale()) {
        micStream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = micStream;
    } catch (mediaErr) {
      if (isStale()) return;
      startingRef.current = false;
      setError(classifyMediaError(mediaErr));
      setState("ERROR");
      return;
    }

    setState("CREATING_SESSION");
    let sessionResp;
    try {
      sessionResp = await createSessionFn(language);
      if (isStale()) {
        releaseResources();
        return;
      }
      if (!sessionResp.interaction_id || !sessionResp.auth_token) {
        throw new Error("Server returned an incomplete Gemini Live session response.");
      }
      setMaxSessionSeconds(sessionResp.max_session_seconds);
      setModelName(sessionResp.model);
    } catch (err) {
      if (isStale()) return;
      startingRef.current = false;
      releaseResources();
      setError(formatApiError(err));
      setState("ERROR");
      return;
    }

    setState("CONNECTING");
    try {
      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      audioEl.style.display = "none";
      document.body.appendChild(audioEl);
      audioElRef.current = audioEl;

      const transport = createTransportFn({ mediaStream: micStream, audioElement: audioEl });
      transportRef.current = transport;

      const ai = createClientFn(sessionResp.auth_token);
      const conn = (await (
        ai.interactions as unknown as {
          connect: (
            id: string,
            params: { transport: InteractionWebRTCTransport; api_version?: string },
          ) => Promise<{
            complete?: () => Promise<void>;
            cancel?: () => Promise<void>;
            send?: (input: string) => void | Promise<void>;
            receive?: () => AsyncGenerator<Record<string, unknown>>;
          }>;
        }
      ).connect(sessionResp.interaction_id, { transport, api_version: "v1beta" })) as {
        complete?: () => Promise<void>;
        cancel?: () => Promise<void>;
        send?: (input: string) => void | Promise<void>;
        receive?: () => AsyncGenerator<Record<string, unknown>>;
      };

      if (isStale()) {
        if (conn?.complete) {
          void conn.complete().catch(() => undefined);
        }
        releaseResources();
        return;
      }

      connectionRef.current = conn;
      startingRef.current = false;
      setState("LISTENING");

      const capSec = Math.max(1, sessionResp.max_session_seconds || initialMaxSessionSeconds);
      timerRef.current = window.setInterval(() => {
        if (isStale()) return;
        setElapsedSeconds((prev) => {
          const next = Math.min(capSec, prev + 1);
          if (next >= capSec) {
            void finishSession("EXPIRED");
          }
          return next;
        });
      }, 1000);

      if (audioElRef.current?.srcObject) {
        void attemptAudioPlay(audioElRef.current);
      }

      if (conn.send) {
        try {
          await conn.send(GEMINI_LIVE_GREETINGS[language]);
        } catch (sendErr) {
          if (!isStale()) {
            setError(
              sendErr instanceof Error
                ? `Connected, but failed to send greeting: ${sendErr.message}`
                : "Connected, but failed to send initial greeting.",
            );
          }
        }
      }

      if (conn.receive) {
        void (async () => {
          try {
            for await (const rawEv of conn.receive!()) {
              if (isStale()) break;
              const evType = String(rawEv.event_type || rawEv.type || "");
              const transcriptId = String(
                rawEv.transcript_id || rawEv.item_id || rawEv.id || "default",
              );

              const transcriptRole: "user" | "model" =
                rawEv.source === "input" || rawEv.source === "user" ? "user" : "model";

              if (evType === "output.transcript.start") {
                if (transcriptRole === "model") {
                  setState("SPEAKING");
                  if (audioElRef.current?.srcObject && audioElRef.current.paused) {
                    void attemptAudioPlay(audioElRef.current);
                  }
                }
                upsertTranscript(transcriptId, transcriptRole, String(rawEv.delta || ""), false);
              } else if (evType === "output.transcript.delta") {
                if (transcriptRole === "model") {
                  setState("SPEAKING");
                }
                upsertTranscript(
                  transcriptId,
                  transcriptRole,
                  String(rawEv.delta || rawEv.text || ""),
                  false,
                );
              } else if (evType === "output.transcript.stop") {
                upsertTranscript(
                  transcriptId,
                  transcriptRole,
                  String(rawEv.delta || rawEv.text || ""),
                  true,
                );
                if (transcriptRole === "model") {
                  setState("LISTENING");
                }
              } else if (
                evType === "input.transcript.start" ||
                evType === "input.transcript.delta"
              ) {
                upsertTranscript(
                  transcriptId,
                  "user",
                  String(rawEv.delta || rawEv.text || ""),
                  false,
                );
              } else if (evType === "input.transcript.stop") {
                upsertTranscript(
                  transcriptId,
                  "user",
                  String(rawEv.delta || rawEv.text || ""),
                  true,
                );
              } else if (evType === "output.interrupted") {
                setState("LISTENING");
              } else if (evType === "interaction.status_update") {
                const st = String(rawEv.status || "").toUpperCase();
                if (st.includes("THINK")) setState("THINKING");
                else if (st.includes("SPEAK")) setState("SPEAKING");
                else if (st.includes("LISTEN")) setState("LISTENING");
              } else if (evType === "interaction.requires_reconnection") {
                setState("RECONNECTING");
              } else if (evType === "interaction.completed") {
                await finishSession("COMPLETED");
                break;
              } else if (evType === "error") {
                setError(String(rawEv.message || "Gemini Live stream error."));
                releaseResources();
                setState("ERROR");
                break;
              }
            }
          } catch (streamErr) {
            if (!isStale()) {
              setError(
                streamErr instanceof Error
                  ? `Connection closed unexpectedly: ${streamErr.message}`
                  : "Live WebRTC stream disconnected.",
              );
              releaseResources();
              setState("ERROR");
            }
          }
        })();
      }
    } catch (connErr) {
      if (isStale()) return;
      startingRef.current = false;
      releaseResources();
      setError(
        connErr instanceof Error
          ? `WebRTC handshake failed: ${connErr.message}`
          : "Failed to connect WebRTC transport.",
      );
      setState("ERROR");
    }
  }, [
    attemptAudioPlay,
    createClientFn,
    createSessionFn,
    createTransportFn,
    finishSession,
    initialMaxSessionSeconds,
    language,
    releaseResources,
    upsertTranscript,
  ]);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    if (transportRef.current) {
      transportRef.current.setAudioEnabled(!nextMuted);
    }
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    setMuted(nextMuted);
  }, [muted]);

  const remainingSeconds = Math.max(0, maxSessionSeconds - elapsedSeconds);

  return {
    state,
    language,
    setLanguage,
    muted,
    error,
    audioPlaybackBlocked,
    resumeAudioPlayback,
    transcripts,
    elapsedSeconds,
    remainingSeconds,
    maxSessionSeconds,
    modelName,
    startSession,
    endSession,
    toggleMute,
  };
}

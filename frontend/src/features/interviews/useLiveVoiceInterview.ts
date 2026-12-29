import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import type {
  InterviewReport,
  LiveSessionResponse,
  LiveTranscriptTurn,
  LiveVoiceLanguage,
} from "./types";

export type LiveVoiceState =
  | "IDLE"
  | "CONNECTING"
  | "LISTENING"
  | "SPEAKING"
  | "COMPLETING"
  | "COMPLETED"
  | "ERROR";

export interface LiveVoiceEntry {
  id: string;
  speaker: "user" | "model";
  text: string;
  isFinal: boolean;
}

function safePlayAudio(
  el: HTMLAudioElement | null,
  onBlocked?: () => void,
  onPlaying?: () => void,
): void {
  if (!el) return;
  try {
    const p = el.play();
    if (p && typeof p.then === "function") {
      void p
        .then(() => {
          onPlaying?.();
        })
        .catch(() => {
          onBlocked?.();
        });
    }
  } catch {
    onBlocked?.();
  }
}

export function useLiveVoiceInterview(options: {
  onCompleted?: (interviewId: string, report: InterviewReport) => void;
}) {
  const { onCompleted } = options;
  const [state, setState] = useState<LiveVoiceState>("IDLE");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [sessionInterrupted, setSessionInterrupted] = useState(false);
  const [interruptReason, setInterruptReason] = useState<string | null>(null);
  const [turns, setTurns] = useState<LiveVoiceEntry[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxSessionSeconds, setMaxSessionSeconds] = useState(300);

  const interviewIdRef = useRef<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const stateRef = useRef<LiveVoiceState>("IDLE");
  const wasBackgroundedRef = useRef(false);
  const transportRef = useRef<InteractionWebRTCTransport | null>(null);
  const connectionRef = useRef<{
    complete?: () => Promise<void>;
    send?: (input: string) => void;
    receive?: () => AsyncGenerator<Record<string, unknown>>;
  } | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const finishingRef = useRef(false);
  const cancelledRef = useRef(false);
  const turnsRef = useRef<LiveVoiceEntry[]>([]);
  const speakerByTranscriptIdRef = useRef<Map<string, "user" | "model">>(new Map());
  const elapsedRef = useRef(0);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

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

  const upsertTurn = useCallback(
    (id: string, speaker: "user" | "model", delta: string, isFinal: boolean) => {
      if (!delta && !isFinal) return;
      setTurns((prev) => {
        const idx = prev.findIndex((item) => item.id === id);
        if (idx === -1) {
          if (!delta) return prev;
          return [...prev, { id, speaker, text: delta, isFinal }];
        }
        const next = [...prev];
        const existing = next[idx];
        next[idx] = {
          ...existing,
          // Preserve the authoritative speaker established at transcript start.
          speaker: existing.speaker,
          text: delta ? existing.text + delta : existing.text,
          isFinal: isFinal || existing.isFinal,
        };
        return next;
      });
    },
    [],
  );

  const finishSession = useCallback(
    async (
      reason: "COMPLETED" | "TIME_EXPIRED" | "PROCTORING_TERMINATED" = "COMPLETED",
      proctoringWarnings: string[] = [],
    ) => {
      if (finishingRef.current || cancelledRef.current) return;
      const activeInterviewId = interviewIdRef.current;
      finishingRef.current = true;

      const conn = connectionRef.current;
      if (conn?.complete) {
        try {
          await conn.complete();
        } catch {
          // Ignore teardown error
        }
      }
      releaseResources();

      if (!activeInterviewId) {
        if (mountedRef.current) setState("IDLE");
        finishingRef.current = false;
        return;
      }

      if (mountedRef.current) setState("COMPLETING");
      try {
        const payloadTurns: LiveTranscriptTurn[] = turnsRef.current
          .map((t) => ({ speaker: t.speaker, text: t.text.trim() }))
          .filter((t) => t.text.length > 0);
        const report = await apiRequest<InterviewReport>(
          `/interviews/${activeInterviewId}/complete-live`,
          {
            method: "POST",
            json: {
              turns: payloadTurns,
              termination_reason: reason,
              proctoring_warnings: proctoringWarnings,
              duration_sec: elapsedRef.current,
            },
          },
        );
        if (mountedRef.current) {
          setState("COMPLETED");
          onCompleted?.(activeInterviewId, report);
        }
      } catch (err) {
        if (mountedRef.current) {
          if (err instanceof ApiClientError && err.code === "INVALID_STATE") {
            setError(
              "This interview session is no longer active (it may have been cancelled or already finished).",
            );
          } else {
            setError(
              err instanceof ApiClientError
                ? err.message
                : "Failed to save live interview transcript.",
            );
          }
          setState("ERROR");
        }
      } finally {
        finishingRef.current = false;
      }
    },
    [onCompleted, releaseResources],
  );

  useEffect(() => {
    mountedRef.current = true;
    const onBeforeUnload = () => releaseResources();
    const checkInterruptionAfterReturn = () => {
      const current = stateRef.current;
      if (current !== "LISTENING" && current !== "SPEAKING" && current !== "CONNECTING") {
        return;
      }
      const micTrack = streamRef.current?.getAudioTracks()[0];
      const micLost = !micTrack || micTrack.readyState === "ended";
      const audioPaused = Boolean(audioElRef.current && audioElRef.current.paused);

      if (micLost) {
        setSessionInterrupted(true);
        setInterruptReason(
          "Your microphone was disconnected while the app was in the background. Your responses are saved — finish & save or restart the interview manually.",
        );
      } else if (wasBackgroundedRef.current) {
        setSessionInterrupted(true);
        setInterruptReason(
          audioPaused
            ? "Session resumed after backgrounding. Tap Resume Audio to continue listening, or Finish & Save if finished."
            : "You returned from another app or locked screen. Check your audio and continue, or tap Finish & Save.",
        );
        if (audioPaused) {
          setAudioBlocked(true);
        }
      }
      wasBackgroundedRef.current = false;
    };

    const onVisibilityChange = () => {
      const current = stateRef.current;
      if (document.hidden) {
        if (current === "LISTENING" || current === "SPEAKING" || current === "CONNECTING") {
          wasBackgroundedRef.current = true;
        }
      } else {
        checkInterruptionAfterReturn();
      }
    };

    const onPageHide = () => {
      const current = stateRef.current;
      if (current === "LISTENING" || current === "SPEAKING" || current === "CONNECTING") {
        wasBackgroundedRef.current = true;
      }
    };

    const onPageShow = () => {
      checkInterruptionAfterReturn();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      releaseResources();
    };
  }, [releaseResources]);

  const startLiveSession = useCallback(
    async (params: {
      interviewId: string;
      geminiApiKey: string;
      language: LiveVoiceLanguage;
      selectedMicId?: string;
    }): Promise<boolean> => {
      const { interviewId, geminiApiKey, language, selectedMicId } = params;
      finishingRef.current = false;
      cancelledRef.current = false;
      wasBackgroundedRef.current = false;
      speakerByTranscriptIdRef.current.clear();
      interviewIdRef.current = interviewId;
      setError(null);
      setAudioBlocked(false);
      setSessionInterrupted(false);
      setInterruptReason(null);
      setTurns([]);
      setElapsedSeconds(0);
      setMuted(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Browser microphone API is unavailable.");
        setState("ERROR");
        return false;
      }

      setState("CONNECTING");
      let micStream: MediaStream;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        streamRef.current = micStream;
        const micTrack = micStream.getAudioTracks()[0];
        if (micTrack) {
          micTrack.onended = () => {
            if (mountedRef.current && !finishingRef.current && !cancelledRef.current) {
              setSessionInterrupted(true);
              setInterruptReason(
                "Microphone track ended unexpectedly (device disconnected or permission revoked). Your transcript is preserved — you can finish & save anytime.",
              );
            }
          };
        }
      } catch {
        setError("Microphone permission denied or unavailable.");
        setState("ERROR");
        return false;
      }

      let sessionResp: LiveSessionResponse;
      try {
        sessionResp = await apiRequest<LiveSessionResponse>(
          `/interviews/${interviewId}/live-session`,
          {
            method: "POST",
            json: {
              gemini_api_key: geminiApiKey,
              language,
            },
          },
        );
        setMaxSessionSeconds(sessionResp.max_session_seconds || 300);
      } catch (err) {
        releaseResources();
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Could not start EXAVYA Live Voice session.",
        );
        setState("ERROR");
        return false;
      }

      try {
        const audioEl = document.createElement("audio");
        audioEl.autoplay = true;
        audioEl.muted = false;
        audioEl.volume = 1.0;
        audioEl.setAttribute("playsinline", "");
        audioEl.style.display = "none";
        document.body.appendChild(audioEl);
        audioElRef.current = audioEl;
        safePlayAudio(
          audioEl,
          () => {
            if (mountedRef.current) setAudioBlocked(true);
          },
          () => {
            if (mountedRef.current) setAudioBlocked(false);
          },
        );

        const transport = new InteractionWebRTCTransport({
          mediaStream: micStream,
          audioElement: audioEl,
        });
        transportRef.current = transport;

        const ai = new GoogleGenAI({ apiKey: sessionResp.auth_token, apiVersion: "v1beta" });
        const conn = (await (
          ai.interactions as unknown as {
            connect: (
              id: string,
              opts: { transport: InteractionWebRTCTransport; api_version?: string },
            ) => Promise<{
              complete?: () => Promise<void>;
              send?: (input: string) => void | Promise<void>;
              receive?: () => AsyncGenerator<Record<string, unknown>>;
            }>;
          }
        ).connect(sessionResp.interaction_id, { transport, api_version: "v1beta" })) as {
          complete?: () => Promise<void>;
          send?: (input: string) => void | Promise<void>;
          receive?: () => AsyncGenerator<Record<string, unknown>>;
        };

        connectionRef.current = conn;
        if (!mountedRef.current) {
          releaseResources();
          return false;
        }

        setState("LISTENING");
        const capSec = sessionResp.max_session_seconds || 300;
        timerRef.current = window.setInterval(() => {
          setElapsedSeconds((prev) => {
            const next = prev + 1;
            if (next >= capSec) {
              void finishSession("TIME_EXPIRED");
            }
            return next;
          });
        }, 1000);

        if (conn.send) {
          void Promise.resolve(conn.send(sessionResp.greeting_prompt)).catch(() => undefined);
        }

        if (conn.receive) {
          void (async () => {
            try {
              for await (const rawEv of conn.receive!()) {
                if (!mountedRef.current) break;
                const evType = String(rawEv.event_type || rawEv.type || "");
                const transcriptId = String(
                  rawEv.transcript_id || rawEv.item_id || rawEv.id || "default",
                );
                const chunkText = String(rawEv.delta || rawEv.text || "");
                const rawSource =
                  typeof rawEv.source === "string" ? rawEv.source.toLowerCase() : "";
                const explicitSpeaker: "user" | "model" | null =
                  rawSource === "user" ||
                  rawSource === "input" ||
                  evType.startsWith("input.transcript.")
                    ? "user"
                    : rawSource === "model" || rawSource === "output"
                      ? "model"
                      : null;

                if (explicitSpeaker !== null) {
                  // TranscriptEventStart carries `source: "user" | "model"`; delta/stop omit it.
                  speakerByTranscriptIdRef.current.set(transcriptId, explicitSpeaker);
                }

                const speaker: "user" | "model" =
                  explicitSpeaker ??
                  speakerByTranscriptIdRef.current.get(transcriptId) ??
                  "model";

                if (evType === "output.transcript.start") {
                  if (speaker === "model") {
                    setState("SPEAKING");
                    if (audioElRef.current?.paused) {
                      safePlayAudio(
                        audioElRef.current,
                        () => {
                          if (mountedRef.current) setAudioBlocked(true);
                        },
                        () => {
                          if (mountedRef.current) setAudioBlocked(false);
                        },
                      );
                    }
                  }
                  if (chunkText) {
                    upsertTurn(transcriptId, speaker, chunkText, false);
                  }
                } else if (
                  evType === "output.transcript.delta" ||
                  evType === "output.audio.start" ||
                  evType === "content.delta"
                ) {
                  if (speaker === "model") {
                    setState("SPEAKING");
                    if (audioElRef.current?.paused) {
                      safePlayAudio(
                        audioElRef.current,
                        () => {
                          if (mountedRef.current) setAudioBlocked(true);
                        },
                        () => {
                          if (mountedRef.current) setAudioBlocked(false);
                        },
                      );
                    }
                  }
                  if (chunkText) {
                    upsertTurn(transcriptId, speaker, chunkText, false);
                  }
                } else if (
                  evType === "output.transcript.stop" ||
                  evType === "output.transcript.end" ||
                  evType === "output.audio.stop" ||
                  evType === "turn.complete" ||
                  evType === "response.done"
                ) {
                  if (chunkText || evType.startsWith("output.transcript.")) {
                    upsertTurn(transcriptId, speaker, chunkText, true);
                  }
                  if (speaker === "model") {
                    setState("LISTENING");
                  }
                } else if (
                  evType === "input.transcript.start" ||
                  evType === "input.transcript.delta"
                ) {
                  speakerByTranscriptIdRef.current.set(transcriptId, "user");
                  if (chunkText) {
                    upsertTurn(transcriptId, "user", chunkText, false);
                  }
                } else if (
                  evType === "input.transcript.stop" ||
                  evType === "input.transcript.end"
                ) {
                  speakerByTranscriptIdRef.current.set(transcriptId, "user");
                  upsertTurn(transcriptId, "user", chunkText, true);
                } else if (evType === "output.interrupted") {
                  setState("LISTENING");
                } else if (evType === "error") {
                  setError("Live voice provider reported a stream error. Please finish or retry.");
                  setState("ERROR");
                }
              }
            } catch {
              // Surface unexpected mid-session stream drops instead of hanging silently.
              if (mountedRef.current && !finishingRef.current && !cancelledRef.current) {
                setError(
                  "Voice stream disconnected unexpectedly. Your interview is preserved — you can finish to save recorded responses or retry.",
                );
                setState("ERROR");
              }
            }
          })();
        }

        return true;
      } catch {
        releaseResources();
        if (mountedRef.current) {
          setError("Live WebRTC voice connection failed. Please check microphone and retry.");
          setState("ERROR");
        }
        return false;
      }
    },
    [finishSession, releaseResources, upsertTurn],
  );

  const toggleMute = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const nextMuted = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  }, [muted]);

  const unlockAudio = useCallback(() => {
    const el = audioElRef.current;
    if (!el) return;
    safePlayAudio(
      el,
      () => {
        if (mountedRef.current) setAudioBlocked(true);
      },
      () => {
        if (mountedRef.current) {
          setAudioBlocked(false);
          setSessionInterrupted(false);
          setInterruptReason(null);
        }
      },
    );
  }, []);

  const dismissInterrupt = useCallback(() => {
    setSessionInterrupted(false);
    setInterruptReason(null);
  }, []);

  const resetLiveSession = useCallback(() => {
    cancelledRef.current = true;
    wasBackgroundedRef.current = false;
    speakerByTranscriptIdRef.current.clear();
    releaseResources();
    interviewIdRef.current = null;
    finishingRef.current = false;
    setState("IDLE");
    setError(null);
    setAudioBlocked(false);
    setSessionInterrupted(false);
    setInterruptReason(null);
    setTurns([]);
    setElapsedSeconds(0);
    setMuted(false);
  }, [releaseResources]);

  return {
    state,
    muted,
    error,
    audioBlocked,
    sessionInterrupted,
    interruptReason,
    turns,
    elapsedSeconds,
    maxSessionSeconds,
    startLiveSession,
    finishSession,
    toggleMute,
    unlockAudio,
    dismissInterrupt,
    resetLiveSession,
  };
}

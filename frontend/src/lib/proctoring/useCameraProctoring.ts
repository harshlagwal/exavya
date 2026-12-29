import { useEffect, useRef } from "react";
import { apiRequest } from "../api/client";

export const PHONE_CONFIDENCE_THRESHOLD = 0.7;
export const PHONE_REQUIRED_CONSECUTIVE_FRAMES = 3;
export const FACE_ABSENT_REQUIRED_STREAK = 2;
export const CV_GRACE_PERIOD_MS = 15_000;
export const CV_ABSENCE_REARM_MS = 5_000;

export interface CocoPrediction {
  class: string;
  score: number;
}

export interface ProctoringEventApiResult {
  event_id: string;
  warning_issued: boolean;
  warning_count: number;
  attempt_status: string;
  routed_to_review: boolean;
  warning_message?: string | null;
}

export type EvidenceCameraSource = "LAPTOP" | "PHONE_COMPANION" | "UNKNOWN";

export async function captureSnapshotBlob(
  target: HTMLVideoElement | HTMLImageElement,
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const rawW = target instanceof HTMLVideoElement ? target.videoWidth : target.naturalWidth;
  const rawH = target instanceof HTMLVideoElement ? target.videoHeight : target.naturalHeight;
  if (!rawW || !rawH) return null;

  const scale = Math.min(1, 1280 / rawW, 720 / rawH);
  const width = Math.max(1, Math.round(rawW * scale));
  const height = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(target, 0, 0, width, height);
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.82);
  });
}

export async function uploadConfirmedEventEvidence(params: {
  attemptId: string;
  eventId: string;
  cameraSource: EvidenceCameraSource;
  capturedAt: string;
  target: HTMLVideoElement | HTMLImageElement | null;
  uploadedEventIds: Set<string>;
  captureFn?: (t: HTMLVideoElement | HTMLImageElement) => Promise<Blob | null>;
  uploadFn?: (path: string, formData: FormData) => Promise<unknown>;
}): Promise<"uploaded" | "skipped_duplicate" | "unavailable" | "failed"> {
  const {
    attemptId,
    eventId,
    cameraSource,
    capturedAt,
    target,
    uploadedEventIds,
    captureFn = captureSnapshotBlob,
    uploadFn = (path, body) => apiRequest(path, { method: "POST", body }),
  } = params;

  if (!eventId || uploadedEventIds.has(eventId)) {
    return "skipped_duplicate";
  }
  uploadedEventIds.add(eventId);

  if (!target) {
    return "unavailable";
  }

  try {
    const blob = await captureFn(target);
    if (!blob) {
      return "unavailable";
    }
    const formData = new FormData();
    formData.append("file", blob, `evidence-${eventId}.jpg`);
    formData.append("camera_source", cameraSource);
    formData.append("captured_at", capturedAt);
    await uploadFn(
      `/attempts/${attemptId}/proctoring-events/${eventId}/evidence`,
      formData,
    );
    return "uploaded";
  } catch {
    return "failed";
  }
}

export interface CvTemporalState {
  phoneStreak: number;
  lastPhoneEmitAtMs: number | null;
  absenceStartedAtMs: number | null;
  rearmedAfterAbsenceMs: number | null;
  absentStreak: number;
}

export function createCvTemporalState(): CvTemporalState {
  return {
    phoneStreak: 0,
    lastPhoneEmitAtMs: null,
    absenceStartedAtMs: null,
    rearmedAfterAbsenceMs: null,
    absentStreak: 0,
  };
}

export type CvFrameDecision =
  | {
      action: "EMIT_PHONE_FLAG";
      confidence: number;
      detectionClass: string;
      consecutiveFrames: number;
      rearmedAfterAbsenceMs: number | null;
    }
  | {
      action: "EMIT_FACE_ABSENT";
      confidence: number;
      consecutiveFrames: number;
    }
  | { action: "NONE" };

/**
 * Pure temporal confirmation evaluator for COCO-SSD frames.
 * - Requires PHONE_REQUIRED_CONSECUTIVE_FRAMES (>= 3) consecutive frames with score >= 0.70.
 * - Suppresses frame-by-frame spam; re-emits only after 15s grace or >= 5s absence re-arming.
 * - Never triggers client-side auto-submit; backend policy.py remains authoritative.
 */
export function evaluateCvPredictions(
  predictions: readonly CocoPrediction[],
  state: CvTemporalState,
  nowMs: number = Date.now(),
): CvFrameDecision {
  const phonePred = predictions.find(
    (p) => p.class === "cell phone" && p.score >= PHONE_CONFIDENCE_THRESHOLD,
  );

  if (phonePred) {
    state.absenceStartedAtMs = null;
    state.phoneStreak += 1;

    const canEmitFirst = state.lastPhoneEmitAtMs === null;
    const canEmitRearmed = state.rearmedAfterAbsenceMs !== null;
    const canEmitAfterGrace =
      state.lastPhoneEmitAtMs !== null &&
      nowMs - state.lastPhoneEmitAtMs >= CV_GRACE_PERIOD_MS;

    if (
      state.phoneStreak >= PHONE_REQUIRED_CONSECUTIVE_FRAMES &&
      (canEmitFirst || canEmitRearmed || canEmitAfterGrace)
    ) {
      const rearmedMs = state.rearmedAfterAbsenceMs;
      state.lastPhoneEmitAtMs = nowMs;
      state.rearmedAfterAbsenceMs = null;
      return {
        action: "EMIT_PHONE_FLAG",
        confidence: Number(phonePred.score.toFixed(3)),
        detectionClass: phonePred.class,
        consecutiveFrames: state.phoneStreak,
        rearmedAfterAbsenceMs: rearmedMs,
      };
    }
    return { action: "NONE" };
  }

  state.phoneStreak = 0;
  if (state.lastPhoneEmitAtMs !== null) {
    if (state.absenceStartedAtMs === null) {
      state.absenceStartedAtMs = nowMs;
    } else if (nowMs - state.absenceStartedAtMs >= CV_ABSENCE_REARM_MS) {
      state.rearmedAfterAbsenceMs = nowMs - state.absenceStartedAtMs;
    }
  }

  const personPresent = predictions.some((p) => p.class === "person" && p.score >= 0.45);
  if (!personPresent) {
    state.absentStreak += 1;
    if (state.absentStreak >= FACE_ABSENT_REQUIRED_STREAK) {
      const streak = state.absentStreak;
      state.absentStreak = 0;
      return {
        action: "EMIT_FACE_ABSENT",
        confidence: 0.85,
        consecutiveFrames: streak,
      };
    }
  } else {
    state.absentStreak = 0;
  }

  return { action: "NONE" };
}

interface UseCameraProctoringOptions {
  attemptId: string | undefined;
  enabled: boolean;
  onWarning: (count: number, message: string) => void;
  onAutoExit: (reason: string) => void;
  onStreamChange?: (info: {
    stream: MediaStream | null;
    source: EvidenceCameraSource;
    snapshotUrl: string | null;
  }) => void;
}

export async function handleServerPhoneEventResponse(params: {
  attemptId: string;
  res: ProctoringEventApiResult;
  cameraSource: EvidenceCameraSource;
  occurredAt: string;
  target: HTMLVideoElement | HTMLImageElement | null;
  uploadedEventIds: Set<string>;
  lastDisplayedWarningCount: { current: number };
  onWarning: (count: number, message: string) => void;
  onAutoExit: (reason: string) => void;
  uploadHelper?: typeof uploadConfirmedEventEvidence;
}): Promise<void> {
  const {
    attemptId,
    res,
    cameraSource,
    occurredAt,
    target,
    uploadedEventIds,
    lastDisplayedWarningCount,
    onWarning,
    onAutoExit,
    uploadHelper = uploadConfirmedEventEvidence,
  } = params;

  // Await final snapshot upload before termination UI/navigation so the 3rd warning's
  // snapshot completes cleanly (non-blocking if upload fails).
  if (res.event_id) {
    await uploadHelper({
      attemptId,
      eventId: res.event_id,
      cameraSource,
      capturedAt: occurredAt,
      target,
      uploadedEventIds,
    });
  }

  if (res.attempt_status !== "IN_PROGRESS") {
    onAutoExit(
      res.warning_message ??
        "Your assessment has been submitted for review following repeated proctoring alerts. Your responses have been saved. The final outcome will be available after staff verification.",
    );
    return;
  }

  if (res.warning_issued && res.warning_count > lastDisplayedWarningCount.current) {
    lastDisplayedWarningCount.current = res.warning_count;
    const fallbackMsg =
      res.warning_count === 1
        ? "Warning 1 of 3: A mobile phone has been detected. Please remove it from your surroundings. This incident has been recorded."
        : "Warning 2 of 3: Repeated phone detection has been recorded. One final violation may end your assessment and submit it for staff review.";
    onWarning(res.warning_count, res.warning_message ?? fallbackMsg);
  }
}

export function useCameraProctoring({
  attemptId,
  enabled,
  onWarning,
  onAutoExit,
  onStreamChange,
}: UseCameraProctoringOptions) {
  const temporalStateRef = useRef<CvTemporalState>(createCvTemporalState());
  const uploadedEventIdsRef = useRef<Set<string>>(new Set());
  const lastDisplayedWarningRef = useRef<number>(0);
  const exitedRef = useRef(false);

  useEffect(() => {
    if (!enabled || !attemptId || typeof window === "undefined") return;
    if (import.meta.env.MODE === "test") return;

    temporalStateRef.current = createCvTemporalState();
    uploadedEventIdsRef.current = new Set();
    lastDisplayedWarningRef.current = 0;
    exitedRef.current = false;

    let cancelled = false;
    let laptopStream: MediaStream | null = null;
    let videoEl: HTMLVideoElement | null = null;
    let companionVideoEl: HTMLVideoElement | null = null;
    let companionStream: MediaStream | null = null;
    let companionWs: WebSocket | null = null;
    let companionPc: RTCPeerConnection | null = null;
    let timerId: number | null = null;
    let loadedModel: { dispose?: () => void } | null = null;
    let loadedTf: { disposeVariables?: () => void } | null = null;

    const companionCode = (() => {
      try {
        return window.sessionStorage.getItem("exavya_companion_code");
      } catch {
        return null;
      }
    })();

    const setup = async () => {
      try {
        const tf = await import("@tensorflow/tfjs");
        loadedTf = tf;
        await tf.ready();
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        const model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
        if (cancelled) {
          model.dispose();
          tf.disposeVariables();
          return;
        }
        loadedModel = model;

        // Try laptop webcam if available; otherwise rely on phone companion snapshots
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            laptopStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 },
              },
              audio: false,
            });
            const videoTrack = laptopStream.getVideoTracks()[0];
            if (videoTrack) {
              videoTrack.onended = () => {
                if (cancelled || exitedRef.current) return;
                void apiRequest<ProctoringEventApiResult>(
                  `/attempts/${attemptId}/proctoring-events`,
                  {
                    method: "POST",
                    json: {
                      event_type: "CAMERA_TRACK_ENDED",
                      source: "BROWSER",
                      client_occurred_at: new Date().toISOString(),
                      metadata: { reason: "video_track_ended" },
                    },
                  },
                ).catch(() => undefined);
              };
            }
            videoEl = document.createElement("video");
            videoEl.srcObject = laptopStream;
            videoEl.muted = true;
            videoEl.playsInline = true;
            await videoEl.play().catch(() => undefined);
            onStreamChange?.({ stream: laptopStream, source: "LAPTOP", snapshotUrl: null });
          } catch {
            laptopStream = null;
          }
        }

        // Connect WebRTC receiver if a phone companion pairing code is active
        if (companionCode && typeof RTCPeerConnection !== "undefined") {
          try {
            const proto = window.location.protocol === "https:" ? "wss" : "ws";
            companionWs = new WebSocket(
              `${proto}://${window.location.host}/api/v1/proctoring/companion/ws/${companionCode}?role=laptop`,
            );
            companionPc = new RTCPeerConnection({
              iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
            });
            companionPc.ontrack = (ev) => {
              const remoteStream = ev.streams[0];
              if (!remoteStream || cancelled) return;
              companionStream = remoteStream;
              if (!companionVideoEl) {
                companionVideoEl = document.createElement("video");
                companionVideoEl.muted = true;
                companionVideoEl.playsInline = true;
              }
              companionVideoEl.srcObject = remoteStream;
              void companionVideoEl.play().catch(() => undefined);
              onStreamChange?.({
                stream: remoteStream,
                source: "PHONE_COMPANION",
                snapshotUrl: null,
              });
            };
            companionPc.onicecandidate = (ev) => {
              if (ev.candidate && companionWs?.readyState === WebSocket.OPEN) {
                companionWs.send(JSON.stringify({ type: "ice", candidate: ev.candidate }));
              }
            };
            companionWs.onmessage = async (ev) => {
              if (!companionPc || !companionWs) return;
              try {
                const msg = JSON.parse(String(ev.data)) as {
                  type?: string;
                  sdp?: RTCSessionDescriptionInit;
                  candidate?: RTCIceCandidateInit;
                };
                if (msg.type === "offer" && msg.sdp) {
                  await companionPc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
                  const answer = await companionPc.createAnswer();
                  await companionPc.setLocalDescription(answer);
                  companionWs.send(JSON.stringify({ type: "answer", sdp: companionPc.localDescription }));
                } else if (msg.type === "ice" && msg.candidate) {
                  await companionPc.addIceCandidate(new RTCIceCandidate(msg.candidate));
                }
              } catch {
                // Ignore transient signalling error
              }
            };
          } catch {
            // Fallback to snapshot polling below
          }
        }

        const runCheck = async () => {
          if (cancelled || exitedRef.current) return;

          let detectTarget: HTMLVideoElement | HTMLImageElement | null = null;
          let cameraSource: EvidenceCameraSource = "UNKNOWN";

          if (companionVideoEl && companionVideoEl.readyState >= 2 && companionVideoEl.videoWidth > 0) {
            detectTarget = companionVideoEl;
            cameraSource = "PHONE_COMPANION";
          } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            detectTarget = videoEl;
            cameraSource = "LAPTOP";
          } else if (companionCode) {
            try {
              const st = await apiRequest<{
                connected: boolean;
                snapshot_data_url: string | null;
              }>(`/proctoring/companion/${companionCode}/status`);
              if (st.connected && st.snapshot_data_url) {
                onStreamChange?.({
                  stream: null,
                  source: "PHONE_COMPANION",
                  snapshotUrl: st.snapshot_data_url,
                });
                const img = new Image();
                img.src = st.snapshot_data_url;
                await new Promise<void>((resolve) => {
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                });
                if (img.naturalWidth > 0) {
                  detectTarget = img;
                  cameraSource = "PHONE_COMPANION";
                }
              }
            } catch {
              // Ignore transient companion poll error
            }
          }

          if (!detectTarget || cancelled || exitedRef.current) return;

          try {
            const predictions = await model.detect(detectTarget);
            const decision = evaluateCvPredictions(predictions, temporalStateRef.current);
            if (decision.action === "NONE") return;

            const occurredAt = new Date().toISOString();

            if (decision.action === "EMIT_PHONE_FLAG") {
              const res = await apiRequest<ProctoringEventApiResult>(
                `/attempts/${attemptId}/proctoring-events`,
                {
                  method: "POST",
                  json: {
                    event_type: "PHONE_LIKE_OBJECT",
                    source: "CV_MODEL",
                    confidence: decision.confidence,
                    client_occurred_at: occurredAt,
                    metadata: {
                      detection_class: decision.detectionClass,
                      confidence: decision.confidence,
                      consecutive_frames: decision.consecutiveFrames,
                      threshold: PHONE_CONFIDENCE_THRESHOLD,
                      client_timestamp: occurredAt,
                      ...(decision.rearmedAfterAbsenceMs !== null
                        ? { rearmed_after_absence_ms: decision.rearmedAfterAbsenceMs }
                        : {}),
                    },
                  },
                },
              );

              await handleServerPhoneEventResponse({
                attemptId,
                res,
                cameraSource,
                occurredAt,
                target: detectTarget,
                uploadedEventIds: uploadedEventIdsRef.current,
                lastDisplayedWarningCount: lastDisplayedWarningRef,
                onWarning,
                onAutoExit: (msg) => {
                  exitedRef.current = true;
                  onAutoExit(msg);
                },
              });
              return;
            }

            if (decision.action === "EMIT_FACE_ABSENT") {
              const res = await apiRequest<ProctoringEventApiResult>(
                `/attempts/${attemptId}/proctoring-events`,
                {
                  method: "POST",
                  json: {
                    event_type: "FACE_ABSENT",
                    source: "CV_MODEL",
                    confidence: decision.confidence,
                    client_occurred_at: occurredAt,
                    metadata: {
                      detection_class: "person_absent",
                      consecutive_frames: decision.consecutiveFrames,
                      client_timestamp: occurredAt,
                    },
                  },
                },
              );

              if (res.attempt_status !== "IN_PROGRESS") {
                exitedRef.current = true;
                onAutoExit("Your assessment attempt was finalized by server policy.");
              } else if (res.warning_issued) {
                onWarning(
                  res.warning_count,
                  `Warning ${res.warning_count} of 3: Please keep your face visible in the camera frame.`,
                );
              }
            }
          } catch {
            // Non-blocking inference error
          }
        };

        timerId = window.setInterval(() => {
          void runCheck();
        }, 4000);
      } catch {
        // Non-blocking TFJS load fallback
      }
    };

    void setup();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      if (companionPc) companionPc.close();
      if (companionWs) companionWs.close();
      if (companionVideoEl) {
        companionVideoEl.pause();
        companionVideoEl.srcObject = null;
      }
      if (companionStream) {
        companionStream.getTracks().forEach((t) => t.stop());
      }
      if (videoEl) {
        videoEl.pause();
        videoEl.srcObject = null;
      }
      if (laptopStream) {
        laptopStream.getTracks().forEach((t) => t.stop());
      }
      onStreamChange?.({ stream: null, source: "UNKNOWN", snapshotUrl: null });
      loadedModel?.dispose?.();
      loadedTf?.disposeVariables?.();
    };
  }, [attemptId, enabled, onAutoExit, onStreamChange, onWarning]);
}

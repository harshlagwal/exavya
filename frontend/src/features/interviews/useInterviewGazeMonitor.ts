import { useEffect, useRef, useState } from "react";

const CHECK_INTERVAL_MS = 2500;
const WARNING_COOLDOWN_MS = 7000;
const REQUIRED_OFF_SCREEN_STREAK = 2;
const MAX_WARNINGS = 3;

export function useInterviewGazeMonitor(options: {
  active: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onMaxWarnings: (warnings: string[]) => void;
}) {
  const { active, videoRef, onMaxWarnings } = options;
  const [warnings, setWarnings] = useState<string[]>([]);
  const [latestAlert, setLatestAlert] = useState<string | null>(null);
  const streakRef = useRef(0);
  const lastWarningAtRef = useRef(0);
  const triggeredMaxRef = useRef(false);
  const warningsRef = useRef<string[]>([]);
  const onMaxWarningsRef = useRef(onMaxWarnings);

  useEffect(() => {
    onMaxWarningsRef.current = onMaxWarnings;
  }, [onMaxWarnings]);

  useEffect(() => {
    warningsRef.current = warnings;
  }, [warnings]);

  useEffect(() => {
    if (!active) {
      streakRef.current = 0;
      lastWarningAtRef.current = 0;
      triggeredMaxRef.current = false;
      setWarnings((prev) => (prev.length === 0 ? prev : []));
      setLatestAlert((prev) => (prev === null ? prev : null));
      return;
    }

    let cancelled = false;
    let model: { detect: (input: HTMLVideoElement) => Promise<Array<{ class: string; score: number; bbox: [number, number, number, number] }>> } | null = null;
    let timerId: number | null = null;

    const initAndPoll = async () => {
      try {
        const tf = await import("@tensorflow/tfjs");
        await tf.ready();
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        if (cancelled) return;
        model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
      } catch {
        // If TF fails to load in restricted environments, fail gracefully without blocking interview
        return;
      }

      if (cancelled || !model) return;

      timerId = window.setInterval(() => {
        void (async () => {
          const video = videoRef.current;
          if (
            cancelled ||
            !model ||
            !video ||
            video.readyState < 2 ||
            video.videoWidth === 0 ||
            triggeredMaxRef.current
          ) {
            return;
          }
          try {
            const preds = await model.detect(video);
            if (cancelled) return;
            const person = preds.find((p) => p.class === "person" && p.score >= 0.45);

            let issueMessage: string | null = null;
            if (!person) {
              issueMessage = "Face not visible in camera frame";
            } else {
              const [x, , w] = person.bbox;
              const centerNorm = (x + w / 2) / video.videoWidth;
              if (centerNorm < 0.18 || centerNorm > 0.82) {
                issueMessage = "Looking away from screen / off-center";
              }
            }

            if (issueMessage) {
              streakRef.current += 1;
              const now = Date.now();
              if (
                streakRef.current >= REQUIRED_OFF_SCREEN_STREAK &&
                now - lastWarningAtRef.current >= WARNING_COOLDOWN_MS
              ) {
                lastWarningAtRef.current = now;
                streakRef.current = 0;
                const nextCount = warningsRef.current.length + 1;
                const entry = `Warning ${nextCount}/${MAX_WARNINGS}: ${issueMessage}`;
                const updated = [...warningsRef.current, entry];
                warningsRef.current = updated;
                setWarnings(updated);
                setLatestAlert(
                  nextCount >= MAX_WARNINGS
                    ? "Final warning reached — ending interview and submitting to staff review."
                    : `${entry}. Please look straight at the camera.`,
                );
                if (nextCount >= MAX_WARNINGS && !triggeredMaxRef.current) {
                  triggeredMaxRef.current = true;
                  onMaxWarningsRef.current(updated);
                }
              }
            } else {
              streakRef.current = 0;
            }
          } catch {
            // Ignore transient frame error
          }
        })();
      }, CHECK_INTERVAL_MS);
    };

    void initAndPoll();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearInterval(timerId);
      }
    };
  }, [active, videoRef]);

  return {
    warningCount: warnings.length,
    maxWarnings: MAX_WARNINGS,
    warnings,
    latestAlert,
  };
}

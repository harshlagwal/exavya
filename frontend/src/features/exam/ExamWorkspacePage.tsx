import { AlertTriangle, CheckCircle2, Clock, Wifi, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Card, CardBody } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import {
  type EvidenceCameraSource,
  useCameraProctoring,
} from "../../lib/proctoring/useCameraProctoring";
import { DraggableCameraPip } from "./DraggableCameraPip";

export interface AttemptOption {
  option_id: string;
  option_key: string;
  content_json: { text?: string };
  display_position: number;
}

export interface AttemptQuestion {
  attempt_question_id: string;
  position: number;
  question_type: string;
  stem_json: { text?: string };
  marks_snapshot: number;
  options: AttemptOption[];
  selected_option_id: string | null;
  revision_no: number;
}

export interface AttemptState {
  attempt_id: string;
  assignment_id: string;
  status: string;
  started_at: string;
  expires_at: string;
  server_now: string;
  seconds_remaining: number;
  warning_count: number;
  questions: AttemptQuestion[];
}

type SaveStatus = "IDLE" | "SAVING" | "SAVED" | "UNSAVED_OFFLINE";

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ExamWorkspacePage({ initialState }: { initialState?: AttemptState }) {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState<AttemptState | null>(initialState ?? null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(initialState?.seconds_remaining ?? 0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("IDLE");
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [warningModal, setWarningModal] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submittedPopup, setSubmittedPopup] = useState(false);
  const [submittedTitle, setSubmittedTitle] = useState("Thank You for Completing Your Exam!");
  const [submittedBadge, setSubmittedBadge] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState(
    "Your answers have been saved securely and recorded in your assessment history. Your marks will be published on your portal soon after teacher review.",
  );
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : true,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    if (!attemptId || initialState) return;
    try {
      const state = await apiRequest<AttemptState>(`/attempts/${attemptId}/state`);
      setAttempt(state);
      setSecondsLeft(state.seconds_remaining);
      if (state.status !== "IN_PROGRESS") {
        navigate(`/candidate/exam/${attemptId}/result`, { replace: true });
      }
    } catch (err) {
      setLoadError(err instanceof ApiClientError ? err.message : "Failed to load exam attempt.");
    }
  }, [attemptId, initialState, navigate]);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  // Display countdown derived from server-supplied seconds_remaining
  useEffect(() => {
    if (!attempt) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [attempt]);

  // Online/offline status tracking
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      setSaveStatus("UNSAVED_OFFLINE");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Report browser visibilitychange to server; display only server-issued warning
  useEffect(() => {
    if (!attemptId || !attempt || attempt.status !== "IN_PROGRESS") return;
    const onVisibility = async () => {
      if (!document.hidden) return;
      try {
        const res = await apiRequest<{
          warning_issued: boolean;
          warning_count: number;
          attempt_status: string;
        }>(`/attempts/${attemptId}/proctoring-events`, {
          method: "POST",
          json: {
            event_type: "VISIBILITY_HIDDEN",
            source: "BROWSER",
            client_occurred_at: new Date().toISOString(),
          },
        });
        if (res.attempt_status !== "IN_PROGRESS") {
          navigate(`/candidate/exam/${attemptId}/result`, { replace: true });
          return;
        }
        if (res.warning_issued) {
          setWarningModal(
            `Notice (Warning ${res.warning_count}): We noticed that the exam window lost focus. Your answers remain saved up to the last confirmed save.`,
          );
        }
      } catch {
        // Non-blocking telemetry failure
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [attemptId, attempt, navigate]);

  // Moodle/SEB-style browser lockdown: fullscreen gate + block copy/paste/right-click
  useEffect(() => {
    if (initialState || !attempt || attempt.status !== "IN_PROGRESS" || submittedPopup) return;

    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && attemptId) {
        void apiRequest(`/attempts/${attemptId}/proctoring-events`, {
          method: "POST",
          json: {
            event_type: "FULLSCREEN_EXIT",
            source: "BROWSER",
            client_occurred_at: new Date().toISOString(),
          },
        }).catch(() => undefined);
      }
    };

    const preventAction = (e: Event) => {
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "F12" ||
        ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "u", "s", "p"].includes(e.key.toLowerCase())) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(e.key.toLowerCase()))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("contextmenu", preventAction);
    document.addEventListener("copy", preventAction);
    document.addEventListener("cut", preventAction);
    document.addEventListener("paste", preventAction);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("contextmenu", preventAction);
      document.removeEventListener("copy", preventAction);
      document.removeEventListener("cut", preventAction);
      document.removeEventListener("paste", preventAction);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [initialState, attempt, attemptId, submittedPopup]);

  const currentQuestion = useMemo(
    () => attempt?.questions[currentIdx] ?? null,
    [attempt, currentIdx],
  );

  const handleSelectOption = async (optionId: string) => {
    if (!attempt || !currentQuestion) return;
    const aqId = currentQuestion.attempt_question_id;
    const prevRevision = currentQuestion.revision_no;

    // Update UI selection immediately, but mark persistence as SAVING until server confirms
    setAttempt((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) =>
              q.attempt_question_id === aqId ? { ...q, selected_option_id: optionId } : q,
            ),
          }
        : prev,
    );
    setSaveStatus(isOnline ? "SAVING" : "UNSAVED_OFFLINE");

    try {
      const saved = await apiRequest<{ revision_no: number }>(
        `/attempts/${attempt.attempt_id}/answers/${aqId}`,
        {
          method: "PUT",
          json: {
            selected_option_id: optionId,
            expected_revision: prevRevision > 0 ? prevRevision : undefined,
          },
        },
      );
      setAttempt((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((q) =>
                q.attempt_question_id === aqId ? { ...q, revision_no: saved.revision_no } : q,
              ),
            }
          : prev,
      );
      setSaveStatus("SAVED");
    } catch {
      setSaveStatus("UNSAVED_OFFLINE");
    }
  };

  const handleSubmit = useCallback(
    async (customMessage?: string) => {
      if (!attempt) return;
      try {
        const res = await apiRequest<{
          attempt_id: string;
          status: string;
          release_status: string;
          result_available: boolean;
          message?: string;
        }>(`/attempts/${attempt.attempt_id}/submit`, { method: "POST" });
        void apiRequest("/proctoring/companion/disconnect-active", { method: "POST" }).catch(
          () => undefined,
        );
        try {
          window.sessionStorage.removeItem("exavya_companion_code");
        } catch {
          // Ignore storage error
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => undefined);
        }
        if (customMessage) {
          setSubmittedMessage(customMessage);
        } else if (res?.message) {
          setSubmittedMessage(res.message);
        }
        setConfirmSubmit(false);
        setSubmittedPopup(true);
      } catch (err) {
        setLoadError(err instanceof ApiClientError ? err.message : "Failed to submit assessment.");
      }
    },
    [attempt],
  );

  const handleCvWarning = useCallback((_count: number, message: string) => {
    setWarningModal(message);
  }, []);

  const handleCvAutoExit = useCallback((reason: string) => {
    void apiRequest("/proctoring/companion/disconnect-active", { method: "POST" }).catch(
      () => undefined,
    );
    try {
      window.sessionStorage.removeItem("exavya_companion_code");
    } catch {
      // Ignore storage error
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
    setWarningModal(null);
    setSubmittedTitle("Assessment Ended");
    setSubmittedBadge("Result Pending Staff Review");
    setSubmittedMessage(reason);
    setSubmittedPopup(true);
  }, []);

  const [pipFeed, setPipFeed] = useState<{
    stream: MediaStream | null;
    source: EvidenceCameraSource;
    snapshotUrl: string | null;
  }>({ stream: null, source: "UNKNOWN", snapshotUrl: null });

  const handleStreamChange = useCallback(
    (info: {
      stream: MediaStream | null;
      source: EvidenceCameraSource;
      snapshotUrl: string | null;
    }) => {
      setPipFeed(info);
    },
    [],
  );

  useCameraProctoring({
    attemptId,
    enabled: Boolean(!initialState && attempt && attempt.status === "IN_PROGRESS" && !submittedPopup),
    onWarning: handleCvWarning,
    onAutoExit: handleCvAutoExit,
    onStreamChange: handleStreamChange,
  });

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardBody className="space-y-4">
            <p className="text-sm text-[#B42318]">{loadError}</p>
            <Button variant="primary" onClick={() => navigate("/candidate/dashboard")}>
              Return to Dashboard
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (!attempt || !currentQuestion) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <p className="text-sm text-[#5B6779]">Loading assessment workspace...</p>
      </div>
    );
  }

  const answeredCount = attempt.questions.filter((q) => q.selected_option_id !== null).length;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#172235] flex flex-col">
      {attempt.status === "IN_PROGRESS" && !submittedPopup && (
        <DraggableCameraPip
          stream={pipFeed.stream}
          snapshotUrl={pipFeed.snapshotUrl}
          source={pipFeed.source}
        />
      )}
      {/* Calm Exam Header (no marketing nav) */}
      <header className="border-b border-[#E2E7EF] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="font-semibold text-[#14233B]">Live Assessment</span>
            <span className="text-sm text-[#5B6779] tabular-nums">
              Question {String(currentQuestion.position).padStart(2, "0")} /{" "}
              {String(attempt.questions.length).padStart(2, "0")}
            </span>
          </div>

          <div className="flex items-center gap-5 text-sm">
            <span className="flex items-center gap-1.5 text-[#5B6779]">
              {isOnline ? (
                <Wifi className="h-4 w-4 text-[#16794A]" />
              ) : (
                <WifiOff className="h-4 w-4 text-[#B42318]" />
              )}
              {isOnline ? "Connected" : "Offline"}
            </span>

            <span className="flex items-center gap-1.5 font-medium">
              {saveStatus === "SAVED" && (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#16794A]" />
                  <span className="text-[#16794A]">Saved</span>
                </>
              )}
              {saveStatus === "SAVING" && <span className="text-[#5B6779]">Saving...</span>}
              {saveStatus === "UNSAVED_OFFLINE" && (
                <span className="text-[#B42318]">Unsaved (offline)</span>
              )}
            </span>

            <span className="flex items-center gap-1.5 rounded-lg bg-[#14233B] px-3 py-1.5 font-semibold text-white tabular-nums">
              <Clock className="h-4 w-4" />
              {formatClock(secondsLeft)}
            </span>
          </div>
        </div>
      </header>

      {/* Main Question + Navigator Grid */}
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <Card>
            <CardBody className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6779]">
                  Question {currentQuestion.position} · {currentQuestion.marks_snapshot} mark(s)
                </p>
                <p className="mt-2 text-lg font-medium text-[#14233B] leading-relaxed">
                  {currentQuestion.stem_json.text ?? "Question text unavailable."}
                </p>
              </div>

              <fieldset className="space-y-3">
                <legend className="sr-only">Answer options</legend>
                {currentQuestion.options.map((opt) => {
                  const selected = currentQuestion.selected_option_id === opt.option_id;
                  return (
                    <label
                      key={opt.option_id}
                      className={`flex items-center gap-3 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                        selected
                          ? "border-[#1877F2] bg-[#1877F2]/5"
                          : "border-[#E2E7EF] hover:bg-[#F5F7FA]"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${currentQuestion.attempt_question_id}`}
                        checked={selected}
                        onChange={() => void handleSelectOption(opt.option_id)}
                        className="h-4 w-4 accent-[#1877F2]"
                      />
                      <span className="text-[15px] text-[#172235]">
                        {opt.content_json.text ?? opt.option_key}
                      </span>
                    </label>
                  );
                })}
              </fieldset>

              <div className="flex items-center justify-between pt-2">
                <Button
                  variant="secondary"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="primary"
                  disabled={currentIdx >= attempt.questions.length - 1}
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(attempt.questions.length - 1, i + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>

        <aside className="lg:col-span-4 flex flex-col gap-4">
          <Card>
            <CardBody className="space-y-4">
              <h2 className="text-sm font-semibold text-[#14233B]">Question Navigator</h2>
              <div className="grid grid-cols-5 gap-2">
                {attempt.questions.map((q, idx) => {
                  const isCurrent = idx === currentIdx;
                  const isAnswered = q.selected_option_id !== null;
                  return (
                    <button
                      key={q.attempt_question_id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-9 rounded-md text-xs font-semibold tabular-nums border cursor-pointer ${
                        isCurrent
                          ? "border-[#1877F2] bg-[#1877F2] text-white"
                          : isAnswered
                            ? "border-[#16794A]/40 bg-[#16794A]/10 text-[#16794A]"
                            : "border-[#E2E7EF] bg-white text-[#172235]"
                      }`}
                    >
                      {String(q.position).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#5B6779] tabular-nums">
                Answered: {answeredCount} / {attempt.questions.length}
              </p>
              <Button variant="primary" className="w-full" onClick={() => setConfirmSubmit(true)}>
                Submit test
              </Button>
            </CardBody>
          </Card>
        </aside>
      </main>

      {/* Neutral Server-Issued Warning Modal */}
      {warningModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#14233B]/40 flex items-center justify-center p-4"
        >
          <Card className="max-w-md w-full">
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2 text-[#9A5B00] font-semibold">
                <AlertTriangle className="h-5 w-5" />
                <span>Assessment Notice</span>
              </div>
              <p className="text-sm text-[#172235] leading-relaxed">{warningModal}</p>
              <Button variant="primary" className="w-full" onClick={() => setWarningModal(null)}>
                Return to Assessment
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Fullscreen Lockdown Gate (hidden in Vitest initialState mode) */}
      {!initialState && !isFullscreen && !submittedPopup && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 bg-[#020617]/95 text-white flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-white/5 p-6 text-center space-y-4 backdrop-blur-xl">
            <h2 className="text-xl font-semibold">Secure Fullscreen Mode Required</h2>
            <p className="text-sm text-white/75 leading-relaxed">
              Close any other open tabs or applications. This assessment must be taken in
              fullscreen mode with copy/paste and tab switching disabled.
            </p>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => {
                void document.documentElement.requestFullscreen?.().catch(() => {
                  setIsFullscreen(true);
                });
              }}
            >
              Enter Fullscreen Exam Mode
            </Button>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {confirmSubmit && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#14233B]/40 flex items-center justify-center p-4"
        >
          <Card className="max-w-md w-full">
            <CardBody className="space-y-4">
              <h2 className="text-lg font-bold text-[#14233B]">Submit Assessment?</h2>
              <p className="text-sm text-[#5B6779]">
                You have answered {answeredCount} of {attempt.questions.length} questions.
                Submission is final.
              </p>
              <div className="flex items-center justify-end gap-3">
                <Button variant="secondary" onClick={() => setConfirmSubmit(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={() => void handleSubmit()}>
                  Confirm Submit
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Thank-You Modal after Submission */}
      {submittedPopup && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0F172A]/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <Card className="max-w-md w-full">
            <CardBody className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#16794A]/10 text-[#16794A]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-semibold text-[#14233B]">{submittedTitle}</h2>
              {submittedBadge && (
                <div className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                  {submittedBadge}
                </div>
              )}
              <p className="text-sm text-[#5B6779] leading-relaxed">{submittedMessage}</p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Button
                  variant="secondary"
                  className="w-full sm:w-auto"
                  onClick={() => navigate("/candidate/attempts", { replace: true })}
                >
                  View Attempt History
                </Button>
                <Button
                  variant="primary"
                  className="w-full sm:w-auto"
                  onClick={() => navigate("/candidate/dashboard", { replace: true })}
                >
                  Go to Dashboard
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CameraOff,
  CheckCircle2,
  Clock,
  Eye,
  Monitor,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import { StaffReportPublicationSection } from "./StaffReportPublicationSection";

export interface DossierEvidenceItem {
  evidence_id: string;
  event_id: string | null;
  evidence_type: string;
  confidence: number | null;
  camera_source: string;
  captured_at: string | null;
  received_at: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  storage_status: string;
  review_status: string;
  reviewer_id: string | null;
  reviewed_at: string | null;
  incident_number: number | null;
}

export interface CandidateDossierResponse {
  overview: {
    attempt_id: string;
    candidate_user_id: string;
    candidate_name: string | null;
    candidate_email: string;
    institution_name: string | null;
    programme: string | null;
    assessment_id: string;
    assessment_title: string;
    subject_name: string;
    started_at: string;
    submitted_at: string | null;
    duration_seconds: number | null;
    status: string;
    submission_reason: string | null;
    warning_count: number;
    review_status: string | null;
  };
  results: {
    score: number | null;
    max_score: number | null;
    correct_count: number | null;
    incorrect_count: number | null;
    unanswered_count: number | null;
    release_status: string | null;
    questions: {
      position: number;
      stem: string;
      marks: number;
      selected_option_id: string | null;
      correct_option_id: string | null;
      is_correct: boolean | null;
      options: { option_id: string; option_key: string; text: string }[];
    }[];
  };
  timeline: {
    id: string;
    category:
      | "CV_DETECTION"
      | "BROWSER_TELEMETRY"
      | "CAMERA_CONNECTIVITY"
      | "WARNING_ISSUED"
      | "HUMAN_REVIEW";
    event_type: string;
    source: string;
    timestamp: string;
    confidence: number | null;
    camera_source: string | null;
    warning_number: number | null;
    evidence_status: string | null;
    detail: string | null;
  }[];
  evidence_gallery: DossierEvidenceItem[];
  device_session: {
    camera_state: string | null;
    microphone_state: string | null;
    browser_mode: string | null;
    camera_disconnect_count: number;
    fullscreen_exit_count: number;
    visibility_hidden_count: number;
  };
  review_and_appeals: {
    case_id: string | null;
    priority: string | null;
    status: string | null;
    assigned_reviewer_id: string | null;
    decision: string | null;
    decision_reason: string | null;
    reviewed_at: string | null;
    created_at: string | null;
    history: {
      audit_id: string;
      action: string;
      actor_user_id: string | null;
      timestamp: string;
      decision: string | null;
      reason: string | null;
    }[];
    appeals: {
      id: string;
      reason: string;
      status: string;
      resolution: string | null;
      created_at: string;
    }[];
  };
}

type ReviewAction = "CONFIRMED" | "DISMISSED" | "INCONCLUSIVE" | "REQUEST_EXPLANATION";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

function formatDuration(sec: number | null): string {
  if (sec === null) return "In progress / Unavailable";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function EvidenceImageTile({
  ev,
  onInspect,
}: {
  ev: DossierEvidenceItem;
  onInspect: (ev: DossierEvidenceItem) => void;
}) {
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">(
    ev.storage_status === "AVAILABLE" ? "loading" : "error",
  );
  const imageUrl = `${API_BASE}/staff/evidence/${ev.evidence_id}`;

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden flex flex-col">
      <div className="relative aspect-video bg-[#F5F8FF] flex items-center justify-center border-b border-[#E2E8F0]">
        {ev.storage_status === "AVAILABLE" && loadState !== "error" ? (
          <>
            {loadState === "loading" && (
              <span className="text-xs text-[#5F6368]">Loading secure snapshot...</span>
            )}
            <img
              src={imageUrl}
              alt={`Evidence snapshot ${ev.evidence_type}`}
              onLoad={() => setLoadState("loaded")}
              onError={() => setLoadState("error")}
              className={`h-full w-full object-cover ${loadState === "loaded" ? "block" : "hidden"}`}
            />
            {loadState === "loaded" && (
              <button
                type="button"
                onClick={() => onInspect(ev)}
                className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#172B4D]/85 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1877F2] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Inspect</span>
              </button>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5 px-3 text-center text-xs text-[#5F6368]">
            <CameraOff className="h-5 w-5 text-[#94A3B8]" aria-hidden="true" />
            <span>
              {ev.storage_status === "DELETED"
                ? "Evidence deleted under retention policy"
                : "Evidence snapshot unavailable"}
            </span>
          </div>
        )}
      </div>
      <div className="p-3.5 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#172B4D]">
            {ev.incident_number ? `Incident #${ev.incident_number}` : ev.evidence_type}
          </span>
          <span className="rounded-full bg-[#F5F8FF] px-2 py-0.5 text-[11px] font-medium text-[#1877F2]">
            {ev.review_status}
          </span>
        </div>
        <p className="text-[#5F6368]">
          Type: <span className="text-[#172B4D] font-medium">{ev.evidence_type}</span> · Source:{" "}
          <span className="text-[#172B4D] font-medium">{ev.camera_source}</span>
        </p>
        <p className="text-[#5F6368]">
          Confidence:{" "}
          <span className="text-[#172B4D] font-medium tabular-nums">
            {ev.confidence !== null ? `${Math.round(ev.confidence * 100)}%` : "N/A"}
          </span>{" "}
          · Status: <span className="font-medium">{ev.storage_status}</span>
        </p>
        <p className="text-[11px] text-[#64748B] tabular-nums">
          {new Date(ev.captured_at ?? ev.received_at).toLocaleString()}
        </p>
      </div>
    </div>
  );
}

export function StaffExaminationDossierPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const queryClient = useQueryClient();

  const [selectedAction, setSelectedAction] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [lightboxEv, setLightboxEv] = useState<DossierEvidenceItem | null>(null);

  const dossierQuery = useQuery({
    queryKey: ["staff-examination-dossier", attemptId],
    queryFn: () =>
      apiRequest<CandidateDossierResponse>(`/staff/examination-attempts/${attemptId}/dossier`),
    enabled: Boolean(attemptId),
    retry: false,
  });

  const reviewMutation = useMutation({
    mutationFn: (payload: { action: ReviewAction; decision_reason: string }) =>
      apiRequest(`/staff/examination-attempts/${attemptId}/review`, {
        method: "POST",
        json: payload,
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      setSelectedAction(null);
      setReason("");
      setReviewFeedback({
        type: "ok",
        text: "Human review decision recorded and audited.",
      });
      void queryClient.invalidateQueries({ queryKey: ["staff-examination-dossier", attemptId] });
      void queryClient.invalidateQueries({ queryKey: ["staff-examination-attempts"] });
    },
    onError: (err) => {
      setConfirmOpen(false);
      setReviewFeedback({
        type: "err",
        text:
          err instanceof ApiClientError
            ? err.message
            : "Failed to record review decision. Please try again.",
      });
    },
  });

  const d = dossierQuery.data;

  return (
    <OperationsLayout title="Candidate Examination Dossier">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/operations/examinations"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1877F2] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Candidate Reports</span>
          </Link>
        </div>

        {dossierQuery.isLoading ? (
          <Card>
            <CardBody className="p-8 text-center text-sm text-[#5F6368]">
              Loading examination dossier...
            </CardBody>
          </Card>
        ) : dossierQuery.isError || !d ? (
          <Card>
            <CardBody className="p-8 text-center space-y-3">
              <AlertTriangle className="h-6 w-6 text-[#B42318] mx-auto" aria-hidden="true" />
              <p className="text-sm text-[#B42318]">
                {dossierQuery.error instanceof ApiClientError
                  ? dossierQuery.error.message
                  : "Unable to load examination dossier."}
              </p>
              <Button variant="secondary" size="sm" onClick={() => void dossierQuery.refetch()}>
                Retry
              </Button>
            </CardBody>
          </Card>
        ) : (
          <>
            {/* A. Candidate Overview */}
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#172B4D]">
                    {d.overview.candidate_name || "Candidate"} — {d.overview.assessment_title}
                  </h2>
                  <p className="text-xs text-[#5F6368]">
                    {d.overview.candidate_email} · {d.overview.institution_name || "Unassigned"} ·{" "}
                    {d.overview.subject_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#1877F2]">
                    Attempt: {d.overview.status}
                  </span>
                  <span className="rounded-full bg-[#F5F8FF] border border-[#CBD5E1] px-3 py-1 text-xs font-semibold text-[#172B4D]">
                    Review: {d.overview.review_status || "No Case"}
                  </span>
                </div>
              </CardHeader>
              <CardBody className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <p className="text-[#5F6368]">Attempt ID</p>
                  <p className="font-mono text-[#172B4D] truncate">{d.overview.attempt_id}</p>
                </div>
                <div>
                  <p className="text-[#5F6368]">Started</p>
                  <p className="font-medium text-[#172B4D]">
                    {new Date(d.overview.started_at).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-[#5F6368]">Submitted</p>
                  <p className="font-medium text-[#172B4D]">
                    {d.overview.submitted_at
                      ? new Date(d.overview.submitted_at).toLocaleString()
                      : "Not submitted"}
                  </p>
                </div>
                <div>
                  <p className="text-[#5F6368]">Duration &amp; Warnings</p>
                  <p className="font-medium text-[#172B4D]">
                    {formatDuration(d.overview.duration_seconds)} · {d.overview.warning_count}{" "}
                    warning(s)
                  </p>
                </div>
              </CardBody>
            </Card>

            {/* B. Assessment Results */}
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#172B4D]">Assessment Results</h3>
                <span className="text-xs font-semibold text-[#0F766E]">
                  Release: {d.results.release_status || "UNGRADED"}
                </span>
              </CardHeader>
              <CardBody className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Score</p>
                    <p className="text-lg font-bold text-[#172B4D] tabular-nums">
                      {d.results.score !== null && d.results.max_score !== null
                        ? `${d.results.score} / ${d.results.max_score}`
                        : "Pending"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Correct</p>
                    <p className="text-lg font-bold text-[#0F766E] tabular-nums">
                      {d.results.correct_count ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Incorrect</p>
                    <p className="text-lg font-bold text-[#B42318] tabular-nums">
                      {d.results.incorrect_count ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Unanswered</p>
                    <p className="text-lg font-bold text-[#475569] tabular-nums">
                      {d.results.unanswered_count ?? "—"}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
                  {d.results.questions.map((q) => (
                    <div key={q.position} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#172B4D]">
                          Q{q.position}. {q.stem}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            q.is_correct === true
                              ? "bg-[#CCFBF1] text-[#0F766E]"
                              : q.is_correct === false
                                ? "bg-red-100 text-[#B42318]"
                                : "bg-slate-100 text-[#475569]"
                          }`}
                        >
                          {q.is_correct === true
                            ? `+${q.marks}`
                            : q.is_correct === false
                              ? "Incorrect"
                              : "Unanswered"}
                        </span>
                      </div>
                      <p className="text-[#5F6368]">
                        Selected:{" "}
                        <span className="font-medium text-[#172B4D]">
                          {q.options.find((o) => o.option_id === q.selected_option_id)?.option_key ??
                            "None"}
                        </span>{" "}
                        · Correct:{" "}
                        <span className="font-medium text-[#0F766E]">
                          {q.options.find((o) => o.option_id === q.correct_option_id)?.option_key ??
                            "N/A"}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            {/* D. Evidence Gallery */}
            <Card>
              <CardHeader>
                <h3 className="text-base font-semibold text-[#172B4D]">
                  Evidence Gallery ({d.evidence_gallery.length})
                </h3>
                <p className="text-xs text-[#5F6368]">
                  Snapshots are supporting evidence only. An AI detection alone does not establish
                  misconduct.
                </p>
              </CardHeader>
              <CardBody>
                {d.evidence_gallery.length === 0 ? (
                  <p className="text-xs text-[#5F6368]">
                    No evidence snapshots recorded for this attempt.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {d.evidence_gallery.map((ev) => (
                      <EvidenceImageTile key={ev.evidence_id} ev={ev} onInspect={setLightboxEv} />
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>

            {/* C. Proctoring Timeline & E. Device/Session Info */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <h3 className="text-base font-semibold text-[#172B4D]">Proctoring Timeline</h3>
                </CardHeader>
                <CardBody>
                  {d.timeline.length === 0 ? (
                    <p className="text-xs text-[#5F6368]">No proctoring events recorded.</p>
                  ) : (
                    <ul className="space-y-3">
                      {d.timeline.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-lg border border-[#E2E8F0] p-3 text-xs flex flex-col gap-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#172B4D]">{item.event_type}</span>
                            <span className="rounded bg-[#F5F8FF] px-2 py-0.5 text-[10px] font-semibold text-[#1877F2]">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-[#5F6368]">
                            Source: {item.source}
                            {item.confidence !== null
                              ? ` · Confidence: ${Math.round(item.confidence * 100)}%`
                              : ""}
                            {item.camera_source ? ` · Camera: ${item.camera_source}` : ""}
                            {item.warning_number ? ` · Warning ${item.warning_number}` : ""}
                            {item.evidence_status ? ` · Evidence: ${item.evidence_status}` : ""}
                          </p>
                          <p className="text-[11px] text-[#64748B] flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>{new Date(item.timestamp).toLocaleString()}</span>
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader>
                  <h3 className="text-base font-semibold text-[#172B4D]">
                    Device &amp; Session Information
                  </h3>
                </CardHeader>
                <CardBody className="space-y-2.5 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                    <span className="text-[#5F6368] inline-flex items-center gap-1.5">
                      <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                      Browser Mode
                    </span>
                    <span className="font-medium text-[#172B4D]">
                      {d.device_session.browser_mode || "Not recorded"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                    <span className="text-[#5F6368]">Camera Readiness</span>
                    <span className="font-medium text-[#172B4D]">
                      {d.device_session.camera_state || "Not recorded"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                    <span className="text-[#5F6368]">Microphone Readiness</span>
                    <span className="font-medium text-[#172B4D]">
                      {d.device_session.microphone_state || "Not recorded"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                    <span className="text-[#5F6368]">Camera Disconnects</span>
                    <span className="font-medium text-[#172B4D] tabular-nums">
                      {d.device_session.camera_disconnect_count}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#E2E8F0]">
                    <span className="text-[#5F6368]">Fullscreen Exits</span>
                    <span className="font-medium text-[#172B4D] tabular-nums">
                      {d.device_session.fullscreen_exit_count}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-[#5F6368]">Tab / Visibility Switches</span>
                    <span className="font-medium text-[#172B4D] tabular-nums">
                      {d.device_session.visibility_hidden_count}
                    </span>
                  </div>
                </CardBody>
              </Card>
            </div>

            {/* F. Staff Review & Appeals + Human Review Actions */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#172B4D]">
                    Staff Review &amp; Human Decision
                  </h3>
                </div>
              </CardHeader>
              <CardBody className="space-y-5 text-xs">
                {reviewFeedback && (
                  <div
                    role={reviewFeedback.type === "err" ? "alert" : "status"}
                    className={`rounded-lg px-3.5 py-2.5 border ${
                      reviewFeedback.type === "ok"
                        ? "border-[#14B8A6]/40 bg-[#CCFBF1]/40 text-[#0F766E]"
                        : "border-red-300 bg-red-50 text-[#B42318]"
                    }`}
                  >
                    {reviewFeedback.text}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Case Status</p>
                    <p className="font-semibold text-[#172B4D]">
                      {d.review_and_appeals.status || "OPEN (Not yet reviewed)"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Current Decision</p>
                    <p className="font-semibold text-[#172B4D]">
                      {d.review_and_appeals.decision || "Pending human decision"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F5F8FF] p-3">
                    <p className="text-[#5F6368]">Candidate Appeals</p>
                    <p className="font-semibold text-[#172B4D]">
                      {d.review_and_appeals.appeals.length}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
                  <label
                    htmlFor="staff-review-reason"
                    className="block font-semibold text-[#172B4D]"
                  >
                    Reviewer Explanation (required, min 5 characters)
                  </label>
                  <textarea
                    id="staff-review-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Document your human review finding based on the evidence gallery and timeline..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs text-[#172B4D] focus:border-[#1877F2] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { action: "CONFIRMED", label: "Confirmed" },
                        { action: "DISMISSED", label: "Dismissed / False Positive" },
                        { action: "INCONCLUSIVE", label: "Inconclusive" },
                        { action: "REQUEST_EXPLANATION", label: "Request Candidate Explanation" },
                      ] as const
                    ).map((btn) => (
                      <Button
                        key={btn.action}
                        type="button"
                        variant={btn.action === "CONFIRMED" ? "primary" : "secondary"}
                        size="sm"
                        disabled={reason.trim().length < 5 || reviewMutation.isPending}
                        onClick={() => {
                          setSelectedAction(btn.action);
                          setConfirmOpen(true);
                        }}
                      >
                        {btn.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {d.review_and_appeals.history.length > 0 && (
                  <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
                    <p className="font-semibold text-[#172B4D]">Review Audit History</p>
                    <ul className="space-y-2">
                      {d.review_and_appeals.history.map((h) => (
                        <li
                          key={h.audit_id}
                          className="rounded-lg border border-[#E2E8F0] px-3 py-2 flex flex-wrap justify-between gap-2"
                        >
                          <span>
                            <strong>{h.decision || h.action}</strong>
                            {h.reason ? ` — ${h.reason}` : ""}
                          </span>
                          <span className="text-[#64748B]">
                            {new Date(h.timestamp).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardBody>
            </Card>

            {attemptId && (
              <StaffReportPublicationSection
                attemptId={attemptId}
                evidenceGallery={d.evidence_gallery}
              />
            )}
          </>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selectedAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172B4D]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-md bg-white">
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2 text-[#172B4D] font-semibold">
                <ShieldCheck className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
                <span>Confirm Human Review Action</span>
              </div>
              <p className="text-xs text-[#5F6368]">
                Record action <strong>{selectedAction}</strong> with your explanation? Original AI
                events and evidence remain preserved in the audit trail.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={reviewMutation.isPending}
                  onClick={() =>
                    reviewMutation.mutate({
                      action: selectedAction,
                      decision_reason: reason.trim(),
                    })
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{reviewMutation.isPending ? "Saving..." : "Confirm Decision"}</span>
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Evidence Lightbox Modal */}
      {lightboxEv && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0F172A]/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E8F0]">
              <span className="text-sm font-semibold text-[#172B4D]">
                {lightboxEv.evidence_type} · {lightboxEv.camera_source}
              </span>
              <button
                type="button"
                aria-label="Close evidence viewer"
                onClick={() => setLightboxEv(null)}
                className="text-[#5F6368] hover:text-[#172B4D] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-[#0F172A] flex items-center justify-center max-h-[75vh]">
              <img
                src={`${API_BASE}/staff/evidence/${lightboxEv.evidence_id}`}
                alt={`Full evidence snapshot ${lightboxEv.evidence_type}`}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </OperationsLayout>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Gavel, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import type { CandidateAppealDetailItem } from "../candidate-dashboard/CandidateAppealsPage";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface StaffAppealDossierResponse {
  appeal: CandidateAppealDetailItem;
  candidate_name: string | null;
  candidate_email: string;
  assessment_title: string;
  subject_name: string;
  attempt_status: string;
  published_report_status: string | null;
  published_report_at: string | null;
  published_report_sha256: string | null;
  original_review_case_id: string | null;
  original_review_status: string | null;
  original_review_decision: string | null;
  original_review_reason: string | null;
  original_reviewed_at: string | null;
  result_release_status: string | null;
  result_score: number | null;
  result_max_score: number | null;
  proctoring_events: Array<{
    id: string;
    event_type: string;
    source: string;
    confidence: number | null;
    timestamp: string;
  }>;
  evidence_items: Array<{
    evidence_id: string;
    event_id: string | null;
    evidence_type: string;
    camera_source: string;
    confidence: number | null;
    storage_status: string;
    review_status: string;
    captured_at: string | null;
  }>;
}

export function StaffAppealDossierPage() {
  const { appealId = "" } = useParams<{ appealId: string }>();
  const queryClient = useQueryClient();
  const [infoPrompt, setInfoPrompt] = useState("");
  const [decision, setDecision] = useState<"UPHELD" | "OVERTURNED" | "PARTIALLY_UPHELD" | "INCONCLUSIVE">("UPHELD");
  const [explanation, setExplanation] = useState("");
  const [supportingReasoning, setSupportingReasoning] = useState("");
  const [reopenReview, setReopenReview] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [generateRevised, setGenerateRevised] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const query = useQuery({
    queryKey: ["staff-appeal-dossier", appealId],
    queryFn: () => apiRequest<StaffAppealDossierResponse>(`/staff/appeals/${appealId}`),
    enabled: Boolean(appealId),
  });

  const openReviewMutation = useMutation({
    mutationFn: () =>
      apiRequest<CandidateAppealDetailItem>(`/staff/appeals/${appealId}/open-review`, {
        method: "POST",
      }),
    onSuccess: () => {
      setFeedback({ kind: "ok", text: "Appeal opened for staff review." });
      void queryClient.invalidateQueries({ queryKey: ["staff-appeal-dossier", appealId] });
    },
    onError: (err) => {
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to open review.",
      });
    },
  });

  const requestInfoMutation = useMutation({
    mutationFn: () =>
      apiRequest<CandidateAppealDetailItem>(`/staff/appeals/${appealId}/request-info`, {
        method: "POST",
        body: JSON.stringify({ prompt: infoPrompt.trim() }),
      }),
    onSuccess: () => {
      setInfoPrompt("");
      setFeedback({ kind: "ok", text: "Requested additional information from candidate." });
      void queryClient.invalidateQueries({ queryKey: ["staff-appeal-dossier", appealId] });
    },
    onError: (err) => {
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to request information.",
      });
    },
  });

  const decideMutation = useMutation({
    mutationFn: () =>
      apiRequest<CandidateAppealDetailItem>(`/staff/appeals/${appealId}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          decision_explanation: explanation.trim(),
          supporting_reasoning: supportingReasoning.trim() || null,
          confirm_decision: true,
          reopen_underlying_review: reopenReview,
          reopen_reason: reopenReview ? reopenReason.trim() : null,
          generate_revised_report: generateRevised,
        }),
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      setFeedback({ kind: "ok", text: `Appeal resolved with decision ${decision}.` });
      void queryClient.invalidateQueries({ queryKey: ["staff-appeal-dossier", appealId] });
    },
    onError: (err) => {
      setConfirmOpen(false);
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to record appeal decision.",
      });
    },
  });

  const d = query.data;

  return (
    <OperationsLayout title="Appeal Examination Dossier">
      <div className="space-y-6">
        <Link
          to="/operations/appeals"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1877F2] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Appeals Queue</span>
        </Link>

        {query.isLoading && <p className="text-xs text-[#5F6368]">Loading appeal dossier...</p>}
        {query.isError && <p className="text-xs text-[#B91C1C]">Unable to load appeal dossier.</p>}

        {d && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <h3 className="text-base font-semibold text-[#172B4D]">
                    A. Candidate &amp; Report Information
                  </h3>
                </CardHeader>
                <CardBody className="space-y-1.5 text-xs text-[#172B4D]">
                  <p>
                    <strong>Candidate:</strong> {d.candidate_name || d.candidate_email} (
                    {d.candidate_email})
                  </p>
                  <p>
                    <strong>Assessment:</strong> {d.assessment_title} ({d.subject_name})
                  </p>
                  <p>
                    <strong>Attempt Status:</strong> {d.attempt_status}
                  </p>
                  <p>
                    <strong>Published Report:</strong> {d.appeal.report_id || "None"} · v
                    {d.appeal.report_version || "-"} ({d.published_report_status || "N/A"})
                  </p>
                  <p>
                    <strong>Academic Result:</strong> {d.result_release_status || "N/A"}
                    {d.result_score !== null && d.result_max_score !== null
                      ? ` (${d.result_score} / ${d.result_max_score})`
                      : ""}
                  </p>
                </CardBody>
              </Card>

              <Card>
                <CardHeader>
                  <h3 className="text-base font-semibold text-[#172B4D]">
                    B &amp; D. Appeal &amp; Original Staff Decision
                  </h3>
                </CardHeader>
                <CardBody className="space-y-1.5 text-xs text-[#172B4D]">
                  <p>
                    <strong>Appeal Status:</strong> {d.appeal.status}{" "}
                    {d.appeal.decision ? `(${d.appeal.decision})` : ""}
                  </p>
                  <p>
                    <strong>Category:</strong> {d.appeal.appeal_category}
                  </p>
                  <p>
                    <strong>Candidate Reason:</strong> {d.appeal.reason}
                  </p>
                  {d.appeal.candidate_additional_info && (
                    <p>
                      <strong>Additional Candidate Info:</strong>{" "}
                      {d.appeal.candidate_additional_info}
                    </p>
                  )}
                  <hr className="my-2 border-[#E2E8F0]" />
                  <p>
                    <strong>Original ReviewCase Decision:</strong>{" "}
                    {d.original_review_decision || "N/A"} ({d.original_review_status || "N/A"})
                  </p>
                  <p>
                    <strong>Original Staff Explanation:</strong>{" "}
                    {d.original_review_reason || "None recorded"}
                  </p>
                </CardBody>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <h3 className="text-base font-semibold text-[#172B4D]">
                  C. Original Proctoring Evidence (Read-Only Preservation)
                </h3>
              </CardHeader>
              <CardBody className="space-y-3 text-xs">
                {d.evidence_items.length === 0 ? (
                  <p className="text-[#5F6368]">No evidence snapshots recorded for this attempt.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {d.evidence_items.map((ev) => (
                      <div
                        key={ev.evidence_id}
                        className="rounded-lg border border-[#E2E8F0] overflow-hidden"
                      >
                        {ev.storage_status === "AVAILABLE" ? (
                          <img
                            src={`${API_BASE}/staff/evidence/${ev.evidence_id}`}
                            alt={`Evidence ${ev.evidence_type}`}
                            className="w-full h-36 object-cover bg-[#0F172A]"
                          />
                        ) : (
                          <div className="h-36 bg-[#0F172A] text-white flex items-center justify-center text-[11px]">
                            Evidence unavailable ({ev.storage_status})
                          </div>
                        )}
                        <div className="p-2 space-y-0.5">
                          <p className="font-semibold text-[#172B4D]">
                            {ev.evidence_type} ({ev.camera_source})
                          </p>
                          <p className="text-[#5F6368]">Review: {ev.review_status}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gavel className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-[#172B4D]">
                      E &amp; F. Appeal Review &amp; Final Decision
                    </h3>
                  </div>
                  {d.appeal.status !== "RESOLVED" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={openReviewMutation.isPending}
                      onClick={() => openReviewMutation.mutate()}
                    >
                      <span>Open for Review</span>
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardBody className="space-y-4 text-xs">
                {feedback && (
                  <div
                    className={`rounded-lg border px-3 py-2 ${
                      feedback.kind === "ok"
                        ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                {d.appeal.status !== "RESOLVED" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <p className="font-semibold text-[#172B4D] flex items-center gap-1.5">
                        <MessageSquarePlus className="h-3.5 w-3.5 text-[#1877F2]" />
                        <span>Request More Information</span>
                      </p>
                      <textarea
                        rows={3}
                        value={infoPrompt}
                        onChange={(e) => setInfoPrompt(e.target.value)}
                        placeholder="Prompt the candidate for clarification (min 5 characters)..."
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={infoPrompt.trim().length < 5 || requestInfoMutation.isPending}
                        onClick={() => requestInfoMutation.mutate()}
                      >
                        <span>Send Information Request</span>
                      </Button>
                    </div>

                    <div className="space-y-3">
                      <p className="font-semibold text-[#172B4D]">Record Final Appeal Decision</p>
                      <select
                        aria-label="Appeal decision"
                        value={decision}
                        onChange={(e) => setDecision(e.target.value as typeof decision)}
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                      >
                        <option value="UPHELD">UPHELD (Original decision remains)</option>
                        <option value="OVERTURNED">OVERTURNED (Original decision reversed)</option>
                        <option value="PARTIALLY_UPHELD">PARTIALLY_UPHELD</option>
                        <option value="INCONCLUSIVE">INCONCLUSIVE</option>
                      </select>
                      <textarea
                        rows={3}
                        value={explanation}
                        onChange={(e) => setExplanation(e.target.value)}
                        placeholder="Candidate-safe decision explanation (min 10 characters)..."
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                      />
                      <textarea
                        rows={2}
                        value={supportingReasoning}
                        onChange={(e) => setSupportingReasoning(e.target.value)}
                        placeholder="Optional internal supporting reasoning..."
                        className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                      />
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={reopenReview}
                          onChange={(e) => setReopenReview(e.target.checked)}
                        />
                        <span>Explicitly reopen underlying ReviewCase</span>
                      </label>
                      {reopenReview && (
                        <input
                          type="text"
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          placeholder="Mandatory reopen reason (min 5 chars)..."
                          className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs"
                        />
                      )}
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={generateRevised}
                          onChange={(e) => setGenerateRevised(e.target.checked)}
                        />
                        <span>Generate revised draft report version</span>
                      </label>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={explanation.trim().length < 10}
                        onClick={() => setConfirmOpen(true)}
                      >
                        <span>Resolve Appeal</span>
                      </Button>
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </div>

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172B4D]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-md bg-white">
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2 text-[#172B4D] font-semibold">
                <ShieldCheck className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
                <span>Confirm Appeal Decision ({decision})</span>
              </div>
              <p className="text-xs text-[#5F6368]">
                This records an immutable appeal outcome in the audit trail without modifying the
                original academic score or deleting original evidence.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={decideMutation.isPending}
                  onClick={() => decideMutation.mutate()}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{decideMutation.isPending ? "Saving..." : "Confirm Decision"}</span>
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </OperationsLayout>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";
import { DeleteInterviewModal } from "./DeleteInterviewModal";
import type {
  InterviewDetail,
  PaginatedInterviews,
  RubricCategories,
  StaffDecision,
} from "./types";

const RUBRIC_LABELS: Array<{ key: keyof RubricCategories; label: string }> = [
  { key: "communication_clarity", label: "Communication Clarity" },
  { key: "role_knowledge", label: "Role Knowledge" },
  { key: "answer_accuracy", label: "Answer Accuracy" },
  { key: "project_understanding", label: "Project Understanding" },
  { key: "problem_solving", label: "Problem Solving" },
  { key: "explanation_quality", label: "Explanation Quality" },
];

export function StaffInterviewsPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [decision, setDecision] = useState<StaffDecision>("ACCEPTED");
  const [finalScore, setFinalScore] = useState<string>("");
  const [staffFeedback, setStaffFeedback] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const querySuffix = statusFilter ? `?limit=25&offset=0&status=${statusFilter}` : "?limit=25&offset=0";
  const { data: pageData, isLoading } = useQuery({
    queryKey: ["staff-interviews", statusFilter],
    queryFn: () => apiRequest<PaginatedInterviews>(`/admin/interviews${querySuffix}`),
  });
  const list = pageData?.items ?? [];

  const { data: detail } = useQuery({
    queryKey: ["staff-interview-detail", selectedId],
    queryFn: () => apiRequest<InterviewDetail>(`/admin/interviews/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  useEffect(() => {
    if (detail) {
      const base = detail.final_score ?? detail.ai_score;
      setFinalScore(base !== null ? String(base) : "7.0");
      setStaffFeedback(detail.staff_feedback ?? "");
      if (
        detail.staff_decision === "ACCEPTED" ||
        detail.staff_decision === "REJECTED" ||
        detail.staff_decision === "HOLD"
      ) {
        setDecision(detail.staff_decision);
      }
    }
  }, [detail]);

  const reviewMutation = useMutation({
    mutationFn: () =>
      apiRequest<InterviewDetail>(`/admin/interviews/${selectedId}/review`, {
        method: "POST",
        json: {
          staff_feedback: staffFeedback.trim() || "Reviewed by staff.",
          final_score: finalScore ? Number(finalScore) : null,
        },
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setNotice("Staff review notes saved. Ready to publish when finalized.");
      queryClient.invalidateQueries({ queryKey: ["staff-interviews"] });
      queryClient.invalidateQueries({ queryKey: ["staff-interview-detail", selectedId] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const publishMutation = useMutation({
    mutationFn: () =>
      apiRequest<InterviewDetail>(`/admin/interviews/${selectedId}/publish`, {
        method: "POST",
        json: {
          decision,
          final_score: finalScore ? Number(finalScore) : null,
          staff_feedback: staffFeedback.trim() || null,
        },
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setNotice("Result published, audit logged, and candidate notification sent.");
      queryClient.invalidateQueries({ queryKey: ["staff-interviews"] });
      queryClient.invalidateQueries({ queryKey: ["staff-interview-detail", selectedId] });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (interviewId: string) =>
      apiRequest<void>(`/admin/interviews/${interviewId}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteError(null);
      setDeleteModalOpen(false);
      setSelectedId(null);
      setNotice("Interview record permanently deleted and audit logged.");
      void queryClient.invalidateQueries({ queryKey: ["staff-interviews"] });
    },
    onError: (err: Error) => {
      setDeleteError(err.message || "Could not delete this interview record.");
    },
  });

  const isPublished = detail?.status === "PUBLISHED";
  const canReviewOrPublish =
    detail?.status === "AI_REVIEW_READY" || detail?.status === "STAFF_REVIEW";

  return (
    <OperationsLayout title="AI Interviews">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#202124]">AI Interview Review Queue</h1>
            <p className="mt-1 text-sm text-[#5F6368]">
              Inspect encrypted candidate transcripts, 6-category AI advisory rubrics, and publish
              final decisions.
            </p>
          </div>
          <select
            aria-label="Filter by interview status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm text-[#202124]"
          >
            <option value="">All Statuses ({pageData?.total ?? 0})</option>
            <option value="AI_REVIEW_READY">AI Review Ready</option>
            <option value="STAFF_REVIEW">Staff Review</option>
            <option value="PUBLISHED">Published</option>
            <option value="IN_PROGRESS">In Progress</option>
          </select>
        </div>

        {notice && (
          <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3 text-sm font-medium text-[#0F766E]">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Candidate Interview List */}
          <Card className="lg:col-span-5 p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#5F6368]">
              Candidate Sessions ({list.length})
            </h2>
            {isLoading ? (
              <p className="text-sm text-[#5F6368]">Loading interviews...</p>
            ) : list.length === 0 ? (
              <p className="text-sm text-[#5F6368]">No AI interviews match this filter.</p>
            ) : (
              <div className="space-y-2.5">
                {list.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setErrorMsg(null);
                      setSelectedId(item.id);
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                      selectedId === item.id
                        ? "border-[#1877F2] bg-[#E8F0FE]/50"
                        : "border-[#E2E8F0] hover:border-[#BFDBFE]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202124]">
                        {item.candidate_name || item.candidate_email || "Candidate"}
                      </span>
                      <span className="rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1877F2]">
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-[#5F6368]">
                      <span>{item.role_title || item.discipline}</span>
                      <span>
                        AI: {item.ai_score !== null ? `${item.ai_score}/10` : "Pending"}
                        {item.final_score !== null ? ` · Final: ${item.final_score}/10` : ""}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Right: Transcript, Evidence & Publish Controls */}
          <Card className="lg:col-span-7 p-6 space-y-5">
            {!detail ? (
              <div className="py-12 text-center text-sm text-[#5F6368]">
                Select a candidate interview on the left to inspect transcript and rubric report.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#202124]">
                      {detail.candidate_name} · {detail.role_title || detail.discipline}
                    </h2>
                    <p className="text-xs text-[#5F6368]">
                      {detail.candidate_email} · Language: {detail.language}
                      {detail.resume_filename ? ` · Resume: ${detail.resume_filename}` : ""}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#92400E]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI Score Advisory Only — Human Review Required</span>
                  </div>
                </div>

                {detail.ai_report && (
                  <div className="rounded-xl border border-[#BFDBFE] bg-[#E8F0FE]/35 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase text-[#1877F2]">
                        AI Advisory Rubric ({detail.ai_report.score}/10 · Confidence{" "}
                        {Math.round(detail.ai_report.confidence * 100)}%)
                      </span>
                      <span className="text-[11px] font-medium text-[#5F6368]">
                        v{detail.evaluation_version ?? 1}
                      </span>
                    </div>
                    <p className="text-sm text-[#202124]">{detail.ai_report.summary}</p>
                    {detail.ai_report.categories && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {RUBRIC_LABELS.map(({ key, label }) => (
                          <div
                            key={key}
                            className="rounded-lg border border-[#DBEAFE] bg-white px-2.5 py-1.5"
                          >
                            <div className="text-[11px] text-[#5F6368]">{label}</div>
                            <div className="text-sm font-semibold text-[#172B4D]">
                              {detail.ai_report?.categories?.[key]}/10
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {detail.ai_report.uncertainty_note && (
                      <p className="text-xs text-[#92400E]">
                        Uncertainty note: {detail.ai_report.uncertainty_note}
                      </p>
                    )}
                    {detail.ai_report.evidence_quotes.length > 0 && (
                      <div>
                        <div className="text-xs font-semibold text-[#5F6368]">
                          Transcript Evidence Quotes:
                        </div>
                        <ul className="mt-1 space-y-1 text-xs text-[#172B4D] italic">
                          {detail.ai_report.evidence_quotes.map((q) => (
                            <li key={q}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  {(() => {
                    const totalQ = detail.questions.length;
                    const passedQ = detail.questions.filter((q) => {
                      const t = (q.answer_transcript || "").trim().toLowerCase();
                      return (
                        t === "pass" ||
                        t === "skip" ||
                        t === "skip this question" ||
                        t === "next question" ||
                        t === "i pass" ||
                        t === "aage badho" ||
                        t === "skip karo"
                      );
                    }).length;
                    const unansweredQ = detail.questions.filter(
                      (q) => !q.answer_transcript || !q.answer_transcript.trim(),
                    ).length;
                    const answeredQ = Math.max(0, totalQ - passedQ - unansweredQ);
                    return (
                      <>
                        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                          <div className="text-[11px] text-[#5F6368]">Total Questions</div>
                          <div className="text-sm font-semibold text-[#172B4D]">{totalQ}</div>
                        </div>
                        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2">
                          <div className="text-[11px] text-[#166534]">Answered</div>
                          <div className="text-sm font-semibold text-[#166534]">{answeredQ}</div>
                        </div>
                        <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2">
                          <div className="text-[11px] text-[#92400E]">Passed</div>
                          <div className="text-sm font-semibold text-[#92400E]">{passedQ}</div>
                        </div>
                        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                          <div className="text-[11px] text-[#5F6368]">Unanswered</div>
                          <div className="text-sm font-semibold text-[#475569]">{unansweredQ}</div>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase text-[#5F6368]">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Full Q&amp;A Transcript ({detail.questions.length} questions)</span>
                  </div>
                  {detail.questions.map((q) => {
                    const norm = (q.answer_transcript || "").trim().toLowerCase();
                    const answerStatus = !norm
                      ? "NO_RESPONSE"
                      : norm === "pass" ||
                          norm === "skip" ||
                          norm === "skip this question" ||
                          norm === "next question" ||
                          norm === "i pass" ||
                          norm === "aage badho" ||
                          norm === "skip karo"
                        ? "PASSED"
                        : "ANSWERED";
                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FA] p-3 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-[#172B4D]">
                            Q{q.sequence_number}: {q.question_text}
                          </p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                answerStatus === "ANSWERED"
                                  ? "bg-[#DCFCE7] text-[#166534]"
                                  : answerStatus === "PASSED"
                                    ? "bg-[#FEF3C7] text-[#92400E]"
                                    : "bg-[#F1F5F9] text-[#475569]"
                              }`}
                            >
                              {answerStatus}
                            </span>
                            {q.difficulty_level && (
                              <span className="rounded-full bg-[#E8F0FE] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#1877F2]">
                                {q.difficulty_level}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-[#202124]">
                          <strong>Candidate:</strong>{" "}
                          {q.answer_transcript || "(No response recorded)"}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Staff Review & Publish Form */}
                <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#5F6368] mb-1">
                        Decision
                      </label>
                      <select
                        value={decision}
                        disabled={isPublished}
                        onChange={(e) => setDecision(e.target.value as StaffDecision)}
                        className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm disabled:opacity-60"
                      >
                        <option value="ACCEPTED">Accepted</option>
                        <option value="HOLD">Hold (Follow-up)</option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5F6368] mb-1">
                        Final Score (0–10)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        disabled={isPublished}
                        value={finalScore}
                        onChange={(e) => setFinalScore(e.target.value)}
                        className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-sm disabled:opacity-60"
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    disabled={isPublished}
                    value={staffFeedback}
                    onChange={(e) => setStaffFeedback(e.target.value)}
                    placeholder="Staff review notes and feedback for the candidate..."
                    className="w-full rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3 text-sm disabled:opacity-60"
                  />
                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={!canReviewOrPublish || reviewMutation.isPending}
                      onClick={() => reviewMutation.mutate()}
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>{reviewMutation.isPending ? "Saving..." : "Save Staff Review"}</span>
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      disabled={!canReviewOrPublish || publishMutation.isPending}
                      onClick={() => publishMutation.mutate()}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isPublished
                          ? "Already Published"
                          : publishMutation.isPending
                            ? "Publishing..."
                            : "Publish Result"}
                      </span>
                    </Button>
                    {detail.status !== "IN_PROGRESS" && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-sm font-medium text-[#DC2626] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Delete Interview</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <DeleteInterviewModal
        open={deleteModalOpen && Boolean(detail)}
        title={detail ? detail.role_title || detail.discipline : ""}
        subtitle={
          detail
            ? `${detail.discipline} · ${new Date(detail.created_at).toLocaleDateString()}`
            : undefined
        }
        status={detail?.status}
        description="This permanently removes the interview record, encrypted transcripts, and staff/AI evaluations from the platform. An audit log entry will be kept."
        confirmLabel="Delete Interview"
        isPending={deleteMutation.isPending}
        error={deleteError}
        onClose={() => {
          if (!deleteMutation.isPending) {
            setDeleteModalOpen(false);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          if (detail) deleteMutation.mutate(detail.id);
        }}
      />
    </OperationsLayout>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, History } from "lucide-react";
import { Suspense, lazy, useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";

const SubjectPerformanceChart = lazy(() =>
  import("./SubjectPerformanceChart").then((m) => ({
    default: m.SubjectPerformanceChart,
  })),
);
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";

interface CandidateAttemptItem {
  attempt_id: string;
  assignment_id: string;
  assessment_id: string;
  assessment_title: string;
  subject_name: string;
  status: string;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  warning_count: number;
  score: number | null;
  max_score: number | null;
  release_status: string | null;
  review_status: string | null;
}

interface CandidateAnalyticsResponse {
  released_count: number;
  overall_average_percentage: number;
  subjects: {
    subject_name: string;
    attempts_count: number;
    average_percentage: number;
    total_correct: number;
    total_incorrect: number;
    total_unanswered: number;
  }[];
}

export function CandidateAttemptsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"ALL" | "ACTIVE" | "COMPLETED">("ALL");
  const [appealAttemptId, setAppealAttemptId] = useState<string | null>(null);
  const [appealReason, setAppealReason] = useState("");
  const [appealError, setAppealError] = useState<string | null>(null);
  const [appealSuccess, setAppealSuccess] = useState<string | null>(null);

  const attemptsQuery = useQuery({
    queryKey: ["candidate-attempts"],
    queryFn: () => apiRequest<CandidateAttemptItem[]>("/candidate/attempts"),
    retry: false,
  });

  const analyticsQuery = useQuery({
    queryKey: ["candidate-analytics"],
    queryFn: () => apiRequest<CandidateAnalyticsResponse>("/candidate/analytics"),
    retry: false,
  });

  const appealMutation = useMutation({
    mutationFn: ({ attemptId, reason }: { attemptId: string; reason: string }) =>
      apiRequest(`/attempts/${attemptId}/appeals`, {
        method: "POST",
        json: { reason },
      }),
    onSuccess: () => {
      setAppealAttemptId(null);
      setAppealReason("");
      setAppealError(null);
      setAppealSuccess("Appeal submitted for human review.");
      queryClient.invalidateQueries({ queryKey: ["candidate-appeals"] });
    },
    onError: (err) => {
      setAppealError(
        err instanceof ApiClientError ? err.message : "Unable to submit appeal. Please try again.",
      );
    },
  });

  const attempts = attemptsQuery.data ?? [];
  const filtered = attempts.filter((a) => {
    const isActive = a.status === "IN_PROGRESS" || a.status === "CREATED";
    if (filter === "ACTIVE") return isActive;
    if (filter === "COMPLETED") return !isActive;
    return true;
  });

  return (
    <PortalLayout title="Attempts & Results">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#14233B]">Attempts &amp; Results</h2>
            <p className="mt-1 text-sm text-[#5B6779]">
              Resume active exams, review released scores, and submit integrity appeals.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[#E2E7EF] bg-white p-1">
            {(["ALL", "ACTIVE", "COMPLETED"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  filter === tab
                    ? "bg-[#1877F2] text-white"
                    : "text-[#5B6779] hover:text-[#14233B]"
                }`}
              >
                {tab === "ALL" ? "All" : tab === "ACTIVE" ? "In Progress" : "Completed"}
              </button>
            ))}
          </div>
        </div>

        {appealSuccess && (
          <div
            role="status"
            className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-4 py-3 text-sm text-[#16794A]"
          >
            {appealSuccess}
          </div>
        )}

        {analyticsQuery.data && analyticsQuery.data.released_count > 0 && (
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#14233B]">
                  Published Subject-Wise Performance Analytics
                </h3>
              </div>
              <span className="text-xs font-semibold text-[#16794A] tabular-nums">
                Overall Avg: {analyticsQuery.data.overall_average_percentage}%
              </span>
            </CardHeader>
            <CardBody className="grid gap-6 lg:grid-cols-12 items-center">
              <div className="lg:col-span-7 h-56 w-full">
                <Suspense
                  fallback={
                    <div className="h-full w-full rounded-lg bg-[#F5F8FF] animate-pulse" />
                  }
                >
                  <SubjectPerformanceChart subjects={analyticsQuery.data.subjects} />
                </Suspense>
              </div>
              <div className="lg:col-span-5 flex flex-col gap-2.5">
                {analyticsQuery.data.subjects.map((sub) => (
                  <div
                    key={sub.subject_name}
                    className="rounded-lg border border-[#E2E7EF] px-3.5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#14233B]">{sub.subject_name}</p>
                      <p className="text-[#5B6779] tabular-nums">
                        {sub.total_correct} correct · {sub.total_incorrect} wrong ·{" "}
                        {sub.total_unanswered} skipped
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[#1877F2] tabular-nums">
                      {sub.average_percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#14233B]">Attempt History</h3>
            </div>
            <span className="text-xs text-[#5B6779] tabular-nums">{filtered.length} shown</span>
          </CardHeader>
          <CardBody>
            {attemptsQuery.isLoading ? (
              <p className="text-sm text-[#5B6779]">Loading attempt history...</p>
            ) : filtered.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm text-[#5B6779]">
                  No attempts match this filter yet. Start an assessment from My Assessments.
                </p>
                <Link to="/candidate/assessments" className="mt-3 inline-block">
                  <Button variant="primary" size="sm">
                    Browse My Assessments
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E7EF] text-xs uppercase tracking-wider text-[#64748B]">
                      <th className="pb-2.5 pr-4 font-medium">Assessment</th>
                      <th className="pb-2.5 pr-4 font-medium">Status</th>
                      <th className="pb-2.5 pr-4 font-medium">Score</th>
                      <th className="pb-2.5 pr-4 font-medium">Warnings</th>
                      <th className="pb-2.5 pr-4 font-medium">Started</th>
                      <th className="pb-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.map((attempt) => (
                      <tr key={attempt.attempt_id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#14233B]">{attempt.assessment_title}</p>
                          <p className="text-xs text-[#5B6779]">{attempt.subject_name}</p>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#14233B]">
                            {attempt.status}
                          </span>
                          {attempt.review_status && (
                            <span className="ml-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              Review: {attempt.review_status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 tabular-nums">
                          {attempt.score !== null && attempt.max_score !== null
                            ? `${attempt.score} / ${attempt.max_score}`
                            : attempt.release_status === "PENDING_RELEASE"
                              ? "Pending Release"
                              : "—"}
                        </td>
                        <td className="py-3 pr-4 tabular-nums text-[#5B6779]">
                          {attempt.warning_count}
                        </td>
                        <td className="py-3 pr-4 text-xs text-[#5B6779]">
                          {new Date(attempt.started_at).toLocaleString()}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {attempt.status === "IN_PROGRESS" || attempt.status === "CREATED" ? (
                              <Link to={`/candidate/exam/${attempt.attempt_id}`}>
                                <Button variant="primary" size="sm">
                                  Resume
                                </Button>
                              </Link>
                            ) : (
                              <>
                                <Link to={`/candidate/exam/${attempt.attempt_id}/result`}>
                                  <Button variant="secondary" size="sm">
                                    Result
                                  </Button>
                                </Link>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setAppealAttemptId(attempt.attempt_id);
                                    setAppealError(null);
                                  }}
                                >
                                  Appeal
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {appealAttemptId && (
              <div className="mt-4 rounded-xl border border-[#1877F2]/30 bg-[#1877F2]/[0.03] p-4">
                <h4 className="text-sm font-semibold text-[#14233B]">
                  Submit Integrity / Attempt Appeal
                </h4>
                <p className="mt-0.5 text-xs text-[#5B6779]">
                  Provide context for human review (e.g., power outage, network disconnect, or false flag).
                </p>
                {appealError && (
                  <p className="mt-2 text-xs text-[#B42318]" role="alert">
                    {appealError}
                  </p>
                )}
                <textarea
                  rows={3}
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Describe what occurred during your assessment..."
                  className="mt-2 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B] focus:border-[#1877F2] focus:outline-none"
                />
                <div className="mt-3 flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setAppealAttemptId(null);
                      setAppealReason("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={appealReason.trim().length < 10 || appealMutation.isPending}
                    onClick={() =>
                      appealMutation.mutate({
                        attemptId: appealAttemptId,
                        reason: appealReason.trim(),
                      })
                    }
                  >
                    {appealMutation.isPending ? "Submitting..." : "Submit Appeal"}
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </PortalLayout>
  );
}

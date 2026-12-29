import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileCheck2, MessageSquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import type { CandidateReportItem } from "./CandidateReportsPage";

export interface CandidateAppealDetailItem {
  id: string;
  attempt_id: string;
  report_id: string | null;
  report_version: number | null;
  assessment_title: string;
  appeal_category: string;
  reason: string;
  incident_references: string[];
  status: string;
  decision: string | null;
  decision_explanation: string | null;
  info_request_prompt: string | null;
  candidate_additional_info: string | null;
  status_history: Array<{
    from_status: string | null;
    to_status: string;
    actor_user_id: string;
    note: string;
    timestamp: string;
  }>;
  resolved_at: string | null;
  created_at: string;
  deadline_note: string;
}

const APPEAL_CATEGORIES = [
  { value: "INCORRECT_PROCTORING_DETECTION", label: "Incorrect Proctoring Detection" },
  { value: "EVIDENCE_DOES_NOT_SUPPORT_DECISION", label: "Evidence Does Not Support the Decision" },
  { value: "WRONG_EXAMINATION_OUTCOME", label: "Wrong Examination Outcome" },
  { value: "TECHNICAL_ISSUE", label: "Technical Issue During Assessment" },
  { value: "OTHER", label: "Other" },
] as const;

const STATUS_STYLE: Record<string, string> = {
  SUBMITTED: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  OPEN: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  UNDER_REVIEW: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  REQUEST_MORE_INFORMATION: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
  RESOLVED: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
};

export function CandidateAppealsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedReportId, setSelectedReportId] = useState(searchParams.get("reportId") || "");
  const [category, setCategory] = useState<string>("INCORRECT_PROCTORING_DETECTION");
  const [reason, setReason] = useState("");
  const [incidentRefs, setIncidentRefs] = useState("");
  const [infoInputs, setInfoInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const paramReport = searchParams.get("reportId");
    if (paramReport) setSelectedReportId(paramReport);
  }, [searchParams]);

  const appealsQuery = useQuery({
    queryKey: ["candidate-appeals-detailed"],
    queryFn: () => apiRequest<CandidateAppealDetailItem[]>("/candidate/appeals/detailed"),
    retry: false,
  });

  const reportsQuery = useQuery({
    queryKey: ["candidate-reports"],
    queryFn: () => apiRequest<CandidateReportItem[]>("/candidate/reports"),
    retry: false,
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      apiRequest<CandidateAppealDetailItem>("/candidate/appeals", {
        method: "POST",
        body: JSON.stringify({
          report_id: selectedReportId,
          appeal_category: category,
          reason: reason.trim(),
          incident_references: incidentRefs
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          idempotency_key: `appeal-${selectedReportId}-${category}`,
        }),
      }),
    onSuccess: () => {
      setReason("");
      setIncidentRefs("");
      setError(null);
      setSuccess("Appeal submitted and queued for human staff review.");
      void queryClient.invalidateQueries({ queryKey: ["candidate-appeals-detailed"] });
    },
    onError: (err) => {
      setSuccess(null);
      setError(
        err instanceof ApiClientError ? err.message : "Unable to submit appeal. Please try again.",
      );
    },
  });

  const provideInfoMutation = useMutation({
    mutationFn: ({ appealId, additionalInfo }: { appealId: string; additionalInfo: string }) =>
      apiRequest<CandidateAppealDetailItem>(`/candidate/appeals/${appealId}/provide-info`, {
        method: "POST",
        body: JSON.stringify({ additional_info: additionalInfo }),
      }),
    onSuccess: (_res, vars) => {
      setInfoInputs((prev) => ({ ...prev, [vars.appealId]: "" }));
      setError(null);
      setSuccess("Additional information submitted. Your appeal is back under staff review.");
      void queryClient.invalidateQueries({ queryKey: ["candidate-appeals-detailed"] });
    },
    onError: (err) => {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to submit additional information.",
      );
    },
  });

  const appeals = appealsQuery.data ?? [];
  const publishedReports = reportsQuery.data ?? [];

  return (
    <PortalLayout title="Appeals & Reviews">
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-xl font-semibold text-[#14233B]">Appeals &amp; Human Reviews</h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            Submit an appeal against an officially published examination report. Submitting an appeal
            does not alter your original report or stored evidence.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#14233B]">Submitted Appeals</h3>
            </CardHeader>
            <CardBody>
              {appealsQuery.isLoading ? (
                <p className="text-sm text-[#5B6779]">Loading appeals...</p>
              ) : appealsQuery.isError ? (
                <p className="text-sm text-[#B91C1C]">
                  Unable to load appeals right now. Please refresh to retry.
                </p>
              ) : appeals.length === 0 ? (
                <div className="flex items-start gap-2.5 text-sm text-[#5B6779]">
                  <CheckCircle2 className="h-4 w-4 text-[#16794A] mt-0.5 shrink-0" />
                  <span>No appeals submitted yet.</span>
                </div>
              ) : (
                <div className="divide-y divide-[#E2E7EF]">
                  {appeals.map((appeal) => (
                    <div key={appeal.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#14233B]">
                            {appeal.assessment_title}
                            {appeal.report_version ? ` (Report v${appeal.report_version})` : ""}
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Category: {appeal.appeal_category} · Submitted{" "}
                            {new Date(appeal.created_at).toLocaleString()}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            STATUS_STYLE[appeal.status] || "bg-[#F1F5F9] text-[#475569]"
                          }`}
                        >
                          {appeal.status}
                        </span>
                      </div>

                      <p className="text-xs text-[#172235]">{appeal.reason}</p>

                      {appeal.status === "REQUEST_MORE_INFORMATION" && (
                        <div className="rounded-lg border border-[#FED7AA] bg-[#FFF7ED] p-3 space-y-2 text-xs">
                          <p className="font-semibold text-[#9A3412] flex items-center gap-1.5">
                            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Staff Requested Additional Information</span>
                          </p>
                          {appeal.info_request_prompt && (
                            <p className="text-[#7C2D12]">{appeal.info_request_prompt}</p>
                          )}
                          <textarea
                            rows={2}
                            value={infoInputs[appeal.id] || ""}
                            onChange={(e) =>
                              setInfoInputs((prev) => ({ ...prev, [appeal.id]: e.target.value }))
                            }
                            placeholder="Provide requested clarification (min 5 characters)..."
                            className="w-full rounded-lg border border-[#FDBA74] bg-white px-2.5 py-1.5 text-xs text-[#14233B]"
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={
                              (infoInputs[appeal.id] || "").trim().length < 5 ||
                              provideInfoMutation.isPending
                            }
                            onClick={() =>
                              provideInfoMutation.mutate({
                                appealId: appeal.id,
                                additionalInfo: (infoInputs[appeal.id] || "").trim(),
                              })
                            }
                          >
                            <span>Submit Clarification</span>
                          </Button>
                        </div>
                      )}

                      {appeal.decision && (
                        <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-2.5 text-xs text-[#065F46]">
                          <p className="font-semibold">Final Decision: {appeal.decision}</p>
                          {appeal.decision_explanation && (
                            <p className="mt-0.5">{appeal.decision_explanation}</p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">Submit Report Appeal</h3>
            </CardHeader>
            <CardBody>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitMutation.mutate();
                }}
              >
                <div>
                  <label
                    htmlFor="appeal-report-select"
                    className="block text-xs font-semibold text-[#14233B] mb-1"
                  >
                    Published Examination Report
                  </label>
                  <select
                    id="appeal-report-select"
                    value={selectedReportId}
                    onChange={(e) => setSelectedReportId(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#14233B]"
                    required
                  >
                    <option value="">Select a published report...</option>
                    {publishedReports.map((rep) => (
                      <option key={rep.id} value={rep.id}>
                        {rep.assessment_title} (v{rep.report_version})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="appeal-category-select"
                    className="block text-xs font-semibold text-[#14233B] mb-1"
                  >
                    Appeal Category
                  </label>
                  <select
                    id="appeal-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#14233B]"
                  >
                    {APPEAL_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="appeal-incidents-input"
                    className="block text-xs font-semibold text-[#14233B] mb-1"
                  >
                    Relevant Incident References (Optional, comma-separated)
                  </label>
                  <input
                    id="appeal-incidents-input"
                    type="text"
                    value={incidentRefs}
                    onChange={(e) => setIncidentRefs(e.target.value)}
                    placeholder="e.g. INC-001, INC-002"
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#14233B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appeal-reason-input"
                    className="block text-xs font-semibold text-[#14233B] mb-1"
                  >
                    Detailed Explanation (min 10 characters)
                  </label>
                  <textarea
                    id="appeal-reason-input"
                    rows={4}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain clearly why you are challenging the report decision..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#14233B]"
                    required
                  />
                </div>

                <p className="text-[11px] text-[#64748B]">
                  No fixed appeal submission deadline is currently configured by the institution.
                </p>

                {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
                {success && <p className="text-xs text-[#065F46]">{success}</p>}

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!selectedReportId || reason.trim().length < 10 || submitMutation.isPending}
                >
                  <span>{submitMutation.isPending ? "Submitting..." : "Submit Appeal"}</span>
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </PortalLayout>
  );
}

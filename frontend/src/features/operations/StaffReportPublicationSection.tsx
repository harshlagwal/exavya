import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  FileText,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import type { DossierEvidenceItem } from "./StaffExaminationDossierPage";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface ReportEligibility {
  eligible_for_publication: boolean;
  eligible_for_draft: boolean;
  blocking_reasons: string[];
  attempt_status: string;
  release_status: string | null;
  review_status: string | null;
  review_decision: string | null;
}

export interface ReportVersionItem {
  id: string;
  attempt_id: string;
  candidate_user_id: string;
  report_version: number;
  report_status: string;
  pdf_sha256: string;
  pdf_size_bytes: number;
  selected_evidence_ids: string[];
  release_status_snapshot: string | null;
  review_decision_snapshot: string | null;
  staff_explanation_snapshot: string | null;
  publication_reason: string | null;
  revocation_reason: string | null;
  generated_at: string;
  published_at: string | null;
  superseded_at: string | null;
  revoked_at: string | null;
  retention_until: string;
}

export interface StaffAttemptReportOverview {
  eligibility: ReportEligibility;
  reports: ReportVersionItem[];
}

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  READY_FOR_PUBLICATION: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  PUBLISHED: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
  SUPERSEDED: "bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]",
  REVOKED: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
};

export function StaffReportPublicationSection({
  attemptId,
  evidenceGallery,
}: {
  attemptId: string;
  evidenceGallery: DossierEvidenceItem[];
}) {
  const queryClient = useQueryClient();
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [staffExplanation, setStaffExplanation] = useState("");
  const [publishTarget, setPublishTarget] = useState<ReportVersionItem | null>(null);
  const [publishReason, setPublishReason] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<ReportVersionItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const reportQuery = useQuery({
    queryKey: ["staff-attempt-reports", attemptId],
    queryFn: () =>
      apiRequest<StaffAttemptReportOverview>(`/staff/examination-attempts/${attemptId}/reports`),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest<ReportVersionItem>(`/staff/examination-attempts/${attemptId}/reports/draft`, {
        method: "POST",
        body: JSON.stringify({
          selected_evidence_ids: selectedEvidenceIds,
          staff_explanation: staffExplanation.trim() || null,
        }),
      }),
    onSuccess: (created) => {
      setFeedback({
        kind: "ok",
        text: `Generated report draft v${created.report_version} (${created.report_status}).`,
      });
      void queryClient.invalidateQueries({ queryKey: ["staff-attempt-reports", attemptId] });
    },
    onError: (err) => {
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to generate report draft.",
      });
    },
  });

  const publishMutation = useMutation({
    mutationFn: ({ reportId, reason }: { reportId: string; reason: string }) =>
      apiRequest<ReportVersionItem>(
        `/staff/examination-attempts/${attemptId}/reports/${reportId}/publish`,
        {
          method: "POST",
          body: JSON.stringify({
            publication_reason: reason,
            confirm_publication: true,
          }),
        },
      ),
    onSuccess: (published) => {
      setPublishTarget(null);
      setPublishReason("");
      setFeedback({
        kind: "ok",
        text: `Report v${published.report_version} published to Candidate Portal.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["staff-attempt-reports", attemptId] });
    },
    onError: (err) => {
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to publish report.",
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({ reportId, reason }: { reportId: string; reason: string }) =>
      apiRequest<ReportVersionItem>(
        `/staff/examination-attempts/${attemptId}/reports/${reportId}/revoke`,
        {
          method: "POST",
          body: JSON.stringify({ revocation_reason: reason }),
        },
      ),
    onSuccess: (revoked) => {
      setRevokeTarget(null);
      setRevokeReason("");
      setFeedback({
        kind: "ok",
        text: `Report v${revoked.report_version} has been revoked.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["staff-attempt-reports", attemptId] });
    },
    onError: (err) => {
      setFeedback({
        kind: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to revoke report.",
      });
    },
  });

  const toggleEvidence = (id: string) => {
    setSelectedEvidenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const data = reportQuery.data;
  const availableEvidence = evidenceGallery.filter((ev) => ev.storage_status === "AVAILABLE");

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#172B4D]">Report &amp; Publication</h3>
          </div>
          {data && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                data.eligibility.eligible_for_publication
                  ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                  : "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
              }`}
            >
              {data.eligibility.eligible_for_publication
                ? "Eligible for Publication"
                : "Not Yet Eligible"}
            </span>
          )}
        </div>
      </CardHeader>
      <CardBody className="space-y-4 text-xs">
        {reportQuery.isLoading && <p className="text-[#5F6368]">Loading report status...</p>}
        {reportQuery.isError && (
          <p className="text-[#B91C1C]">Unable to load report &amp; publication metadata.</p>
        )}

        {data && (
          <>
            {data.eligibility.blocking_reasons.length > 0 && (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 space-y-1">
                <p className="font-semibold text-[#92400E] flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Publication Prerequisites Remaining</span>
                </p>
                <ul className="list-disc pl-5 text-[#78350F] space-y-0.5">
                  {data.eligibility.blocking_reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="font-semibold text-[#172B4D]">
                  Select Candidate-Shareable Evidence ({selectedEvidenceIds.length} selected)
                </p>
                {availableEvidence.length === 0 ? (
                  <p className="text-[#5F6368]">No available evidence snapshots for this attempt.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-lg border border-[#E2E8F0] p-2.5">
                    {availableEvidence.map((ev) => (
                      <label
                        key={ev.evidence_id}
                        className="flex items-center justify-between gap-2 cursor-pointer rounded px-2 py-1 hover:bg-[#F5F8FF]"
                      >
                        <span className="flex items-center gap-2 text-[#172B4D]">
                          <input
                            type="checkbox"
                            checked={selectedEvidenceIds.includes(ev.evidence_id)}
                            onChange={() => toggleEvidence(ev.evidence_id)}
                          />
                          <span>
                            {ev.evidence_type} ({ev.camera_source}) · {ev.review_status}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#64748B]">
                          {ev.captured_at ? new Date(ev.captured_at).toLocaleTimeString() : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="report-staff-explanation"
                  className="block font-semibold text-[#172B4D]"
                >
                  Candidate-Safe Explanation (Optional Override)
                </label>
                <textarea
                  id="report-staff-explanation"
                  rows={3}
                  value={staffExplanation}
                  onChange={(e) => setStaffExplanation(e.target.value)}
                  placeholder="Optional candidate-safe summary for Section E of the PDF..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#172B4D] focus:border-[#1877F2] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!data.eligibility.eligible_for_draft || generateMutation.isPending}
                    onClick={() => generateMutation.mutate()}
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {generateMutation.isPending
                        ? "Generating PDF..."
                        : data.reports.length > 0
                          ? "Create New Report Version"
                          : "Generate Draft PDF"}
                    </span>
                  </Button>
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  feedback.kind === "ok"
                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                    : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="space-y-2">
              <p className="font-semibold text-[#172B4D]">Report Versions</p>
              {data.reports.length === 0 ? (
                <p className="text-[#5F6368]">Status: Not Generated.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#475569]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Version</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                        <th className="px-3 py-2 font-semibold">Result Snapshot</th>
                        <th className="px-3 py-2 font-semibold">Generated</th>
                        <th className="px-3 py-2 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.reports.map((rep) => (
                        <tr key={rep.id}>
                          <td className="px-3 py-2 font-semibold text-[#172B4D]">
                            v{rep.report_version}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                STATUS_BADGE[rep.report_status] || "bg-[#F1F5F9] text-[#475569]"
                              }`}
                            >
                              {rep.report_status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-[#5F6368]">
                            {rep.release_status_snapshot || "N/A"} ·{" "}
                            {rep.review_decision_snapshot || "N/A"}
                          </td>
                          <td className="px-3 py-2 text-[#5F6368]">
                            {new Date(rep.generated_at).toLocaleString()}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={`${API_BASE}/staff/examination-attempts/${attemptId}/reports/${rep.id}/preview`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-medium text-[#172B4D] hover:bg-[#F5F8FF]"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Preview PDF</span>
                              </a>
                              {(rep.report_status === "DRAFT" ||
                                rep.report_status === "READY_FOR_PUBLICATION") && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={!data.eligibility.eligible_for_publication}
                                  onClick={() => setPublishTarget(rep)}
                                >
                                  <Send className="h-3 w-3" aria-hidden="true" />
                                  <span>Publish</span>
                                </Button>
                              )}
                              {rep.report_status === "PUBLISHED" && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setRevokeTarget(rep)}
                                >
                                  <Ban className="h-3 w-3" aria-hidden="true" />
                                  <span>Revoke</span>
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </CardBody>

      {/* Publish Confirmation Modal */}
      {publishTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172B4D]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-md bg-white">
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2 text-[#172B4D] font-semibold">
                <ShieldCheck className="h-5 w-5 text-[#1877F2]" aria-hidden="true" />
                <span>Confirm Official Report Publication (v{publishTarget.report_version})</span>
              </div>
              <p className="text-xs text-[#5F6368]">
                Once published, this PDF version becomes immutable and visible in the candidate&apos;s
                portal. Any prior published version will be marked superseded.
              </p>
              <textarea
                rows={3}
                value={publishReason}
                onChange={(e) => setPublishReason(e.target.value)}
                placeholder="Enter publication approval reason (min 5 characters)..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#172B4D]"
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setPublishTarget(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={publishReason.trim().length < 5 || publishMutation.isPending}
                  onClick={() =>
                    publishMutation.mutate({
                      reportId: publishTarget.id,
                      reason: publishReason.trim(),
                    })
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{publishMutation.isPending ? "Publishing..." : "Confirm Publish"}</span>
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {revokeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172B4D]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-md bg-white">
            <CardBody className="space-y-4">
              <div className="flex items-center gap-2 text-[#991B1B] font-semibold">
                <Ban className="h-5 w-5" aria-hidden="true" />
                <span>Revoke Published Report (v{revokeTarget.report_version})</span>
              </div>
              <p className="text-xs text-[#5F6368]">
                Revoking removes candidate access to this report immediately and records an audit
                event.
              </p>
              <textarea
                rows={3}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Enter revocation reason (min 5 characters)..."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#172B4D]"
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setRevokeTarget(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={revokeReason.trim().length < 5 || revokeMutation.isPending}
                  onClick={() =>
                    revokeMutation.mutate({
                      reportId: revokeTarget.id,
                      reason: revokeReason.trim(),
                    })
                  }
                >
                  <span>{revokeMutation.isPending ? "Revoking..." : "Confirm Revoke"}</span>
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </Card>
  );
}

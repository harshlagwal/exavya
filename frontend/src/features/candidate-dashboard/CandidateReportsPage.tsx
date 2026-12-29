import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileText, Gavel, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface CandidateReportItem {
  id: string;
  attempt_id: string;
  assessment_title: string;
  subject_name: string;
  attempt_date: string;
  report_version: number;
  report_status: string;
  published_at: string;
  review_decision: string | null;
  staff_explanation: string | null;
  release_status: string | null;
  score: number | null;
  max_score: number | null;
  pdf_sha256: string;
  pdf_size_bytes: number;
  selected_evidence_count: number;
}

export function CandidateReportsPage() {
  const [selectedReport, setSelectedReport] = useState<CandidateReportItem | null>(null);

  const reportsQuery = useQuery({
    queryKey: ["candidate-reports"],
    queryFn: () => apiRequest<CandidateReportItem[]>("/candidate/reports"),
  });

  const detailQuery = useQuery({
    queryKey: ["candidate-report-detail", selectedReport?.id],
    enabled: selectedReport !== null,
    queryFn: () =>
      apiRequest<CandidateReportItem>(`/candidate/reports/${selectedReport?.id}`),
  });

  const activeDetail = detailQuery.data ?? selectedReport;

  return (
    <PortalLayout title="Examination Reports">
      <div className="space-y-6">
        {reportsQuery.isLoading && (
          <Card>
            <CardBody className="text-sm text-[#5B6779]">
              Loading your published examination reports...
            </CardBody>
          </Card>
        )}

        {reportsQuery.isError && (
          <Card>
            <CardBody className="text-sm text-[#B91C1C]">
              Unable to load examination reports right now. Please try again.
            </CardBody>
          </Card>
        )}

        {reportsQuery.data && reportsQuery.data.length === 0 && (
          <Card>
            <CardBody className="py-10 text-center space-y-2">
              <FileText className="h-8 w-8 text-[#1877F2] mx-auto" aria-hidden="true" />
              <p className="text-base font-semibold text-[#172B4D]">
                No published examination reports yet
              </p>
              <p className="text-sm text-[#5B6779] max-w-md mx-auto">
                Official reports appear here only after staff review and formal publication
                approval.
              </p>
            </CardBody>
          </Card>
        )}

        {reportsQuery.data && reportsQuery.data.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reportsQuery.data.map((rep) => (
              <Card key={rep.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#1877F2]">{rep.subject_name}</p>
                      <h2 className="text-base font-semibold text-[#172B4D]">
                        {rep.assessment_title}
                      </h2>
                    </div>
                    <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46]">
                      {rep.report_status} · v{rep.report_version}
                    </span>
                  </div>
                </CardHeader>
                <CardBody className="space-y-3 text-xs text-[#5B6779]">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[11px] text-[#64748B]">Attempt Date</span>
                      <span className="font-medium text-[#172B4D]">
                        {new Date(rep.attempt_date).toLocaleDateString()}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#64748B]">Published</span>
                      <span className="font-medium text-[#172B4D]">
                        {new Date(rep.published_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#64748B]">Review Outcome</span>
                      <span className="font-medium text-[#172B4D]">
                        {rep.review_decision || "NO_REVIEW_REQUIRED"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#64748B]">Result</span>
                      <span className="font-medium text-[#172B4D]">
                        {rep.release_status === "RELEASED" &&
                        rep.score !== null &&
                        rep.max_score !== null
                          ? `${rep.score} / ${rep.max_score}`
                          : "Pending Release"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedReport(rep)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview Summary</span>
                    </Button>
                    <Link
                      to={`/candidate/appeals?reportId=${rep.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#172B4D] hover:bg-[#F5F8FF]"
                    >
                      <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Submit Appeal</span>
                    </Link>
                    <a
                      href={`${API_BASE}/candidate/reports/${rep.id}/download`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1877F2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1565D8]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download PDF</span>
                    </a>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </div>

      {activeDetail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172B4D]/50 flex items-center justify-center p-4"
        >
          <Card className="w-full max-w-lg bg-white">
            <CardBody className="space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#172B4D]">
                  <ShieldCheck className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <span>
                    {activeDetail.assessment_title} (v{activeDetail.report_version})
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close report summary"
                  onClick={() => setSelectedReport(null)}
                  className="text-[#5B6779] hover:text-[#172B4D] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 text-[#172B4D]">
                <p>
                  <strong>Report ID:</strong> {activeDetail.id}
                </p>
                <p>
                  <strong>Final Review Decision:</strong>{" "}
                  {activeDetail.review_decision || "NO_REVIEW_REQUIRED"}
                </p>
                {activeDetail.staff_explanation && (
                  <p>
                    <strong>Staff Explanation:</strong> {activeDetail.staff_explanation}
                  </p>
                )}
                <p>
                  <strong>Included Evidence Photographs:</strong>{" "}
                  {activeDetail.selected_evidence_count}
                </p>
                <p className="text-[11px] text-[#64748B] break-all">
                  <strong>PDF SHA-256:</strong> {activeDetail.pdf_sha256}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" size="sm" onClick={() => setSelectedReport(null)}>
                  Close
                </Button>
                <a
                  href={`${API_BASE}/candidate/reports/${activeDetail.id}/download`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1877F2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1565D8]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Official PDF</span>
                </a>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </PortalLayout>
  );
}

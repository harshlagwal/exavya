import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  RefreshCw,
  Search,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { ApiClientError, apiRequest } from "../../lib/api/client";

export interface ExaminationSummaryMetrics {
  total_attempts: number;
  completed_attempts: number;
  pending_review: number;
  under_review: number;
  additional_info_requested: number;
  reviewed_cases: number;
}

export interface ExaminationAttemptRow {
  attempt_id: string;
  candidate_user_id: string;
  candidate_name: string | null;
  candidate_email: string;
  institution_id: string | null;
  institution_name: string | null;
  programme: string | null;
  assessment_id: string;
  assessment_title: string;
  subject_name: string;
  started_at: string;
  submitted_at: string | null;
  duration_seconds: number | null;
  status: string;
  score: number | null;
  max_score: number | null;
  warning_count: number;
  evidence_count: number;
  evidence_available_count: number;
  evidence_failed_count: number;
  review_case_id: string | null;
  review_status: string | null;
  review_decision: string | null;
}

export interface ExaminationAttemptsResponse {
  summary: ExaminationSummaryMetrics;
  items: ExaminationAttemptRow[];
  total: number;
  page: number;
  page_size: int;
  total_pages: number;
}

type int = number;

const FILTER_OPTIONS = [
  { key: "ALL", label: "All Attempts" },
  { key: "PENDING_REVIEW", label: "Pending Review" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "REVIEWED", label: "Reviewed" },
  { key: "REPEATED_ALERTS", label: "Repeated Alerts" },
  { key: "EVIDENCE_AVAILABLE", label: "Evidence Available" },
  { key: "EVIDENCE_UNAVAILABLE", label: "Evidence Unavailable" },
  { key: "COMPLETED", label: "Completed" },
] as const;

export function StaffExaminationsPage() {
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState<"started_at" | "warning_count" | "score">("started_at");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  const queryParams = new URLSearchParams({
    filter_status: filterStatus,
    sort_by: sortBy,
    sort_dir: sortDir,
    page: String(page),
    page_size: "15",
  });
  if (search.trim()) queryParams.set("search", search.trim());
  if (dateFrom) queryParams.set("date_from", dateFrom);
  if (dateTo) queryParams.set("date_to", dateTo);

  const attemptsQuery = useQuery({
    queryKey: [
      "staff-examination-attempts",
      filterStatus,
      search,
      dateFrom,
      dateTo,
      sortBy,
      sortDir,
      page,
    ],
    queryFn: () =>
      apiRequest<ExaminationAttemptsResponse>(
        `/staff/examination-attempts?${queryParams.toString()}`,
      ),
    retry: false,
  });

  const summary = attemptsQuery.data?.summary;

  return (
    <OperationsLayout title="Examination Management — Candidate Reports">
      <div className="space-y-6">
        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: "Total Attempts", value: summary?.total_attempts ?? 0, tone: "text-[#172B4D]" },
            { label: "Completed", value: summary?.completed_attempts ?? 0, tone: "text-[#1877F2]" },
            { label: "Pending Review", value: summary?.pending_review ?? 0, tone: "text-amber-700" },
            { label: "Under Review", value: summary?.under_review ?? 0, tone: "text-[#B42318]" },
            {
              label: "Info Requested",
              value: summary?.additional_info_requested ?? 0,
              tone: "text-[#1D4ED8]",
            },
            { label: "Reviewed Cases", value: summary?.reviewed_cases ?? 0, tone: "text-[#0F766E]" },
          ].map((m) => (
            <Card key={m.label}>
              <CardBody className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
                  {m.label}
                </p>
                <p className={`mt-1.5 text-2xl font-bold tabular-nums ${m.tone}`}>
                  {attemptsQuery.isLoading ? "—" : m.value}
                </p>
              </CardBody>
            </Card>
          ))}
        </div>

        {/* Filters & Search */}
        <Card>
          <CardHeader className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#172B4D]">Candidate Reports</h2>
                <p className="text-xs text-[#5F6368]">
                  Inspect examination outcomes, proctoring timelines, and private evidence snapshots.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void attemptsQuery.refetch()}
                disabled={attemptsQuery.isFetching}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${attemptsQuery.isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setFilterStatus(opt.key);
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    filterStatus === opt.key
                      ? "bg-[#1877F2] text-white"
                      : "bg-[#F5F8FF] text-[#172B4D] hover:bg-[#E8F0FE]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
              <div className="lg:col-span-2 relative">
                <Search
                  className="h-4 w-4 text-[#5F6368] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search candidate or assessment"
                  placeholder="Search candidate, email, or assessment..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-[#DADCE0] bg-white pl-9 pr-3 py-2 text-xs text-[#172B4D] focus:border-[#1877F2] focus:outline-none"
                />
              </div>
              <input
                type="date"
                aria-label="From date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#172B4D]"
              />
              <input
                type="date"
                aria-label="To date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#172B4D]"
              />
              <select
                aria-label="Sort attempts"
                value={`${sortBy}:${sortDir}`}
                onChange={(e) => {
                  const [col, dir] = e.target.value.split(":") as [
                    "started_at" | "warning_count" | "score",
                    "desc" | "asc",
                  ];
                  setSortBy(col);
                  setSortDir(dir);
                  setPage(1);
                }}
                className="rounded-lg border border-[#DADCE0] bg-white px-3 py-2 text-xs text-[#172B4D]"
              >
                <option value="started_at:desc">Newest First</option>
                <option value="started_at:asc">Oldest First</option>
                <option value="warning_count:desc">Most Warnings</option>
                <option value="score:desc">Highest Score</option>
                <option value="score:asc">Lowest Score</option>
              </select>
            </div>
          </CardHeader>

          <CardBody className="p-0">
            {attemptsQuery.isLoading ? (
              <div className="p-8 text-center text-sm text-[#5F6368]">
                Loading examination attempts...
              </div>
            ) : attemptsQuery.isError ? (
              <div className="p-8 text-center space-y-3">
                <AlertTriangle className="h-6 w-6 text-[#B42318] mx-auto" aria-hidden="true" />
                <p className="text-sm text-[#B42318]">
                  {attemptsQuery.error instanceof ApiClientError
                    ? attemptsQuery.error.message
                    : "Unable to load examination attempts."}
                </p>
                <Button variant="secondary" size="sm" onClick={() => void attemptsQuery.refetch()}>
                  Retry
                </Button>
              </div>
            ) : !attemptsQuery.data || attemptsQuery.data.items.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FileSearch className="h-7 w-7 text-[#94A3B8] mx-auto" aria-hidden="true" />
                <p className="text-sm font-medium text-[#172B4D]">
                  No examination attempts match the selected filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F5F8FF] text-[#5F6368] uppercase tracking-wider border-y border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Candidate</th>
                      <th className="px-4 py-3 font-semibold">Institution</th>
                      <th className="px-4 py-3 font-semibold">Assessment</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Warnings</th>
                      <th className="px-4 py-3 font-semibold">Evidence</th>
                      <th className="px-4 py-3 font-semibold">Review</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {attemptsQuery.data.items.map((item) => (
                      <tr key={item.attempt_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#172B4D]">
                            {item.candidate_name || "Candidate"}
                          </p>
                          <p className="text-[11px] text-[#5F6368]">{item.candidate_email}</p>
                        </td>
                        <td className="px-4 py-3 text-[#475569]">
                          {item.institution_name || "Unassigned"}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#172B4D]">{item.assessment_title}</p>
                          <p className="text-[11px] text-[#5F6368]">{item.subject_name}</p>
                        </td>
                        <td className="px-4 py-3 text-[#475569] tabular-nums whitespace-nowrap">
                          {new Date(item.started_at).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              item.status === "UNDER_REVIEW"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-[#E8F0FE] text-[#1877F2]"
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#172B4D] tabular-nums">
                          {item.score !== null && item.max_score !== null
                            ? `${item.score} / ${item.max_score}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <span
                            className={
                              item.warning_count >= 3
                                ? "font-bold text-[#B42318]"
                                : item.warning_count > 0
                                  ? "font-semibold text-amber-700"
                                  : "text-[#5F6368]"
                            }
                          >
                            {item.warning_count}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {item.evidence_available_count > 0 ? (
                            <span className="inline-flex rounded-full bg-[#CCFBF1] px-2 py-0.5 text-[11px] font-medium text-[#0F766E]">
                              {item.evidence_available_count} Snapshot(s)
                            </span>
                          ) : item.evidence_failed_count > 0 ? (
                            <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                              Unavailable ({item.evidence_failed_count})
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">None</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#475569]">
                          {item.review_decision ?? item.review_status ?? "No Case"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/operations/examinations/${item.attempt_id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#172B4D] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1877F2] transition-colors whitespace-nowrap"
                          >
                            Open Dossier
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            {attemptsQuery.data && attemptsQuery.data.total > 0 && (
              <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#5F6368]">
                <span>
                  Page {attemptsQuery.data.page} of {attemptsQuery.data.total_pages} (
                  {attemptsQuery.data.total} total)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= attemptsQuery.data.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </OperationsLayout>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Gavel, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";

export interface StaffAppealsListResponse {
  summary: {
    total_appeals: number;
    newly_submitted: number;
    under_review: number;
    awaiting_info: number;
    resolved: number;
    overturned: number;
  };
  total: number;
  page: number;
  page_size: number;
  items: Array<{
    appeal_id: string;
    attempt_id: string;
    report_id: string | null;
    report_version: number | null;
    candidate_user_id: string;
    candidate_name: string | null;
    candidate_email: string;
    assessment_title: string;
    appeal_category: string;
    status: string;
    decision: string | null;
    assigned_reviewer_id: string | null;
    submitted_at: string;
    resolved_at: string | null;
  }>;
}

export function StaffAppealsPage() {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ["staff-appeals", statusFilter, search, dateFrom, dateTo, page],
    queryFn: () => {
      const params = new URLSearchParams({
        status_filter: statusFilter,
        page: String(page),
        page_size: "20",
      });
      if (search.trim()) params.set("search", search.trim());
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);
      return apiRequest<StaffAppealsListResponse>(`/staff/appeals?${params.toString()}`);
    },
  });

  const s = query.data?.summary;

  return (
    <OperationsLayout title="Appeals Management">
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: "Total Appeals", value: s?.total_appeals ?? 0 },
            { label: "Newly Submitted", value: s?.newly_submitted ?? 0 },
            { label: "Under Review", value: s?.under_review ?? 0 },
            { label: "Awaiting Info", value: s?.awaiting_info ?? 0 },
            { label: "Resolved", value: s?.resolved ?? 0 },
            { label: "Overturned", value: s?.overturned ?? 0 },
          ].map((metric) => (
            <Card key={metric.label}>
              <CardBody className="py-3 px-4">
                <p className="text-[11px] font-medium text-[#5F6368]">{metric.label}</p>
                <p className="mt-1 text-xl font-bold text-[#172B4D] tabular-nums">{metric.value}</p>
              </CardBody>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Gavel className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#172B4D]">Staff Appeal Queue</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search candidate or exam..."
                    className="rounded-lg border border-[#CBD5E1] pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  aria-label="Filter appeal status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="REQUEST_MORE_INFORMATION">Awaiting Candidate Info</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
                <input
                  type="date"
                  aria-label="From date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-lg border border-[#CBD5E1] px-2 py-1.5 text-xs"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="rounded-lg border border-[#CBD5E1] px-2 py-1.5 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardBody>
            {query.isLoading && <p className="text-xs text-[#5F6368]">Loading appeals...</p>}
            {query.isError && (
              <p className="text-xs text-[#B91C1C]">Unable to load appeal queue.</p>
            )}
            {query.data && query.data.items.length === 0 && (
              <p className="text-xs text-[#5F6368]">No appeals match the selected filters.</p>
            )}
            {query.data && query.data.items.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Candidate</th>
                      <th className="px-3 py-2 font-semibold">Assessment</th>
                      <th className="px-3 py-2 font-semibold">Category</th>
                      <th className="px-3 py-2 font-semibold">Submitted</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Decision</th>
                      <th className="px-3 py-2 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {query.data.items.map((item) => (
                      <tr key={item.appeal_id}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#172B4D]">
                            {item.candidate_name || item.candidate_email}
                          </div>
                          <div className="text-[11px] text-[#64748B]">{item.candidate_email}</div>
                        </td>
                        <td className="px-3 py-2 text-[#172B4D]">{item.assessment_title}</td>
                        <td className="px-3 py-2 text-[#5F6368]">{item.appeal_category}</td>
                        <td className="px-3 py-2 text-[#5F6368]">
                          {new Date(item.submitted_at).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#1877F2]">{item.status}</td>
                        <td className="px-3 py-2 text-[#172B4D]">{item.decision || "-"}</td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/operations/appeals/${item.appeal_id}`}
                            className="inline-flex items-center rounded-md bg-[#1877F2] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1565D8]"
                          >
                            Inspect Appeal
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </OperationsLayout>
  );
}

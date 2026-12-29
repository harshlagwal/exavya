import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, EyeOff, RotateCcw, Star } from "lucide-react";
import { useState } from "react";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";
import {
  HIDE_REASON_OPTIONS,
  type HideReasonCategory,
  type ModerationAction,
  RATING_OPTIONS,
  type StaffFeedbackSummary,
} from "./types";

export function StaffFeedbackPage() {
  const queryClient = useQueryClient();
  const [targetFilter, setTargetFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [hideReasons, setHideReasons] = useState<Record<string, HideReasonCategory>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (targetFilter) params.set("target_type", targetFilter);
  if (statusFilter) params.set("moderation_status", statusFilter);
  if (fromDate) params.set("from_date", `${fromDate}T00:00:00Z`);
  if (toDate) params.set("to_date", `${toDate}T23:59:59Z`);

  const queryString = params.toString();
  const summaryQuery = useQuery({
    queryKey: ["staff-feedback", queryString],
    queryFn: () =>
      apiRequest<StaffFeedbackSummary>(
        `/admin/feedback${queryString ? `?${queryString}` : ""}`,
      ),
  });

  const moderateMutation = useMutation({
    mutationFn: (vars: { id: string; action: ModerationAction; reason?: HideReasonCategory }) =>
      apiRequest(`/admin/feedback/${vars.id}/moderate`, {
        method: "POST",
        json: { action: vars.action, reason: vars.reason ?? null },
      }),
    onSuccess: (_data, vars) => {
      setErrorMsg(null);
      setNotice(
        vars.action === "APPROVE"
          ? "Review approved (visible publicly only if candidate granted permission)."
          : vars.action === "HIDE"
            ? "Review hidden and audit logged."
            : "Review unpublished and returned to Pending.",
      );
      void queryClient.invalidateQueries({ queryKey: ["staff-feedback"] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Could not update feedback status.");
    },
  });

  const data = summaryQuery.data;
  const maxBucket = Math.max(1, ...(data?.distribution.map((d) => d.count) ?? [1]));

  return (
    <OperationsLayout title="Feedback">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-[#172B4D]">Candidate Feedback &amp; Reviews</h1>
          <p className="mt-1 text-sm text-[#5B6779]">
            Anonymous feedback across exams and AI interviews. Candidate identity and scores are
            hidden here, and candidate text cannot be edited.
          </p>
        </div>

        {/* Summary KPIs + Rating Distribution */}
        <div className="grid gap-4 md:grid-cols-12">
          <Card className="p-5 md:col-span-4 flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6779]">
              Average Rating (All Submissions)
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-bold text-[#172B4D] tabular-nums">
                {data ? data.average_rating.toFixed(2) : "—"}
              </span>
              <span className="text-sm text-[#5B6779]">/ 5</span>
            </div>
            <p className="mt-1 text-xs text-[#5B6779] tabular-nums">
              {data?.total_ratings ?? 0} total ratings · {data?.distinct_candidates ?? 0} distinct
              candidates
            </p>
          </Card>

          <Card className="p-5 md:col-span-8 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6779]">
              Rating Distribution
            </p>
            {[5, 4, 3, 2, 1].map((rating) => {
              const bucket = data?.distribution.find((d) => d.rating === rating);
              const count = bucket?.count ?? 0;
              const pct = Math.round((count / maxBucket) * 100);
              const label = RATING_OPTIONS.find((o) => o.value === rating)?.label ?? rating;
              return (
                <div key={rating} className="flex items-center gap-3 text-xs">
                  <span className="w-20 font-medium text-[#172B4D]">{label}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-[#1877F2]"
                    />
                  </div>
                  <span className="w-8 text-right font-semibold text-[#475569] tabular-nums">
                    {count}
                  </span>
                </div>
              );
            })}
          </Card>
        </div>

        {/* Filters */}
        <Card className="p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#5B6779] mb-1">Type</label>
            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#172B4D]"
            >
              <option value="">All types</option>
              <option value="EXAM">Exam</option>
              <option value="INTERVIEW">AI Interview</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5B6779] mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#172B4D]"
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="HIDDEN">Hidden</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5B6779] mb-1">From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#172B4D]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5B6779] mb-1">To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#172B4D]"
            />
          </div>
        </Card>

        {notice && (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs text-[#065F46]">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]"
          >
            {errorMsg}
          </div>
        )}

        {/* Anonymous Comment List */}
        <Card className="divide-y divide-[#E2E8F0]">
          {summaryQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-[#5B6779]">Loading feedback...</div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5B6779]">
              No feedback matches the current filters.
            </div>
          ) : (
            data.items.map((item) => {
              const selectedReason = hideReasons[item.id] ?? "IRRELEVANT";
              return (
                <div key={item.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-semibold text-[#1877F2]">
                        <Star className="h-3 w-3 fill-[#1877F2]" aria-hidden="true" />
                        <span>{item.overall_rating}/5</span>
                      </span>
                      <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                        {item.target_type}
                      </span>
                      <span className="rounded-full border border-[#CBD5E1] px-2 py-0.5 text-[10px] font-semibold text-[#172B4D]">
                        {item.moderation_status}
                      </span>
                      {item.moderation_reason && (
                        <span className="text-[11px] text-[#64748B]">
                          ({item.moderation_reason})
                        </span>
                      )}
                      {item.publish_permission ? (
                        <span className="text-[11px] font-medium text-[#0F766E]">
                          Candidate allowed publishing
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#64748B]">Private only</span>
                      )}
                    </div>
                    <span className="text-xs text-[#64748B]">
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  {item.contains_pii && (
                    <div
                      role="alert"
                      className="inline-flex items-center gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-xs font-medium text-[#92400E]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Possible email address or phone number detected — review before approving.
                      </span>
                    </div>
                  )}

                  <p className="text-sm text-[#172B4D] leading-relaxed whitespace-pre-wrap break-words">
                    {item.comment || <span className="italic text-[#94A3B8]">No written comment.</span>}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {item.moderation_status !== "APPROVED" && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={moderateMutation.isPending}
                        onClick={() =>
                          moderateMutation.mutate({ id: item.id, action: "APPROVE" })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve</span>
                      </Button>
                    )}

                    {item.moderation_status === "APPROVED" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={moderateMutation.isPending}
                        onClick={() =>
                          moderateMutation.mutate({ id: item.id, action: "UNPUBLISH" })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unpublish</span>
                      </Button>
                    )}

                    <select
                      aria-label="Hide reason category"
                      value={selectedReason}
                      onChange={(e) =>
                        setHideReasons((prev) => ({
                          ...prev,
                          [item.id]: e.target.value as HideReasonCategory,
                        }))
                      }
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#172B4D]"
                    >
                      {HIDE_REASON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={moderateMutation.isPending}
                      onClick={() =>
                        moderateMutation.mutate({
                          id: item.id,
                          action: "HIDE",
                          reason: selectedReason,
                        })
                      }
                    >
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hide</span>
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </Card>
      </div>
    </OperationsLayout>
  );
}

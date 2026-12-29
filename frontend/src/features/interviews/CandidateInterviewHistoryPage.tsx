import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Mic, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";
import { DeleteInterviewModal } from "./DeleteInterviewModal";
import type { InterviewSummary, PaginatedInterviews } from "./types";

function statusTone(status: string): string {
  switch (status) {
    case "PUBLISHED":
      return "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]";
    case "AI_REVIEW_READY":
      return "bg-[#E8F0FE] text-[#1877F2] border-[#BFDBFE]";
    case "READY":
    case "IN_PROGRESS":
      return "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]";
    case "CANCELLED":
      return "bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]";
    default:
      return "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]";
  }
}

export function CandidateInterviewHistoryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<InterviewSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["interviews-history"],
    queryFn: () => apiRequest<PaginatedInterviews>("/interviews?limit=50&offset=0"),
  });

  const deleteMutation = useMutation({
    mutationFn: (interviewId: string) =>
      apiRequest<void>(`/interviews/${interviewId}/history`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteError(null);
      setDeleteTarget(null);
      setNotice("Interview record deleted from your history.");
      void queryClient.invalidateQueries({ queryKey: ["interviews-history"] });
      void queryClient.invalidateQueries({ queryKey: ["candidate-interviews"] });
    },
    onError: (err: Error) => {
      setDeleteError(err.message || "Could not delete this interview record.");
    },
  });

  const history = data?.items ?? [];

  return (
    <PortalLayout title="Interview History">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#172B4D]">
              My Interview History
            </h1>
            <p className="mt-1 text-sm text-[#5B6779]">
              Review past AI interviews, resume active sessions, or inspect published scorecards.
            </p>
          </div>
          <Link to="/candidate/interview">
            <Button variant="primary" size="sm">
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>New AI Interview</span>
            </Button>
          </Link>
        </div>

        {notice && (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#065F46]">
            {notice}
          </div>
        )}

        <Card className="overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-[#5B6779]">Loading interview history…</div>
          ) : isError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[#B42318]">Could not load your interview history.</p>
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : history.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] text-[#1877F2]">
                <Mic className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#172B4D]">No AI interviews yet</p>
              <p className="mx-auto max-w-sm text-xs text-[#5B6779] leading-relaxed">
                Start your first interview session to see transcripts, status updates, and
                staff-reviewed scorecards here.
              </p>
              <Link to="/candidate/interview" className="inline-block pt-1">
                <Button variant="primary" size="sm">
                  Start AI Interview
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-[#F8FAFC] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/candidate/interview?interviewId=${item.id}`)}
                    className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#172B4D]">
                          {item.role_title || item.discipline}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone(item.status)}`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#5B6779]">
                        {item.discipline} · {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {item.status === "PUBLISHED" && item.final_score !== null && (
                        <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                          Score: {item.final_score}/10
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1877F2]">
                        {item.status === "READY" || item.status === "IN_PROGRESS" ? "Resume" : "Open"}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>

                  {item.status !== "IN_PROGRESS" && (
                    <button
                      type="button"
                      aria-label={`Delete ${item.role_title || item.discipline} interview`}
                      title="Delete from history"
                      onClick={(e) => {
                        e.stopPropagation();
                        setNotice(null);
                        setDeleteError(null);
                        setDeleteTarget(item);
                      }}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <DeleteInterviewModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? deleteTarget.role_title || deleteTarget.discipline : ""}
        subtitle={
          deleteTarget
            ? `${deleteTarget.discipline} · ${new Date(deleteTarget.created_at).toLocaleDateString()}`
            : undefined
        }
        status={deleteTarget?.status}
        isPending={deleteMutation.isPending}
        error={deleteError}
        onClose={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </PortalLayout>
  );
}

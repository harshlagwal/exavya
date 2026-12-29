import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Star } from "lucide-react";
import { type FormEvent, useState } from "react";
import { apiRequest } from "../../lib/api/client";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import {
  type CandidateFeedback,
  type DisplayNameMode,
  type FeedbackTargetType,
  RATING_OPTIONS,
} from "./types";

const SUB_LABELS: Record<FeedbackTargetType, [string, string, string]> = {
  EXAM: ["Instruction clarity", "Smoothness", "Camera setup"],
  INTERVIEW: ["Voice clarity", "Question relevance", "Answer understanding"],
};

export interface FeedbackCardProps {
  targetType: FeedbackTargetType;
  targetId: string;
}

export function FeedbackCard({ targetType, targetId }: FeedbackCardProps) {
  const queryClient = useQueryClient();
  const [skipped, setSkipped] = useState(false);
  const [overallRating, setOverallRating] = useState<number | null>(null);
  const [sub1, setSub1] = useState<number | null>(null);
  const [sub2, setSub2] = useState<number | null>(null);
  const [sub3, setSub3] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [publishPermission, setPublishPermission] = useState(false);
  const [displayNameMode, setDisplayNameMode] = useState<DisplayNameMode>("VERIFIED");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const queryKey = ["my-feedback", targetType, targetId];
  const existingQuery = useQuery({
    queryKey,
    queryFn: () =>
      apiRequest<CandidateFeedback | null>(`/feedback/target/${targetType}/${targetId}`),
    retry: false,
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      apiRequest<CandidateFeedback>("/feedback", {
        method: "POST",
        json: {
          target_type: targetType,
          target_id: targetId,
          overall_rating: overallRating,
          sub_rating_1: sub1,
          sub_rating_2: sub2,
          sub_rating_3: sub3,
          comment: comment.trim() || null,
          publish_permission: publishPermission,
          display_name_mode: displayNameMode,
        },
      }),
    onSuccess: (saved) => {
      setErrorMsg(null);
      queryClient.setQueryData(queryKey, saved);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Could not submit feedback. Please try again.");
    },
  });

  const permissionMutation = useMutation({
    mutationFn: (vars: { id: string; publish_permission: boolean; display_name_mode: DisplayNameMode }) =>
      apiRequest<CandidateFeedback>(`/feedback/${vars.id}/permission`, {
        method: "PATCH",
        json: {
          publish_permission: vars.publish_permission,
          display_name_mode: vars.display_name_mode,
        },
      }),
    onSuccess: (updated) => {
      setErrorMsg(null);
      setNotice(
        updated.publish_permission
          ? "Publishing preference updated. Changes are sent back for staff review."
          : "Publishing permission withdrawn. Your review will not appear publicly.",
      );
      queryClient.setQueryData(queryKey, updated);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || "Could not update publishing permission.");
    },
  });

  if (skipped) return null;

  const existing = existingQuery.data;
  const subLabels = SUB_LABELS[targetType];

  if (existing) {
    return (
      <Card className="border-[#DBEAFE]">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-[#14B8A6]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#172B4D]">
              Thank you for your feedback!
            </h3>
          </div>
          <span className="text-xs font-semibold text-[#1877F2]">
            {RATING_OPTIONS.find((r) => r.value === existing.overall_rating)?.label ??
              `${existing.overall_rating}/5`}
          </span>
        </CardHeader>
        <CardBody className="space-y-4 text-sm text-[#475569]">
          <p className="text-xs text-[#5B6779]">
            Your feedback does not affect your score or result.
          </p>

          {notice && (
            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2 text-xs text-[#065F46]">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#B91C1C]"
            >
              {errorMsg}
            </div>
          )}

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
            <p className="text-xs font-medium text-[#172B4D]">
              Public website permission:{" "}
              <strong className={existing.publish_permission ? "text-[#0F766E]" : "text-[#64748B]"}>
                {existing.publish_permission ? "Allowed" : "Private (not shown publicly)"}
              </strong>
              {existing.publish_permission && (
                <span className="ml-2 text-[#5B6779]">
                  · Displayed as{" "}
                  {existing.display_name_mode === "FIRST_NAME"
                    ? "first name"
                    : "Verified candidate"}{" "}
                  · Status: {existing.moderation_status}
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {existing.publish_permission ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={permissionMutation.isPending}
                    onClick={() =>
                      permissionMutation.mutate({
                        id: existing.id,
                        publish_permission: false,
                        display_name_mode: existing.display_name_mode,
                      })
                    }
                  >
                    Withdraw publishing permission
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={permissionMutation.isPending}
                    onClick={() =>
                      permissionMutation.mutate({
                        id: existing.id,
                        publish_permission: true,
                        display_name_mode:
                          existing.display_name_mode === "FIRST_NAME" ? "VERIFIED" : "FIRST_NAME",
                      })
                    }
                  >
                    Switch to{" "}
                    {existing.display_name_mode === "FIRST_NAME"
                      ? '"Verified candidate"'
                      : "first name"}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={permissionMutation.isPending}
                  onClick={() =>
                    permissionMutation.mutate({
                      id: existing.id,
                      publish_permission: true,
                      display_name_mode: "VERIFIED",
                    })
                  }
                >
                  Allow on Exavya website
                </Button>
              )}
            </div>
          </div>
        </CardBody>
      </Card>
    );
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (overallRating === null) {
      setErrorMsg("Please select an overall rating to submit your feedback.");
      return;
    }
    setErrorMsg(null);
    submitMutation.mutate();
  };

  return (
    <Card className="border-[#DBEAFE]">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-[#172B4D]">
            How was your {targetType === "EXAM" ? "exam" : "AI interview"} experience?
          </h3>
          <p className="mt-0.5 text-xs text-[#5B6779]">
            Optional · Your feedback does not affect your score or result.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSkipped(true)}
          className="text-xs font-medium text-[#64748B] hover:text-[#172B4D] cursor-pointer"
        >
          Skip for now
        </button>
      </CardHeader>
      <CardBody>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Overall Rating (Required) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#172B4D]">
              Overall rating <span className="text-[#DC2626]">*</span>
            </p>
            <div
              role="radiogroup"
              aria-label="Overall rating"
              className="grid grid-cols-2 sm:grid-cols-5 gap-2"
            >
              {RATING_OPTIONS.map((opt) => {
                const selected = overallRating === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setOverallRating(opt.value)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1877F2] ${
                      selected
                        ? "border-[#1877F2] bg-[#E8F0FE] text-[#172B4D]"
                        : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#93C5FD] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <Star
                      className={`h-4 w-4 ${selected ? "fill-[#1877F2] text-[#1877F2]" : "text-[#94A3B8]"}`}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Sub-Ratings */}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: subLabels[0], value: sub1, setter: setSub1 },
              { label: subLabels[1], value: sub2, setter: setSub2 },
              { label: subLabels[2], value: sub3, setter: setSub3 },
            ].map((sub) => (
              <div key={sub.label} className="space-y-1.5">
                <span className="block text-[11px] font-medium text-[#5B6779]">
                  {sub.label} (optional)
                </span>
                <div className="flex items-center gap-1" role="group" aria-label={sub.label}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${sub.label}: ${n} out of 5`}
                      aria-pressed={sub.value === n}
                      onClick={() => sub.setter(sub.value === n ? null : n)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        sub.value !== null && n <= sub.value
                          ? "border-[#1877F2] bg-[#E8F0FE] text-[#1877F2]"
                          : "border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#93C5FD]"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Optional Comment */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`feedback-comment-${targetId}`} className="font-medium text-[#172B4D]">
                Comment (optional)
              </label>
              <span className="text-[11px] text-[#64748B] tabular-nums">
                {comment.length}/500
              </span>
            </div>
            <textarea
              id={`feedback-comment-${targetId}`}
              rows={3}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share what worked well or what we can improve..."
              className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3 text-sm text-[#172B4D] focus-visible:outline-2 focus-visible:outline-[#1877F2]"
            />
          </div>

          {/* Unticked Permission Checkbox */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#172B4D]">
              <input
                type="checkbox"
                checked={publishPermission}
                onChange={(e) => setPublishPermission(e.target.checked)}
                data-testid="feedback-publish-checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1877F2]"
              />
              <span className="leading-relaxed">
                You may show my review on the Exavya website (subject to staff review).
              </span>
            </label>

            {publishPermission && (
              <div className="pl-6 flex flex-wrap gap-4 text-xs text-[#475569]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name={`display-mode-${targetId}`}
                    value="VERIFIED"
                    checked={displayNameMode === "VERIFIED"}
                    onChange={() => setDisplayNameMode("VERIFIED")}
                    className="accent-[#1877F2]"
                  />
                  <span>Show as &ldquo;Verified candidate&rdquo;</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name={`display-mode-${targetId}`}
                    value="FIRST_NAME"
                    checked={displayNameMode === "FIRST_NAME"}
                    onChange={() => setDisplayNameMode("FIRST_NAME")}
                    className="accent-[#1877F2]"
                  />
                  <span>Show my first name</span>
                </label>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#B91C1C]"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setSkipped(true)}>
              Skip
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submitMutation.isPending || overallRating === null}
            >
              {submitMutation.isPending ? "Submitting..." : "Submit Feedback"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

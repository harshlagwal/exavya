import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";
import type { PublicFeedbackSummary, PublicReviewItem } from "./types";

export function PublicReviewsSection() {
  const [offset, setOffset] = useState(0);
  const [extraReviews, setExtraReviews] = useState<PublicReviewItem[]>([]);
  const [extraHasMore, setExtraHasMore] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ["public-feedback"],
    queryFn: () => apiRequest<PublicFeedbackSummary>("/public/feedback?limit=6&offset=0"),
    staleTime: 60_000,
    retry: false,
  });

  const data = summaryQuery.data;
  if (!data || !data.visible) {
    return null;
  }

  const allReviews = [...data.reviews, ...extraReviews];

  const handleShowMore = async () => {
    const nextOffset = offset + 6;
    setLoadingMore(true);
    try {
      const more = await apiRequest<PublicFeedbackSummary>(
        `/public/feedback?limit=6&offset=${nextOffset}`,
      );
      setExtraReviews((prev) => [...prev, ...more.reviews]);
      setExtraHasMore(more.has_more);
      setOffset(nextOffset);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section
      aria-labelledby="public-reviews-heading"
      className="bg-white py-20 border-t border-[#E2E8F0]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1877F2]">
              Verified Candidate Feedback
            </p>
            <h2
              id="public-reviews-heading"
              className="heading-sharp mt-2 text-2xl sm:text-4xl font-medium text-[#172B4D]"
            >
              What candidates say
            </h2>
          </div>

          <div className="rounded-2xl border border-[#DBEAFE] bg-[#F5F8FF] px-5 py-3 text-right">
            <div className="flex items-center justify-end gap-1.5">
              <Star className="h-5 w-5 fill-[#1877F2] text-[#1877F2]" aria-hidden="true" />
              <span className="text-2xl font-bold text-[#172B4D] tabular-nums">
                {data.average_rating.toFixed(1)}
              </span>
              <span className="text-sm text-[#5B6779]">/ 5</span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#5B6779] tabular-nums">
              From all {data.total_ratings} submitted ratings (including low &amp; hidden comments)
            </p>
          </div>
        </div>

        {allReviews.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {allReviews.slice(0, 6 + extraReviews.length).map((rev, idx) => (
              <Card key={`${rev.display_label}-${rev.created_at}-${idx}`} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5" aria-label={`${rev.overall_rating} out of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= rev.overall_rating
                              ? "fill-[#1877F2] text-[#1877F2]"
                              : "text-[#CBD5E1]"
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="rounded-full bg-[#F5F8FF] border border-[#DBEAFE] px-2 py-0.5 text-[10px] font-semibold text-[#1877F2]">
                      {rev.target_type === "EXAM" ? "Exam" : "AI Interview"}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#172B4D] break-words">
                    {rev.comment}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-[#64748B] border-t border-[#F1F5F9] pt-3">
                  <span className="font-medium text-[#172B4D]">{rev.display_label}</span>
                  <span>{rev.created_at}</span>
                </div>
              </Card>
            ))}
          </div>
        )}

        {(extraHasMore ?? data.has_more) && (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loadingMore}
              onClick={() => void handleShowMore()}
            >
              {loadingMore ? "Loading..." : "Show more reviews"}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

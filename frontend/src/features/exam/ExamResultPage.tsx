import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { FeedbackCard } from "../feedback/FeedbackCard";
import { apiRequest } from "../../lib/api/client";

interface AttemptResult {
  attempt_id: string;
  status: string;
  score: number;
  max_score: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  release_status: string;
}

export function ExamResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [appealReason, setAppealReason] = useState("");
  const [appealSent, setAppealSent] = useState(false);

  const resultQuery = useQuery({
    queryKey: ["attempt-result", attemptId],
    queryFn: () => apiRequest<AttemptResult>(`/attempts/${attemptId}/result`),
    enabled: Boolean(attemptId),
    retry: false,
  });

  const handleAppeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!attemptId || appealReason.trim().length < 10) return;
    await apiRequest(`/attempts/${attemptId}/appeals`, {
      method: "POST",
      json: { reason: appealReason },
    });
    setAppealSent(true);
  };

  return (
    <PortalLayout title="Assessment Result">
      <div className="mx-auto max-w-2xl flex flex-col gap-6">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-bold text-[#14233B]">Submission Summary</h2>
          </CardHeader>
          <CardBody className="space-y-4">
            {resultQuery.isLoading ? (
              <p className="text-sm text-[#5B6779]">Loading result...</p>
            ) : resultQuery.data ? (
              <div className="grid gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <p className="text-[#5B6779]">Score</p>
                  <p className="text-2xl font-bold text-[#14233B] tabular-nums">
                    {resultQuery.data.score} / {resultQuery.data.max_score}
                  </p>
                </div>
                <div>
                  <p className="text-[#5B6779]">Breakdown</p>
                  <p className="font-medium text-[#172235] tabular-nums">
                    Correct: {resultQuery.data.correct_count} · Incorrect:{" "}
                    {resultQuery.data.incorrect_count} · Unanswered:{" "}
                    {resultQuery.data.unanswered_count}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#5B6779]">
                Your submission was recorded. Results will appear once released.
              </p>
            )}
            <Link to="/candidate/dashboard">
              <Button variant="primary">Back to Dashboard</Button>
            </Link>
          </CardBody>
        </Card>

        {attemptId && <FeedbackCard targetType="EXAM" targetId={attemptId} />}

        <Card>
          <CardHeader>
            <h3 className="text-base font-semibold text-[#14233B]">Request Human Review / Appeal</h3>
          </CardHeader>
          <CardBody>
            {appealSent ? (
              <p className="text-sm text-[#16794A]">
                Your appeal has been submitted for human review.
              </p>
            ) : (
              <form onSubmit={handleAppeal} className="space-y-3">
                <textarea
                  rows={3}
                  minLength={10}
                  required
                  placeholder="Describe any technical issue or proctoring flag you would like reviewed..."
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E7EF] p-3 text-sm text-[#172235] focus:outline-2 focus:outline-[#1877F2]"
                />
                <Button type="submit" variant="secondary">
                  Submit Appeal
                </Button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </PortalLayout>
  );
}

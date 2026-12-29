import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { apiRequest } from "../../lib/api/client";

interface CandidateAssignment {
  assignment_id: string;
  assessment_id: string;
  title: string;
  subject_name: string;
  duration_seconds: number;
  question_count: number;
  opens_at: string;
  closes_at: string;
  attempt_limit: number;
}

export function CandidateAssessmentsPage() {
  const query = useQuery({
    queryKey: ["candidate-assignments"],
    queryFn: () => apiRequest<CandidateAssignment[]>("/candidate/assignments"),
    retry: false,
  });

  return (
    <PortalLayout title="My Assessments">
      <Card>
        <CardHeader>
          <h2 className="text-lg font-bold text-[#14233B]">Assigned Assessments</h2>
        </CardHeader>
        <CardBody>
          {query.isLoading ? (
            <p className="text-sm text-[#5B6779]">Loading assessments...</p>
          ) : query.data && query.data.length > 0 ? (
            <div className="divide-y divide-[#E2E7EF]">
              {query.data.map((item) => (
                <div
                  key={item.assignment_id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-[#14233B]">{item.title}</p>
                    <p className="text-sm text-[#5B6779] tabular-nums">
                      {item.subject_name} · {item.question_count} questions ·{" "}
                      {Math.round(item.duration_seconds / 60)} min
                    </p>
                  </div>
                  <Link to={`/candidate/readiness/${item.assignment_id}`}>
                    <Button variant="primary" size="sm">
                      Readiness Check
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#5B6779]">No assessments are currently assigned.</p>
          )}
        </CardBody>
      </Card>
    </PortalLayout>
  );
}

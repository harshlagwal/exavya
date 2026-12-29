import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  History,
  PlayCircle,
  ShieldCheck,
  Webcam,
} from "lucide-react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../app/layouts/PortalLayout";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { CountUpNumber } from "../../components/ui/CountUpNumber";
import { apiRequest } from "../../lib/api/client";
import { useMe } from "../../lib/auth/useAuth";
import { useDashboardMotion } from "../../lib/motion/useDashboardMotion";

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

interface CandidateAttemptItem {
  attempt_id: string;
  assignment_id: string;
  assessment_id: string;
  assessment_title: string;
  subject_name: string;
  status: string;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  warning_count: number;
  score: number | null;
  max_score: number | null;
  release_status: string | null;
  review_status: string | null;
}

interface CandidateReadinessSummary {
  account_status: string;
  email_verified: boolean;
  institution_name: string | null;
  institution_code: string | null;
  programme: string | null;
  latest_consent_version: string | null;
  consent_accepted_at: string | null;
  latest_proctoring_browser_mode: string | null;
  latest_camera_state: string | null;
  latest_microphone_state: string | null;
}

interface SubjectItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export function CandidateDashboardPage() {
  const { data: me } = useMe();
  const dashRef = useRef<HTMLDivElement>(null);

  useDashboardMotion(dashRef, {
    header: "[data-dash='header']",
    hero: "[data-dash='hero']",
    kpis: "[data-dash='kpi']",
    cards: "[data-dash='card']",
  });

  const assignmentsQuery = useQuery({
    queryKey: ["candidate-assignments"],
    queryFn: () => apiRequest<CandidateAssignment[]>("/candidate/assignments"),
    retry: false,
  });

  const attemptsQuery = useQuery({
    queryKey: ["candidate-attempts"],
    queryFn: () => apiRequest<CandidateAttemptItem[]>("/candidate/attempts"),
    retry: false,
  });

  const readinessQuery = useQuery({
    queryKey: ["candidate-readiness-summary"],
    queryFn: () => apiRequest<CandidateReadinessSummary>("/candidate/readiness-summary"),
    retry: false,
  });

  const subjectsQuery = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<SubjectItem[]>("/subjects"),
    retry: false,
  });

  const assignments = assignmentsQuery.data ?? [];
  const attempts = attemptsQuery.data ?? [];
  const readiness = readinessQuery.data;
  const subjects = subjectsQuery.data ?? [];

  const activeAttempt = attempts.find(
    (a) => a.status === "IN_PROGRESS" || a.status === "CREATED",
  );
  const completedAttempts = attempts.filter(
    (a) => a.status !== "IN_PROGRESS" && a.status !== "CREATED",
  );
  const releasedResults = completedAttempts.filter(
    (a) => a.release_status === "RELEASED" && a.score !== null && a.max_score && a.max_score > 0,
  );
  const avgPercentage =
    releasedResults.length > 0
      ? Math.round(
          releasedResults.reduce((sum, r) => sum + ((r.score ?? 0) / (r.max_score ?? 1)) * 100, 0) /
            releasedResults.length,
        )
      : null;

  const nowMs = Date.now();
  const openAssignments = assignments.filter(
    (a) => new Date(a.opens_at).getTime() <= nowMs && new Date(a.closes_at).getTime() > nowMs,
  );
  const nextAssignment = openAssignments[0] ?? assignments[0] ?? null;

  const attemptsUsedForAssignment = (assignmentId: string) =>
    attempts.filter((a) => a.assignment_id === assignmentId).length;

  return (
    <PortalLayout title="Overview">
      <div ref={dashRef} className="flex flex-col gap-6">
        {/* Welcome Header */}
        <div data-dash="header">
          <h2 className="text-2xl font-semibold tracking-tight text-[#14233B]">
            Welcome{me?.full_name ? `, ${me.full_name}` : ""}
          </h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            Here is a live summary of your assigned assessments, readiness status, and recent activity.
          </p>
        </div>

        {/* 1. Primary Action Banner: Active Resume OR Next Assignment */}
        <div data-dash="hero">
        {assignmentsQuery.isLoading ? (
          <Card>
            <CardBody>
              <p className="text-sm text-[#5B6779]">Loading your assigned assessments...</p>
            </CardBody>
          </Card>
        ) : assignmentsQuery.isError ? (
          <Card>
            <CardBody className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm text-[#B42318]">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>
                  Unable to load assignments. Sign in as a candidate or ensure the backend API is running.
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={() => assignmentsQuery.refetch()}>
                Retry
              </Button>
            </CardBody>
          </Card>
        ) : activeAttempt ? (
          <Card className="border-l-4 border-l-[#1877F2] bg-gradient-to-r from-[#1877F2]/[0.04] to-white">
            <CardBody className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1877F2]">
                  Active Assessment In Progress
                </p>
                <h3 className="mt-1 text-lg font-semibold text-[#14233B]">
                  {activeAttempt.assessment_title}
                </h3>
                <p className="mt-1 text-sm text-[#5B6779] tabular-nums">
                  {activeAttempt.subject_name} · Expires at{" "}
                  {new Date(activeAttempt.expires_at).toLocaleTimeString()} · Warnings:{" "}
                  {activeAttempt.warning_count}
                </p>
              </div>
              <Link to={`/candidate/exam/${activeAttempt.attempt_id}`}>
                <Button variant="primary">
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Resume Exam</span>
                </Button>
              </Link>
            </CardBody>
          </Card>
        ) : nextAssignment ? (
          <Card className="border-l-4 border-l-[#1877F2]">
            <CardBody className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1877F2]">
                  Next Assigned Assessment
                </p>
                <h3 className="mt-1 text-lg font-semibold text-[#14233B]">{nextAssignment.title}</h3>
                <p className="mt-1 text-sm text-[#5B6779] tabular-nums">
                  {nextAssignment.subject_name} · {nextAssignment.question_count} questions ·{" "}
                  {Math.round(nextAssignment.duration_seconds / 60)} minutes ·{" "}
                  {attemptsUsedForAssignment(nextAssignment.assignment_id)}/{nextAssignment.attempt_limit} attempts used
                </p>
              </div>
              <Link to={`/candidate/readiness/${nextAssignment.assignment_id}`}>
                <Button variant="primary">
                  <span>Start Readiness Check</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardBody>
              <p className="text-sm text-[#5B6779]">
                No upcoming assessments are currently assigned to your account.
              </p>
            </CardBody>
          </Card>
        )}
        </div>

        {/* 2. Clean 4-Column Telemetry Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(20,35,59,0.03)] transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <ClipboardList className="h-5 w-5 text-[#1877F2] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Assigned Assessments</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={assignments.length} />{" "}
                <span className="text-xs font-normal text-[#16794A]">
                  ({openAssignments.length} open)
                </span>
              </p>
            </div>
          </div>

          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(20,35,59,0.03)] transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <History className="h-5 w-5 text-[#0F766E] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Attempts Completed</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={completedAttempts.length} />
              </p>
            </div>
          </div>

          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(20,35,59,0.03)] transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <Award className="h-5 w-5 text-[#1877F2] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Average Score</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                {avgPercentage !== null ? <CountUpNumber value={avgPercentage} suffix="%" /> : "Pending"}
              </p>
            </div>
          </div>

          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(20,35,59,0.03)] transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <ShieldCheck className="h-5 w-5 text-[#16794A] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs text-[#5B6779]">Verification Status</p>
              <p className="mt-0.5 text-sm font-semibold text-[#14233B] truncate">
                {readiness?.email_verified ? "Verified & Active" : "Authenticated"}
              </p>
            </div>
          </div>
        </div>

        {/* 3. Open Assessments Preview + Quick Portal Actions */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div data-dash="card" className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#14233B]">
                  Upcoming &amp; Open Assessments
                </h3>
              </div>
              <Link to="/candidate/assessments" className="text-xs font-medium text-[#1877F2] hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardBody>
              {assignments.length === 0 ? (
                <p className="text-sm text-[#5B6779]">No active assignments found.</p>
              ) : (
                <div className="divide-y divide-[#E2E7EF]">
                  {assignments.slice(0, 3).map((item) => {
                    const used = attemptsUsedForAssignment(item.assignment_id);
                    const isOpen =
                      new Date(item.opens_at).getTime() <= nowMs &&
                      new Date(item.closes_at).getTime() > nowMs;
                    const limitReached = used >= item.attempt_limit;

                    return (
                      <div
                        key={item.assignment_id}
                        className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#14233B] truncate">{item.title}</p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                isOpen
                                  ? "bg-[#16794A]/10 text-[#16794A]"
                                  : "bg-[#64748B]/10 text-[#64748B]"
                              }`}
                            >
                              {isOpen ? "Open" : "Scheduled"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#5B6779] tabular-nums">
                            {item.subject_name} · {item.question_count} Qs ·{" "}
                            {Math.round(item.duration_seconds / 60)} min · Attempts: {used}/{item.attempt_limit}
                          </p>
                        </div>

                        <Link to={`/candidate/readiness/${item.assignment_id}`}>
                          <Button variant="primary" size="sm" disabled={!isOpen || limitReached}>
                            {limitReached ? "Limit Reached" : "Readiness Check"}
                          </Button>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
          </div>

          <div data-dash="card" className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">Quick Navigation</h3>
            </CardHeader>
            <CardBody className="flex flex-col gap-2.5">
              <Link
                to="/candidate/readiness"
                className="flex items-center justify-between rounded-lg border border-[#E2E7EF] px-4 py-3 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Webcam className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-[#14233B]">System Readiness Check</p>
                    <p className="text-xs text-[#5B6779]">Test camera, mic &amp; network latency</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#94A3B8]" />
              </Link>

              <Link
                to="/candidate/attempts"
                className="flex items-center justify-between rounded-lg border border-[#E2E7EF] px-4 py-3 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <History className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-[#14233B]">Attempts &amp; Results</p>
                    <p className="text-xs text-[#5B6779]">View scores &amp; resume active exams</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#94A3B8]" />
              </Link>

              <Link
                to="/candidate/appeals"
                className="flex items-center justify-between rounded-lg border border-[#E2E7EF] px-4 py-3 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <FileCheck2 className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-[#14233B]">Appeals &amp; Human Review</p>
                    <p className="text-xs text-[#5B6779]">Submit or track integrity appeals</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#94A3B8]" />
              </Link>
            </CardBody>
          </Card>
          </div>
        </div>

        {/* 4. Institution & Subject Areas */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div data-dash="card" className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <h3 className="text-base font-semibold text-[#14233B]">Institution &amp; Integrity</h3>
            </CardHeader>
            <CardBody className="flex flex-col gap-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#5B6779]">Institution</span>
                <span className="font-medium text-[#14233B] text-right max-w-[200px] truncate">
                  {readiness?.institution_name ?? "Not linked"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B6779]">Monitoring Policy</span>
                <span className="inline-flex items-center gap-1 font-medium text-[#16794A]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Zero Auto-Fail
                </span>
              </div>
            </CardBody>
          </Card>
          </div>

          <div data-dash="card" className="lg:col-span-7">
          <Card className="h-full">
            <CardHeader className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#14233B]">Subject Areas</h3>
            </CardHeader>
            <CardBody>
              {subjects.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {subjects.map((subject) => (
                    <span
                      key={subject.id}
                      className="rounded-lg border border-[#E2E7EF] bg-[#F5F7FA] px-3 py-1.5 text-xs font-medium text-[#14233B]"
                    >
                      {subject.name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#5B6779]">No active subjects configured yet.</p>
              )}
            </CardBody>
          </Card>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}

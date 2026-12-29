import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  FileCheck2,
  History,
  ShieldAlert,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { OperationsLayout } from "../../app/layouts/OperationsLayout";
import { StaffAssessmentsBuilder } from "./StaffAssessmentsBuilder";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { CountUpNumber } from "../../components/ui/CountUpNumber";
import { Input } from "../../components/ui/Input";
import { ApiClientError, apiRequest } from "../../lib/api/client";
import { useMe } from "../../lib/auth/useAuth";
import { useDashboardMotion } from "../../lib/motion/useDashboardMotion";

interface StaffCandidateItem {
  user_id: string;
  email: string;
  full_name: string | null;
  institution_name: string | null;
  programme: string | null;
  account_status: string;
  email_verified: boolean;
  attempts_count: number;
  created_at: string;
}

interface StaffAttemptItem {
  attempt_id: string;
  candidate_user_id: string;
  candidate_name: string | null;
  candidate_email: string;
  assessment_title: string;
  subject_name: string;
  status: string;
  started_at: string;
  submitted_at: string | null;
  warning_count: number;
  score: number | null;
  max_score: number | null;
  correct_count: number | null;
  incorrect_count: number | null;
  unanswered_count: number | null;
  release_status: string | null;
  review_status: string | null;
}

interface StaffAttemptPaperResponse {
  attempt_id: string;
  candidate_name: string | null;
  candidate_email: string;
  assessment_title: string;
  status: string;
  warning_count: number;
  submission_reason: string | null;
  score: number | null;
  max_score: number | null;
  release_status: string | null;
  proctoring_events: {
    event_type: string;
    source: string;
    confidence: number | null;
    server_received_at: string;
  }[];
  questions: {
    position: number;
    stem: string;
    marks: number;
    selected_option_id: string | null;
    correct_option_id: string | null;
    is_correct: boolean | null;
    options: { option_id: string; option_key: string; text: string }[];
  }[];
}

interface ReviewCaseItem {
  id: string;
  attempt_id: string;
  status: string;
  priority: string;
  decision: string | null;
  created_at: string;
}

interface AuditEventItem {
  id: string;
  actor_user_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  created_at: string;
}

type StaffTab = "students_papers" | "reviews" | "assessments" | "admin";
const STAFF_ROLES = ["PROCTOR", "EXAM_MANAGER", "REVIEWER", "INSTITUTION_ADMIN"] as const;

export function OperationsOverviewPage({
  section = "students_papers",
}: {
  section?: StaffTab;
}) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const perms = new Set(me?.permissions ?? []);
  const canReview = perms.has("proctoring:review");
  const canManageExams = perms.has("exam:manage");
  const canInviteStaff = perms.has("role:assign");

  const tab = section;
  const dashRef = useRef<HTMLDivElement>(null);
  useDashboardMotion(dashRef, {
    header: "[data-dash='header']",
    kpis: "[data-dash='kpi']",
  });
  const [inspectAttemptId, setInspectAttemptId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoles, setInviteRoles] = useState<string[]>(["PROCTOR"]);
  const [inviteResult, setInviteResult] = useState<{ email: string; token: string | null } | null>(
    null,
  );
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [notifTitle, setNotifTitle] = useState("");
  const [notifBody, setNotifBody] = useState("");
  const [notifCategory, setNotifCategory] = useState<"SYSTEM" | "ASSIGNMENT" | "RESULT">("SYSTEM");
  const [notifSentMsg, setNotifSentMsg] = useState<string | null>(null);

  const candidatesQuery = useQuery({
    queryKey: ["staff-candidates"],
    queryFn: () => apiRequest<StaffCandidateItem[]>("/staff/candidates"),
    retry: false,
  });

  const attemptsQuery = useQuery({
    queryKey: ["staff-attempts"],
    queryFn: () => apiRequest<StaffAttemptItem[]>("/staff/attempts"),
    retry: false,
  });

  const paperQuery = useQuery({
    queryKey: ["staff-attempt-paper", inspectAttemptId],
    queryFn: () => apiRequest<StaffAttemptPaperResponse>(`/staff/attempts/${inspectAttemptId}/paper`),
    enabled: Boolean(inspectAttemptId),
    retry: false,
  });

  const reviewsQuery = useQuery({
    queryKey: ["staff-reviews"],
    queryFn: () => apiRequest<ReviewCaseItem[]>("/staff/reviews?status=OPEN"),
    enabled: canReview,
    retry: false,
  });

  const auditQuery = useQuery({
    queryKey: ["staff-audit-events"],
    queryFn: () => apiRequest<AuditEventItem[]>("/staff/audit-events"),
    enabled: canInviteStaff,
    retry: false,
  });

  const publishMutation = useMutation({
    mutationFn: ({
      attemptId,
      releaseStatus,
    }: {
      attemptId: string;
      releaseStatus: "RELEASED" | "WITHHELD";
    }) =>
      apiRequest(`/staff/attempts/${attemptId}/publish-result`, {
        method: "POST",
        json: { release_status: releaseStatus },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff-attempts"] });
      queryClient.invalidateQueries({ queryKey: ["staff-attempt-paper"] });
      queryClient.invalidateQueries({ queryKey: ["staff-audit-events"] });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ invitation_id: string; email: string; invite_token?: string | null }>(
        "/auth/staff/invite",
        {
          method: "POST",
          json: { email: inviteEmail.trim(), roles: inviteRoles },
        },
      ),
    onSuccess: (resp) => {
      setInviteEmail("");
      setInviteError(null);
      setInviteResult({ email: resp.email, token: resp.invite_token ?? null });
      queryClient.invalidateQueries({ queryKey: ["staff-audit-events"] });
    },
    onError: (err) => {
      setInviteError(err instanceof ApiClientError ? err.message : "Failed to invite staff.");
    },
  });

  const broadcastMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ sent_count: number }>("/staff/notifications/broadcast", {
        method: "POST",
        json: {
          category: notifCategory,
          title: notifTitle.trim(),
          body: notifBody.trim(),
        },
      }),
    onSuccess: (res) => {
      setNotifTitle("");
      setNotifBody("");
      setNotifSentMsg(`Notification sent to ${res.sent_count} registered candidates.`);
    },
  });

  const handleDecide = async (
    caseId: string,
    decision: "CLEARED" | "CONFIRMED_VIOLATION" | "INCONCLUSIVE",
  ) => {
    if (reason.trim().length < 5) return;
    await apiRequest(`/staff/reviews/${caseId}/decide`, {
      method: "POST",
      json: { decision, decision_reason: reason },
    });
    setReason("");
    await reviewsQuery.refetch();
  };

  const toggleRole = (role: string) => {
    setInviteRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const candidates = candidatesQuery.data ?? [];
  const attempts = attemptsQuery.data ?? [];
  const publishedCount = attempts.filter((a) => a.release_status === "RELEASED").length;

  const pageTitles: Record<StaffTab, string> = {
    students_papers: "Students & Exam Papers",
    reviews: "Proctoring Reviews",
    assessments: "Assessments Catalog",
    admin: "Staff Invites & Audit",
  };

  return (
    <OperationsLayout title={pageTitles[tab]}>
      <div ref={dashRef} className="flex flex-col gap-6">
        <div data-dash="header">
          <h2 className="text-2xl font-semibold tracking-tight text-[#14233B]">
            {pageTitles[tab]}
          </h2>
          <p className="mt-1 text-sm text-[#5B6779]">
            Live PostgreSQL metrics for registered students, exam papers, result publishing, and reviews.
          </p>
        </div>

        {/* 1. Clean 4-Column Live Telemetry Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <Users className="h-5 w-5 text-[#1877F2] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Registered Students</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={candidates.length} />
              </p>
            </div>
          </div>

          <div data-dash="kpi" className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5 transition-transform duration-150 md:hover:-translate-y-0.5 motion-reduce:transition-none">
            <ClipboardList className="h-5 w-5 text-[#0F766E] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Papers Attempted</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                <CountUpNumber value={attempts.length} />
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5">
            <FileCheck2 className="h-5 w-5 text-[#16794A] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Published Reports</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                {publishedCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E7EF] bg-white px-5 py-4 flex items-center gap-3.5">
            <ShieldAlert className="h-5 w-5 text-[#1877F2] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs text-[#5B6779]">Open Review Cases</p>
              <p className="mt-0.5 text-xl font-semibold text-[#14233B] tabular-nums">
                {canReview ? (reviewsQuery.data?.length ?? 0) : 0}
              </p>
            </div>
          </div>
        </div>

        {/* TAB 1: STUDENTS & PAPERS */}
        {tab === "students_papers" && (
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#14233B]">
                    Student Exam Papers &amp; Final Result Publishing
                  </h3>
                </div>
                <span className="text-xs text-[#5B6779] tabular-nums">{attempts.length} attempts</span>
              </CardHeader>
              <CardBody>
                {attemptsQuery.isLoading ? (
                  <p className="text-sm text-[#5B6779]">Loading student attempts...</p>
                ) : attempts.length === 0 ? (
                  <p className="text-sm text-[#5B6779]">
                    No students have started or submitted an exam paper yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E7EF] text-xs uppercase tracking-wider text-[#64748B]">
                          <th className="pb-2.5 pr-4 font-medium">Student</th>
                          <th className="pb-2.5 pr-4 font-medium">Assessment</th>
                          <th className="pb-2.5 pr-4 font-medium">Status</th>
                          <th className="pb-2.5 pr-4 font-medium">Score</th>
                          <th className="pb-2.5 pr-4 font-medium">Report Status</th>
                          <th className="pb-2.5 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {attempts.map((a) => (
                          <tr key={a.attempt_id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#14233B]">
                                {a.candidate_name ?? a.candidate_email}
                              </p>
                              <p className="text-xs text-[#5B6779]">{a.candidate_email}</p>
                            </td>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#14233B]">{a.assessment_title}</p>
                              <p className="text-xs text-[#5B6779]">{a.subject_name}</p>
                            </td>
                            <td className="py-3 pr-4">
                              <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#14233B]">
                                {a.status}
                              </span>
                            </td>
                            <td className="py-3 pr-4 tabular-nums">
                              {a.score !== null && a.max_score !== null
                                ? `${a.score} / ${a.max_score}`
                                : "—"}
                            </td>
                            <td className="py-3 pr-4">
                              {a.release_status ? (
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                    a.release_status === "RELEASED"
                                      ? "bg-[#16794A]/10 text-[#16794A]"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {a.release_status}
                                </span>
                              ) : (
                                <span className="text-xs text-[#94A3B8]">Not graded</span>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setInspectAttemptId(a.attempt_id)}
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>View Paper</span>
                                </Button>
                                {a.score !== null && (
                                  <Button
                                    variant={a.release_status === "RELEASED" ? "ghost" : "primary"}
                                    size="sm"
                                    disabled={publishMutation.isPending}
                                    onClick={() =>
                                      publishMutation.mutate({
                                        attemptId: a.attempt_id,
                                        releaseStatus:
                                          a.release_status === "RELEASED" ? "WITHHELD" : "RELEASED",
                                      })
                                    }
                                  >
                                    {a.release_status === "RELEASED" ? "Withhold" : "Publish Report"}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[#14233B]">Registered Students</h3>
                </div>
                <span className="text-xs text-[#5B6779] tabular-nums">
                  {candidates.length} total
                </span>
              </CardHeader>
              <CardBody>
                {candidatesQuery.isLoading ? (
                  <p className="text-sm text-[#5B6779]">Loading registered students...</p>
                ) : candidates.length === 0 ? (
                  <p className="text-sm text-[#5B6779]">No candidates registered yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E7EF] text-xs uppercase tracking-wider text-[#64748B]">
                          <th className="pb-2.5 pr-4 font-medium">Student</th>
                          <th className="pb-2.5 pr-4 font-medium">Institution</th>
                          <th className="pb-2.5 pr-4 font-medium">Status</th>
                          <th className="pb-2.5 pr-4 font-medium">Papers Taken</th>
                          <th className="pb-2.5 font-medium">Registered</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {candidates.map((c) => (
                          <tr key={c.user_id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#14233B]">
                                {c.full_name ?? "Candidate"}
                              </p>
                              <p className="text-xs text-[#5B6779]">{c.email}</p>
                            </td>
                            <td className="py-3 pr-4 text-xs text-[#5B6779]">
                              {c.institution_name ?? "Not linked"}
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                  c.account_status === "ACTIVE"
                                    ? "bg-[#16794A]/10 text-[#16794A]"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {c.account_status}
                              </span>
                            </td>
                            <td className="py-3 pr-4 tabular-nums font-medium text-[#14233B]">
                              {c.attempts_count}
                            </td>
                            <td className="py-3 text-xs text-[#5B6779]">
                              {new Date(c.created_at).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardBody>
            </Card>
            <Card className="lg:col-span-12">
              <CardHeader>
                <h3 className="text-base font-semibold text-[#14233B]">
                  Broadcast Notification to Candidates
                </h3>
              </CardHeader>
              <CardBody className="flex flex-col gap-3">
                {notifSentMsg && (
                  <p className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3 py-2 text-xs text-[#16794A]">
                    {notifSentMsg}
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Notification Title"
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="e.g., Mid-Term Results Published"
                  />
                  <div>
                    <label
                      htmlFor="notif-category"
                      className="block text-xs font-medium text-[#14233B] mb-1"
                    >
                      Category
                    </label>
                    <select
                      id="notif-category"
                      value={notifCategory}
                      onChange={(e) =>
                        setNotifCategory(e.target.value as "SYSTEM" | "ASSIGNMENT" | "RESULT")
                      }
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
                    >
                      <option value="SYSTEM">SYSTEM</option>
                      <option value="ASSIGNMENT">ASSIGNMENT</option>
                      <option value="RESULT">RESULT</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      disabled={
                        notifTitle.trim().length < 2 ||
                        notifBody.trim().length < 4 ||
                        broadcastMutation.isPending
                      }
                      onClick={() => broadcastMutation.mutate()}
                    >
                      {broadcastMutation.isPending ? "Sending..." : "Send to All Candidates"}
                    </Button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Write the message candidates will see in their Notification Bell..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B] focus:border-[#1877F2] focus:outline-none"
                />
              </CardBody>
            </Card>
          </div>
        )}

        {/* TAB 2: PROCTORING REVIEWS */}
        {tab === "reviews" && (
          <Card id="reviews">
            <CardHeader className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#14233B]">Open Human Review Cases</h3>
            </CardHeader>
            <CardBody className="flex flex-col gap-4">
              <Input
                label="Decision reason (required, min 5 chars)"
                placeholder="Document your review rationale..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              {reviewsQuery.isLoading ? (
                <p className="text-sm text-[#5B6779]">Loading review queue...</p>
              ) : reviewsQuery.data && reviewsQuery.data.length > 0 ? (
                <div className="divide-y divide-[#E2E7EF]">
                  {reviewsQuery.data.map((rc) => (
                    <div
                      key={rc.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#14233B] tabular-nums">
                          Attempt {rc.attempt_id.slice(0, 8)}… · Priority {rc.priority}
                        </p>
                        <p className="text-xs text-[#5B6779]">
                          Created {new Date(rc.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={reason.trim().length < 5}
                          onClick={() => handleDecide(rc.id, "CLEARED")}
                        >
                          Clear
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={reason.trim().length < 5}
                          onClick={() => handleDecide(rc.id, "INCONCLUSIVE")}
                        >
                          Inconclusive
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={reason.trim().length < 5}
                          onClick={() => handleDecide(rc.id, "CONFIRMED_VIOLATION")}
                        >
                          Confirm Violation
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#5B6779]">No open review cases in the queue.</p>
              )}
            </CardBody>
          </Card>
        )}

        {/* TAB 3: ASSESSMENTS & QUESTION BUILDER */}
        {tab === "assessments" && canManageExams && <StaffAssessmentsBuilder />}

        {/* TAB 4: STAFF INVITES & AUDIT */}
        {tab === "admin" && canInviteStaff && (
          <div id="admin" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#14233B]">Invite Staff Member</h3>
              </CardHeader>
              <CardBody className="flex flex-col gap-3">
                {inviteError && (
                  <p className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-3 py-2 text-xs text-[#B42318]">
                    {inviteError}
                  </p>
                )}
                {inviteResult && (
                  <div className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3 py-2 text-xs text-[#16794A]">
                    <p className="font-semibold">Invitation created for {inviteResult.email}</p>
                    {inviteResult.token && (
                      <p className="mt-1 font-mono break-all select-all">
                        /staff/accept-invite?token={inviteResult.token}
                      </p>
                    )}
                  </div>
                )}
                <Input
                  label="Staff email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="proctor@institution.edu.in"
                />
                <div>
                  <p className="text-xs font-medium text-[#14233B] mb-1.5">Assign Roles</p>
                  <div className="flex flex-wrap gap-2">
                    {STAFF_ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(role)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          inviteRoles.includes(role)
                            ? "border-[#1877F2] bg-[#1877F2]/10 text-[#1877F2]"
                            : "border-[#E2E7EF] text-[#5B6779] hover:text-[#14233B]"
                        }`}
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    !inviteEmail.trim() || inviteRoles.length === 0 || inviteMutation.isPending
                  }
                  onClick={() => inviteMutation.mutate()}
                >
                  {inviteMutation.isPending ? "Sending..." : "Send Staff Invitation"}
                </Button>
              </CardBody>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#1877F2]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#14233B]">Immutable Audit Log</h3>
              </CardHeader>
              <CardBody>
                {auditQuery.isLoading ? (
                  <p className="text-sm text-[#5B6779]">Loading audit trail...</p>
                ) : auditQuery.data && auditQuery.data.length > 0 ? (
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9]">
                    {auditQuery.data.slice(0, 20).map((ev) => (
                      <div
                        key={ev.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#14233B]">{ev.action}</span>
                          <span className="ml-2 text-[#5B6779]">
                            {ev.target_type}
                            {ev.target_id ? ` (${ev.target_id.slice(0, 8)}…)` : ""}
                          </span>
                        </div>
                        <span className="text-[#94A3B8] shrink-0">
                          {new Date(ev.created_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[#5B6779]">No audit events recorded yet.</p>
                )}
              </CardBody>
            </Card>
            <Card className="lg:col-span-12">
              <CardHeader>
                <h3 className="text-base font-semibold text-[#14233B]">
                  Broadcast Notification to Candidates
                </h3>
              </CardHeader>
              <CardBody className="flex flex-col gap-3">
                {notifSentMsg && (
                  <p className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-3 py-2 text-xs text-[#16794A]">
                    {notifSentMsg}
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Notification Title"
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="e.g., Mid-Term Results Published"
                  />
                  <div>
                    <label
                      htmlFor="notif-category"
                      className="block text-xs font-medium text-[#14233B] mb-1"
                    >
                      Category
                    </label>
                    <select
                      id="notif-category"
                      value={notifCategory}
                      onChange={(e) =>
                        setNotifCategory(e.target.value as "SYSTEM" | "ASSIGNMENT" | "RESULT")
                      }
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
                    >
                      <option value="SYSTEM">SYSTEM</option>
                      <option value="ASSIGNMENT">ASSIGNMENT</option>
                      <option value="RESULT">RESULT</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      disabled={
                        notifTitle.trim().length < 2 ||
                        notifBody.trim().length < 4 ||
                        broadcastMutation.isPending
                      }
                      onClick={() => broadcastMutation.mutate()}
                    >
                      {broadcastMutation.isPending ? "Sending..." : "Send to All Candidates"}
                    </Button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="Write the message candidates will see in their Notification Bell..."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B] focus:border-[#1877F2] focus:outline-none"
                />
              </CardBody>
            </Card>
          </div>
        )}
      </div>

      {/* Student Paper Inspector Modal */}
      {inspectAttemptId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-[#E2E7EF] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#14233B]">
                  {paperQuery.data?.assessment_title ?? "Student Paper Inspection"}
                </h3>
                {paperQuery.data && (
                  <p className="text-xs text-[#5B6779]">
                    {paperQuery.data.candidate_name ?? paperQuery.data.candidate_email} ·{" "}
                    {paperQuery.data.score !== null
                      ? `Score: ${paperQuery.data.score}/${paperQuery.data.max_score}`
                      : paperQuery.data.status}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close paper modal"
                onClick={() => setInspectAttemptId(null)}
                className="rounded-lg p-1.5 text-[#5B6779] hover:bg-[#F5F7FA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
              {paperQuery.data && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#14233B]">
                    <span>Proctoring &amp; Warning Summary</span>
                    <span className="text-amber-800">
                      Warnings: {paperQuery.data.warning_count} · Events:{" "}
                      {paperQuery.data.proctoring_events.length}
                      {paperQuery.data.submission_reason
                        ? ` · ${paperQuery.data.submission_reason}`
                        : ""}
                    </span>
                  </div>
                  {paperQuery.data.proctoring_events.length > 0 ? (
                    <div className="max-h-32 overflow-y-auto divide-y divide-amber-200/70 text-xs">
                      {paperQuery.data.proctoring_events.map((ev, i) => (
                        <div key={`${ev.event_type}-${i}`} className="py-1 flex justify-between gap-2">
                          <span className="font-medium text-[#14233B]">
                            {ev.event_type} ({ev.source})
                            {ev.confidence !== null
                              ? ` · ${(ev.confidence * 100).toFixed(0)}%`
                              : ""}
                          </span>
                          <span className="text-[#5B6779]">
                            {new Date(ev.server_received_at).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#16794A]">No proctoring violations recorded.</p>
                  )}
                </div>
              )}

              {paperQuery.isLoading ? (
                <p className="text-sm text-[#5B6779]">Loading student paper...</p>
              ) : paperQuery.data ? (
                paperQuery.data.questions.map((q) => (
                  <div
                    key={q.position}
                    className="rounded-xl border border-[#E2E7EF] p-4 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-[#14233B]">
                        Q{q.position}. {q.stem}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                          q.is_correct === true
                            ? "bg-[#16794A]/10 text-[#16794A]"
                            : q.is_correct === false
                              ? "bg-[#B42318]/10 text-[#B42318]"
                              : "bg-[#F1F5F9] text-[#5B6779]"
                        }`}
                      >
                        {q.is_correct === true
                          ? `+${q.marks} Correct`
                          : q.is_correct === false
                            ? "0 Incorrect"
                            : "Unanswered"}
                      </span>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt) => {
                        const isSelected = opt.option_id === q.selected_option_id;
                        const isCorrect = opt.option_id === q.correct_option_id;
                        return (
                          <div
                            key={opt.option_id}
                            className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                              isCorrect
                                ? "border-[#16794A]/40 bg-[#16794A]/5 text-[#14233B]"
                                : isSelected
                                  ? "border-[#B42318]/40 bg-[#B42318]/5 text-[#14233B]"
                                  : "border-[#E2E7EF] text-[#5B6779]"
                            }`}
                          >
                            <span>
                              <strong>{opt.option_key}.</strong> {opt.text}
                            </span>
                            {isCorrect && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#16794A] shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-[#B42318]">Unable to load paper details.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </OperationsLayout>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Plus, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { ApiClientError, apiRequest } from "../../lib/api/client";

interface SubjectItem {
  id: string;
  code: string;
  name: string;
}

interface QuestionBankItem {
  id: string;
  subject_id: string;
  name: string;
  status: string;
}

interface StaffBankQuestionItem {
  question_id: string;
  version_id: string;
  stem: string;
  difficulty: string;
  status: string;
  marks: number;
  correct_option_key: string | null;
  options: { option_id: string; option_key: string; text: string }[];
}

interface AssessmentSummary {
  id: string;
  subject_id: string;
  title: string;
  duration_seconds: number;
  question_count: number;
  pass_mark: number;
  status: string;
}

export function StaffAssessmentsBuilder() {
  const queryClient = useQueryClient();

  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [newBankName, setNewBankName] = useState("");

  // Question builder state
  const [stem, setStem] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctKey, setCorrectKey] = useState<"A" | "B" | "C" | "D">("A");
  const [marks, setMarks] = useState("1");
  const [difficulty, setDifficulty] = useState<"EASY" | "MEDIUM" | "HARD">("MEDIUM");

  // Assessment builder state
  const [examTitle, setExamTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("20");
  const [passMark, setPassMark] = useState("1");
  const [assignAllOnCreate, setAssignAllOnCreate] = useState(true);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const subjectsQuery = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<SubjectItem[]>("/subjects"),
  });

  const banksQuery = useQuery({
    queryKey: ["staff-question-banks"],
    queryFn: () => apiRequest<QuestionBankItem[]>("/staff/question-banks"),
  });

  const bankQuestionsQuery = useQuery({
    queryKey: ["staff-bank-questions", selectedBankId],
    queryFn: () => apiRequest<StaffBankQuestionItem[]>(`/staff/question-banks/${selectedBankId}/questions`),
    enabled: Boolean(selectedBankId),
  });

  const assessmentsQuery = useQuery({
    queryKey: ["staff-assessments"],
    queryFn: () => apiRequest<AssessmentSummary[]>("/staff/assessments"),
  });

  const createBankMutation = useMutation({
    mutationFn: () =>
      apiRequest<QuestionBankItem>("/staff/question-banks", {
        method: "POST",
        json: { subject_id: selectedSubjectId, name: newBankName.trim() },
      }),
    onSuccess: (bank) => {
      setNewBankName("");
      setSelectedBankId(bank.id);
      setError(null);
      setFeedback(`Question bank "${bank.name}" created.`);
      queryClient.invalidateQueries({ queryKey: ["staff-question-banks"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to create question bank.");
    },
  });

  const addQuestionMutation = useMutation({
    mutationFn: async () => {
      const created = await apiRequest<{ question_id: string }>(
        `/staff/question-banks/${selectedBankId}/questions`,
        {
          method: "POST",
          json: {
            question_type: "SINGLE_CHOICE_MCQ",
            stem_json: { text: stem.trim() },
            difficulty,
            options: [
              { option_key: "A", content_json: { text: optA.trim() } },
              { option_key: "B", content_json: { text: optB.trim() } },
              { option_key: "C", content_json: { text: optC.trim() } },
              { option_key: "D", content_json: { text: optD.trim() } },
            ],
            correct_option_key: correctKey,
            marks: Number(marks) || 1,
            negative_marks: 0,
          },
        },
      );
      await apiRequest(`/staff/questions/${created.question_id}/publish`, { method: "POST" });
      return created;
    },
    onSuccess: () => {
      setStem("");
      setOptA("");
      setOptB("");
      setOptC("");
      setOptD("");
      setCorrectKey("A");
      setError(null);
      setFeedback("MCQ question added and published to bank.");
      queryClient.invalidateQueries({ queryKey: ["staff-bank-questions", selectedBankId] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to add question.");
    },
  });

  const createExamMutation = useMutation({
    mutationFn: async () => {
      const bank = (banksQuery.data ?? []).find((b) => b.id === selectedBankId);
      const subjectId = selectedSubjectId || bank?.subject_id || "";
      const qCount = Math.max(1, bankQuestionsQuery.data?.length ?? 1);

      const created = await apiRequest<AssessmentSummary>("/staff/assessments", {
        method: "POST",
        json: {
          subject_id: subjectId,
          title: examTitle.trim(),
          duration_seconds: Math.max(60, (Number(durationMinutes) || 20) * 60),
          question_count: qCount,
          pass_mark: Number(passMark) || 0,
          blueprints: [
            {
              question_bank_id: selectedBankId,
              difficulty: "ANY",
              questions_to_draw: qCount,
              marks_per_question: 1,
            },
          ],
        },
      });

      await apiRequest(`/staff/assessments/${created.id}/publish`, { method: "POST" });
      let assigned = 0;
      if (assignAllOnCreate) {
        const res = await apiRequest<{ assigned_count: number }>(
          `/staff/assessments/${created.id}/assign-all`,
          {
            method: "POST",
            json: { duration_days: 30, attempt_limit: 2 },
          },
        );
        assigned = res.assigned_count;
      }
      return { created, assigned };
    },
    onSuccess: ({ created, assigned }) => {
      setExamTitle("");
      setError(null);
      setFeedback(
        `Exam "${created.title}" published${assignAllOnCreate ? ` and assigned to ${assigned} students` : ""}.`,
      );
      queryClient.invalidateQueries({ queryKey: ["staff-assessments"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to publish exam.");
    },
  });

  const assignAllMutation = useMutation({
    mutationFn: (assessmentId: string) =>
      apiRequest<{ assigned_count: number }>(`/staff/assessments/${assessmentId}/assign-all`, {
        method: "POST",
        json: { duration_days: 30, attempt_limit: 2 },
      }),
    onSuccess: (res) => {
      setError(null);
      setFeedback(`Assigned to ${res.assigned_count} registered students.`);
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to assign assessment.");
    },
  });

  const subjects = subjectsQuery.data ?? [];
  const banks = banksQuery.data ?? [];
  const bankQuestions = bankQuestionsQuery.data ?? [];
  const assessments = assessmentsQuery.data ?? [];

  const canAddQuestion =
    Boolean(selectedBankId) &&
    stem.trim().length > 3 &&
    optA.trim().length > 0 &&
    optB.trim().length > 0 &&
    optC.trim().length > 0 &&
    optD.trim().length > 0;

  return (
    <div className="flex flex-col gap-6">
      {feedback && (
        <div className="rounded-lg border border-[#16794A]/30 bg-[#16794A]/5 px-4 py-3 text-sm text-[#16794A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#B42318]/30 bg-[#B42318]/5 px-4 py-3 text-sm text-[#B42318]">
          {error}
        </div>
      )}

      {/* Step 1 & 2: Subject + Question Bank + Add MCQ */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <h3 className="text-base font-semibold text-[#14233B]">
              1. Subject &amp; Question Bank
            </h3>
          </CardHeader>
          <CardBody className="flex flex-col gap-4">
            <div>
              <label htmlFor="builder-subject" className="block text-xs font-medium text-[#14233B] mb-1">
                Subject
              </label>
              <select
                id="builder-subject"
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
              >
                <option value="">Select subject...</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="builder-bank" className="block text-xs font-medium text-[#14233B] mb-1">
                Select Existing Question Bank
              </label>
              <select
                id="builder-bank"
                value={selectedBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
              >
                <option value="">Choose a question bank...</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="border-t border-[#E2E7EF] pt-3 flex flex-col gap-2">
              <Input
                label="Or create a new question bank"
                value={newBankName}
                onChange={(e) => setNewBankName(e.target.value)}
                placeholder="e.g., Java Unit Test 1 Bank"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedSubjectId || newBankName.trim().length < 2 || createBankMutation.isPending}
                onClick={() => createBankMutation.mutate()}
              >
                <Plus className="h-4 w-4" />
                <span>Create Question Bank</span>
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#14233B]">
              2. Add MCQ Question (4 Options + Answer Key)
            </h3>
            {selectedBankId && (
              <span className="text-xs text-[#5B6779] tabular-nums">
                {bankQuestions.length} questions in bank
              </span>
            )}
          </CardHeader>
          <CardBody className="flex flex-col gap-3">
            <Input
              label="Question Stem"
              value={stem}
              onChange={(e) => setStem(e.target.value)}
              placeholder="Enter the question..."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Option A" value={optA} onChange={(e) => setOptA(e.target.value)} />
              <Input label="Option B" value={optB} onChange={(e) => setOptB(e.target.value)} />
              <Input label="Option C" value={optC} onChange={(e) => setOptC(e.target.value)} />
              <Input label="Option D" value={optD} onChange={(e) => setOptD(e.target.value)} />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="correct-opt" className="block text-xs font-medium text-[#14233B] mb-1">
                  Correct Answer
                </label>
                <select
                  id="correct-opt"
                  value={correctKey}
                  onChange={(e) => setCorrectKey(e.target.value as "A" | "B" | "C" | "D")}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
                >
                  <option value="A">Option A</option>
                  <option value="B">Option B</option>
                  <option value="C">Option C</option>
                  <option value="D">Option D</option>
                </select>
              </div>
              <Input
                label="Marks"
                type="number"
                min={1}
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
              />
              <div>
                <label htmlFor="q-diff" className="block text-xs font-medium text-[#14233B] mb-1">
                  Difficulty
                </label>
                <select
                  id="q-diff"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as "EASY" | "MEDIUM" | "HARD")}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#14233B]"
                >
                  <option value="EASY">EASY</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HARD">HARD</option>
                </select>
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              disabled={!canAddQuestion || addQuestionMutation.isPending}
              onClick={() => addQuestionMutation.mutate()}
            >
              <Plus className="h-4 w-4" />
              <span>{addQuestionMutation.isPending ? "Saving..." : "Add & Publish Question"}</span>
            </Button>
          </CardBody>
        </Card>
      </div>

      {/* Step 3: Publish New Test & Assign */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <h3 className="text-base font-semibold text-[#14233B]">
              3. Publish New Exam from Bank
            </h3>
          </CardHeader>
          <CardBody className="flex flex-col gap-3">
            <Input
              label="Assessment Title"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="e.g., Mid-Term Java Programming Test"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Duration (minutes)"
                type="number"
                min={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
              <Input
                label="Pass Mark"
                type="number"
                min={0}
                value={passMark}
                onChange={(e) => setPassMark(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#14233B] cursor-pointer">
              <input
                type="checkbox"
                checked={assignAllOnCreate}
                onChange={(e) => setAssignAllOnCreate(e.target.checked)}
                className="h-4 w-4 accent-[#1877F2]"
              />
              <span>Automatically assign to all registered students</span>
            </label>
            <Button
              variant="primary"
              size="sm"
              disabled={
                !selectedBankId ||
                bankQuestions.length === 0 ||
                examTitle.trim().length < 3 ||
                createExamMutation.isPending
              }
              onClick={() => createExamMutation.mutate()}
            >
              <Send className="h-4 w-4" />
              <span>
                {createExamMutation.isPending
                  ? "Publishing..."
                  : `Publish Exam (${bankQuestions.length} Qs)`}
              </span>
            </Button>
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#1877F2]" />
            <h3 className="text-base font-semibold text-[#14233B]">Published Assessments Catalog</h3>
          </CardHeader>
          <CardBody>
            {assessments.length === 0 ? (
              <p className="text-sm text-[#5B6779]">No assessments created yet.</p>
            ) : (
              <div className="divide-y divide-[#E2E7EF]">
                {assessments.map((a) => (
                  <div
                    key={a.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#14233B]">{a.title}</p>
                      <p className="text-xs text-[#5B6779] tabular-nums">
                        {a.question_count} questions · {Math.round(a.duration_seconds / 60)} min ·{" "}
                        {a.status}
                      </p>
                    </div>
                    {a.status === "PUBLISHED" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={assignAllMutation.isPending}
                        onClick={() => assignAllMutation.mutate(a.id)}
                      >
                        Assign to All Students
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

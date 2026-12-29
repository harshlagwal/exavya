import { expect, test } from "@playwright/test";

const READY_ID = "11111111-1111-1111-1111-111111111111";
const REVIEW_ID = "22222222-2222-2222-2222-222222222222";
const PUB_ID = "33333333-3333-3333-3333-333333333333";

const INTERVIEWS: Record<string, Record<string, unknown>> = {
  [READY_ID]: {
    id: READY_ID,
    discipline: "IT and Computer Science",
    role_title: "AI Engineer",
    language: "en-IN",
    status: "READY",
    consent_accepted: true,
    questions: [],
    created_at: "2026-12-25T10:00:00Z",
    ai_report: null,
    final_score: null,
    staff_decision: null,
    staff_feedback: null,
  },
  [REVIEW_ID]: {
    id: REVIEW_ID,
    discipline: "IT / Computer Science",
    role_title: null,
    language: "en-IN",
    status: "AI_REVIEW_READY",
    consent_accepted: true,
    questions: [
      {
        id: "q1",
        sequence_number: 1,
        difficulty_level: "basic",
        question_text: "Tell me about Python.",
        audio_url: null,
        answer_transcript: "I use Python daily.",
        duration_sec: 12,
        created_at: "2026-12-25T09:00:00Z",
      },
    ],
    created_at: "2026-12-25T09:00:00Z",
    ai_report: null,
    final_score: null,
    staff_decision: null,
    staff_feedback: null,
  },
  [PUB_ID]: {
    id: PUB_ID,
    discipline: "Data Science",
    role_title: null,
    language: "en-IN",
    status: "PUBLISHED",
    consent_accepted: true,
    questions: [
      {
        id: "q2",
        sequence_number: 1,
        difficulty_level: "basic",
        question_text: "Explain pandas DataFrames.",
        audio_url: null,
        answer_transcript: "Tabular data structures.",
        duration_sec: 15,
        created_at: "2026-12-24T09:00:00Z",
      },
    ],
    created_at: "2026-12-24T09:00:00Z",
    ai_report: {
      score: 7,
      confidence: 0.85,
      categories: {
        communication_clarity: 7,
        role_knowledge: 7,
        answer_accuracy: 7,
        project_understanding: 7,
        problem_solving: 7,
        explanation_quality: 7,
      },
      strengths: ["Clear explanation"],
      gaps: ["Add examples"],
      evidence_quotes: [],
      uncertainty_note: "",
      summary: "Good interview.",
    },
    final_score: 7,
    staff_decision: "APPROVED",
    staff_feedback: "Well done.",
  },
};

test.describe("Interview history session identity & 409 conflict handling", () => {
  test("READY, AI_REVIEW_READY, and PUBLISHED cards open their exact interview IDs and survive reload", async ({
    page,
  }) => {
    await page.route("**/api/v1/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.endsWith("/api/v1/me")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            user_id: "00000000-0000-0000-0000-000000000001",
            email: "cand@college.edu",
            full_name: "Test Candidate",
            roles: ["CANDIDATE"],
            permissions: [],
          }),
        });
      }
      if (url.includes("/api/v1/candidate/notifications")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ unread_count: 0, items: [] }),
        });
      }
      if (url.includes("/api/v1/interviews?") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            items: Object.values(INTERVIEWS),
            total: 3,
            limit: 20,
            offset: 0,
          }),
        });
      }
      if (url.endsWith("/api/v1/interviews") && method === "POST") {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            code: "ACTIVE_INTERVIEW_EXISTS",
            message: "You already have an active AI interview session. Complete or cancel it first.",
            details: { active_interview_id: READY_ID },
          }),
        });
      }
      const match = url.match(/\/api\/v1\/interviews\/([0-9a-f-]+)$/);
      if (match && INTERVIEWS[match[1]]) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(INTERVIEWS[match[1]]),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });

    await page.goto("/candidate/interview");
    await page.waitForTimeout(3800);

    // 409 active-session banner is clearly visible with Resume Session & Cancel & Start New
    await expect(page.getByText(/Active interview session already exists \(READY\)/i)).toBeVisible();

    // 1. Click READY card -> MUST show READY view (NOT Completed!) with Resume Session & Cancel Session
    await page.getByRole("button", { name: /AI Engineer/i }).click();
    await expect(page).toHaveURL(new RegExp(`interviewId=${READY_ID}`));
    await expect(page.getByText("AI Engineer", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resume Session/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Cancel Session/i })).toBeVisible();
    await expect(page.getByText(/Interview Completed — Pending Staff Review/i)).toHaveCount(0);

    // 2. Hard reload preserves the exact selected READY interview via URL param
    await page.reload();
    await page.waitForTimeout(3800);
    await expect(page.getByText("AI Engineer", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Resume Session/i })).toBeVisible();

    // 3. Back to history -> click AI_REVIEW_READY card
    await page.getByRole("button", { name: /Back to Setup & History/i }).click();
    await page.getByRole("button", { name: /AI_REVIEW_READY/i }).click();
    await expect(page).toHaveURL(new RegExp(`interviewId=${REVIEW_ID}`));
    await expect(page.getByText(/Interview Completed — Pending Staff Review/i)).toBeVisible();
    await expect(page.getByText(/1 questions recorded/i)).toBeVisible();

    // 4. Back to history -> click PUBLISHED card
    await page.getByRole("button", { name: /Back to Setup & History/i }).click();
    await page.getByRole("button", { name: /Data Science/i }).click();
    await expect(page).toHaveURL(new RegExp(`interviewId=${PUB_ID}`));
    await expect(page.getByText(/Interview Result Published/i)).toBeVisible();
    await expect(page.getByText(/7 \/ 10/i)).toBeVisible();
  });
});

import { expect, test } from "@playwright/test";

const CANDIDATE_EMAIL = process.env.E2E_CANDIDATE_EMAIL ?? "candidate.e2e@college.edu";
const CANDIDATE_PASS = process.env.E2E_CANDIDATE_PASSWORD ?? "Candidate@1234";
const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL ?? "staff.e2e@college.edu";
const STAFF_PASS = process.env.E2E_STAFF_PASSWORD ?? "Staff@123456";

test.describe("Exavya AI Interview End-to-End", () => {
  test("candidate interview -> ws streaming -> staff review -> publish -> candidate visibility", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      permissions: ["camera", "microphone"],
      ignoreHTTPSErrors: true,
    });
    const page = await context.newPage();

    const wsFrames: string[] = [];
    page.on("websocket", (ws) => {
      ws.on("framesent", (frame) => {
        wsFrames.push(typeof frame.payload === "string" ? frame.payload : "<binary>");
      });
    });

    // 1. Candidate Login
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(CANDIDATE_EMAIL);
    await page.locator("#password").fill(CANDIDATE_PASS);
    await page.getByLabel(/I accept the Privacy Policy/i).check();
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL(/\/candidate/);

    // 2. Navigate to AI Interview
    await page.goto("/candidate/interview");
    await expect(page.getByText(/Exavya AI Interview Studio/i)).toBeVisible({ timeout: 15_000 });

    // 3. Upload Resume + Verify Analysed Status + Consent + Start
    await page.locator('input[type="file"]').setInputFiles({
      name: "python_resume.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "Education: B.Tech Computer Science\n" +
          "Skills: Python, NumPy, Pandas, Matplotlib, FastAPI, PostgreSQL\n" +
          "Project: AI Interview Assessment System",
      ),
    });
    await expect(page.getByText("Analysed", { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByLabel(/I consent to voice transcription/i).check();
    await page.getByRole("button", { name: /Start AI Interview/i }).click();

    // 4. Verify Question #1 & Live Stream WS connection + Voice Flow guide
    await expect(page.getByText(/Question 1 of 8/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Live Stream/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Test Microphone/i })).toBeVisible();

    // 4b. Submit "Can you hear me?" -> must NOT consume Question 1
    const textarea = page.locator("#interview-transcript");
    await textarea.fill("Can you hear me?");
    await page.getByRole("button", { name: /Submit Answer/i }).click();
    await expect(page.getByText(/Yes, I can hear you clearly/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Question 1 of 8/i)).toBeVisible();

    // 5. Submit real Transcript Answer mentioning Matplotlib
    await textarea.fill(
      "Maine apne project mein NumPy, Pandas aur Matplotlib use kiya data visualization ke liye.",
    );
    await page.getByRole("button", { name: /Submit Answer/i }).click();

    // 6. Verify AI-generated follow-up Question #2 & resume-skill/project grounding
    await expect(page.getByText(/Question 2 of 8/i)).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(
        /NumPy|Pandas|Matplotlib|FastAPI|PostgreSQL|AI Interview Assessment System/i,
      ),
    ).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: "../docs/qa/screenshots/01_candidate_live_interview.png",
      fullPage: true,
    });

    // 7. Complete interview early
    await page.getByRole("button", { name: /Stop & Finish/i }).click();
    await expect(page.getByText(/Pending Staff Review/i)).toBeVisible({ timeout: 15_000 });

    // Verify WS frames were sent
    expect(wsFrames.length).toBeGreaterThan(0);

    // 8. Staff Login & Review & Publish in a fresh context
    const staffCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const staffPage = await staffCtx.newPage();
    await staffPage.goto("/staff/login");
    await staffPage.getByLabel(/email/i).fill(STAFF_EMAIL);
    await staffPage.locator("#password").fill(STAFF_PASS);

    const [totpResp] = await Promise.all([
      staffPage.waitForResponse(
        (r) => r.url().includes("/api/v1/auth/staff/dev-totp") && r.request().method() === "GET",
      ),
      staffPage.getByRole("button", { name: /Fill dev authenticator code/i }).click(),
    ]);
    expect(totpResp.status()).toBe(200);
    const totpJson = (await totpResp.json()) as { code: string; seconds_remaining: number };
    expect(totpJson.code).toMatch(/^\d{6}$/);
    expect(totpJson.seconds_remaining).toBeGreaterThan(0);

    const totpInput = staffPage.getByLabel(/Authenticator code/i);
    await expect(totpInput).toHaveValue(totpJson.code);

    const [loginResp] = await Promise.all([
      staffPage.waitForResponse(
        (r) => r.url().includes("/api/v1/auth/staff/login") && r.request().method() === "POST",
      ),
      staffPage.getByRole("button", { name: /sign in|log in/i }).click(),
    ]);
    const loginReqBody = loginResp.request().postDataJSON() as { totp_code: string };
    expect(loginReqBody.totp_code).toBe(totpJson.code);
    expect(loginResp.status()).toBe(200);

    await staffPage.waitForURL(/\/operations/);

    await staffPage.goto("/operations/interviews");
    await staffPage.locator("button", { hasText: /AI_REVIEW_READY/i }).first().click();
    await expect(staffPage.getByText(/AI Advisory Rubric/i)).toBeVisible({ timeout: 10_000 });

    await staffPage.getByRole("button", { name: /Save Staff Review/i }).click();
    await expect(staffPage.getByText(/Staff review notes saved/i)).toBeVisible({ timeout: 10_000 });

    await staffPage.getByRole("button", { name: /Publish Result/i }).click();
    await expect(staffPage.getByText(/Result published/i)).toBeVisible({ timeout: 10_000 });
    await staffPage.screenshot({
      path: "../docs/qa/screenshots/02_staff_review_publish.png",
      fullPage: true,
    });

    // 9. Candidate Result Visibility
    await page.reload();
    await page.locator("button", { hasText: /PUBLISHED/i }).first().click();
    await expect(page.getByText(/Interview Result Published/i)).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: "../docs/qa/screenshots/03_candidate_published_result.png",
      fullPage: true,
    });

    await staffCtx.close();
    await context.close();
  });
});

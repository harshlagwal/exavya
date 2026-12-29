import { expect, test } from "@playwright/test";

const CANDIDATE_EMAIL = process.env.E2E_CANDIDATE_EMAIL ?? "candidate.e2e@college.edu";
const CANDIDATE_PASS = process.env.E2E_CANDIDATE_PASSWORD ?? "Candidate@1234";

test.describe("Exavya Dedicated AI Interview Landing Page", () => {
  test("public access, navbar link, modal keyboard escape, screenshots, and auth redirect", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    // 1. Navigate from main landing page navbar link without authentication
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByRole("link", { name: "AI Interview", exact: true }).first().click();
    await expect(page).toHaveURL(/\/ai-interview$/);

    // 2. Verify editorial hero, 3 cards, sections, and trust links
    await expect(
      page.getByRole("heading", { name: /An interview beyond the ordinary\./i }),
    ).toBeVisible();
    await expect(page.getByText("Your experience, understood.")).toBeVisible();
    await expect(page.getByText("A conversation that adapts.")).toBeVisible();
    await expect(page.getByText("Feedback with evidence.")).toBeVisible();
    await expect(page.getByTestId("white-dots-arc")).toBeVisible();
    await expect(page.getByTestId("white-dots-drift")).toBeVisible();
    await expect(page.getByTestId("white-dots-orbit")).toBeVisible();
    await expect(page.getByText("IT and Computer Science")).toBeVisible();
    await expect(page.getByText("Arts and Humanities")).toBeVisible();
    await expect(page.getByRole("link", { name: /Privacy Policy/i }).first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: /AI Interview and Monitoring Notice/i }),
    ).toBeVisible();

    // Desktop screenshot & overflow check
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(desktopOverflow).toBe(false);
    await page.screenshot({
      path: "../docs/qa/screenshots/ai_interview_landing_desktop.png",
      fullPage: true,
    });

    // 3. Open Quick-View Modal, capture screenshot, and close via Escape key
    await page.getByRole("button", { name: /Your experience, understood\./i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/What to expect/i)).toBeVisible();
    await page.screenshot({
      path: "../docs/qa/screenshots/ai_interview_landing_modal.png",
    });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // 4. Mobile responsive check & screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({
      path: "../docs/qa/screenshots/ai_interview_landing_mobile.png",
      fullPage: true,
    });

    // 5. Unauthenticated CTA -> /login?next=/candidate/interview -> returns to /candidate/interview
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /Start Your AI Interview/i }).click();
    await expect(page).toHaveURL(/\/login\?next=(\/|%2F)candidate(\/|%2F)interview/);

    await page.getByLabel(/email/i).fill(CANDIDATE_EMAIL);
    await page.locator("#password").fill(CANDIDATE_PASS);
    await page.getByLabel(/I accept the Privacy Policy/i).check();
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await expect(page).toHaveURL(/\/candidate\/interview/, { timeout: 15_000 });
  });
});

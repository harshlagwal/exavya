import { expect, test, type Page } from "@playwright/test";

async function mockCandidateApis(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.endsWith("/api/v1/me")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: "00000000-0000-0000-0000-000000000001",
          email: "candidate.nav@college.edu",
          full_name: "Nav Test Candidate",
          roles: ["CANDIDATE"],
          permissions: [],
          institution_id: null,
          programme: "B.Tech CS",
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

    if (url.includes("/api/v1/interviews?") || url.endsWith("/api/v1/interviews")) {
      if (method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }),
        });
      }
    }

    if (url.includes("/api/v1/candidate/attempts")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (url.includes("/api/v1/candidate/analytics")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          released_count: 0,
          overall_average_percentage: 0,
          subjects: [],
        }),
      });
    }

    if (url.includes("/api/v1/candidate/reports")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (url.includes("/api/v1/candidate/appeals")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (url.includes("/api/v1/candidate/assignments")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (url.includes("/api/v1/candidate/dashboard")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ assignments: [], attempts: [], notifications: [], items: [] }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
}

async function assertSidebarLinkClickable(page: Page, linkName: string) {
  const nav = page.getByRole("navigation", { name: "Portal Navigation" });
  const link = nav.getByRole("link", { name: linkName });
  await expect(link).toBeVisible();
  await link.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(80);
  const result = await link.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      ok: hit === el || el.contains(hit),
      hitTag: hit?.tagName ?? "null",
      hitId: (hit as HTMLElement | null)?.id ?? "",
      hitClass: (hit as HTMLElement | null)?.className ?? "",
      url: window.location.pathname,
    };
  });
  expect(
    result.ok,
    `Sidebar link "${linkName}" at ${result.url} covered by <${result.hitTag} id="${result.hitId}" class="${result.hitClass}">`,
  ).toBe(true);
}

test.describe("Navigation stability after visiting AI Interview", () => {
  test("all candidate sidebar routes work repeatedly after entering AI Interview without reload", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    let documentLoads = 0;

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) {
        // Count only real document navigations checked via window marker below
      }
    });

    await mockCandidateApis(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/candidate/dashboard");
    await page.evaluate(() => {
      (window as unknown as { __spaMarker?: string }).__spaMarker = "alive";
    });
    documentLoads += 1;

    // Wait for intro overlay to finish & unmount cleanly
    await page.waitForTimeout(3800);
    await expect(page.locator("#introOverlay")).toHaveCount(0);

    const routeMatrix = [
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "Attempts & Results", url: /\/candidate\/attempts/, heading: /Attempts/i },
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "Examination Reports", url: /\/candidate\/reports/, heading: /Reports/i },
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "System Readiness", url: /\/candidate\/readiness/, heading: /Readiness/i },
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "Appeals & Reviews", url: /\/candidate\/appeals/, heading: /Appeals/i },
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "Profile & Institution", url: /\/candidate\/profile/, heading: /Profile/i },
      { label: "AI Interview", url: /\/candidate\/interview/, heading: /Exavya AI Interview Studio/i },
      { label: "Proctoring Policy", url: /\/candidate\/proctoring-policy/, heading: /Proctoring/i },
    ];

    for (const step of routeMatrix) {
      await assertSidebarLinkClickable(page, step.label);
      await page.getByRole("link", { name: step.label }).first().click();
      await expect(page).toHaveURL(step.url, { timeout: 10_000 });
      await expect(page.locator("main").getByText(step.heading).first()).toBeVisible({
        timeout: 10_000,
      });

      // Verify no full document reload happened
      const marker = await page.evaluate(
        () => (window as unknown as { __spaMarker?: string }).__spaMarker,
      );
      expect(marker).toBe("alive");
    }

    // Browser back / forward check
    await page.goBack();
    await expect(page).toHaveURL(/\/candidate\/interview/);
    await page.goForward();
    await expect(page).toHaveURL(/\/candidate\/proctoring-policy/);

    expect(documentLoads).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  test("AI Interview layout has no horizontal overflow across desktop, tablet, and mobile viewports", async ({
    page,
  }) => {
    await mockCandidateApis(page);
    await page.goto("/candidate/interview");
    await page.waitForTimeout(3800);

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(() => {
        const main = document.querySelector("main");
        return {
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          mainOverflow: main ? main.scrollWidth - main.clientWidth : 0,
        };
      });
      expect(
        overflow.docOverflow,
        `Document horizontal overflow at ${vp.width}x${vp.height}`,
      ).toBeLessThanOrEqual(2);
      expect(
        overflow.mainOverflow,
        `Main content horizontal overflow at ${vp.width}x${vp.height}`,
      ).toBeLessThanOrEqual(2);
    }
  });
});

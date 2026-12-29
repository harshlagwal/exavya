import { expect, test } from "@playwright/test";

test("full-height portal shell fills viewport with single scroll container and zero outer scrollbar", async ({
  page,
}) => {
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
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
    if (url.includes("/api/v1/interviews")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: [
            {
              id: "1",
              discipline: "IT and Computer Science",
              status: "PUBLISHED",
              final_score: 0,
              created_at: "2026-12-25T10:00:00Z",
            },
            {
              id: "2",
              discipline: "Data Science",
              status: "PUBLISHED",
              final_score: 1,
              created_at: "2026-12-24T10:00:00Z",
            },
          ],
          total: 2,
          limit: 20,
          offset: 0,
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  const viewports = [
    { width: 2048, height: 768 },
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ];

  await page.goto("/candidate/interview");
  await page.waitForTimeout(3800);

  for (const vp of viewports) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(120);

    const m = await page.evaluate(() => {
      const root = document.getElementById("root");
      const shell = root?.firstElementChild as HTMLElement | null;
      const aside = document.querySelector("aside") as HTMLElement | null;
      const main = document.querySelector("main") as HTMLElement | null;
      return {
        innerH: window.innerHeight,
        innerW: window.innerWidth,
        docScrollH: document.documentElement.scrollHeight,
        docScrollW: document.documentElement.scrollWidth,
        shellH: shell ? Math.round(shell.getBoundingClientRect().height) : 0,
        asideH: aside ? Math.round(aside.getBoundingClientRect().height) : 0,
        mainH: main ? Math.round(main.getBoundingClientRect().height) : 0,
        mainScrollH: main ? main.scrollHeight : 0,
        mainPos: main ? getComputedStyle(main).position : "",
      };
    });

    expect(
      m.docScrollH,
      `Document scrollHeight must equal viewport height at ${vp.width}x${vp.height} (no outer scrollbar)`,
    ).toBeLessThanOrEqual(m.innerH + 1);
    expect(
      m.docScrollW,
      `No horizontal document overflow at ${vp.width}x${vp.height}`,
    ).toBeLessThanOrEqual(m.innerW + 2);
    expect(m.shellH, `Shell fills viewport height at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(
      m.innerH - 1,
    );
    expect(m.mainPos, `<main> must be relative positioning context at ${vp.width}x${vp.height}`).toBe(
      "relative",
    );
    if (vp.width >= 1024) {
      expect(m.asideH, `Sidebar fills shell height at ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(
        m.innerH - 1,
      );
    }

    if (vp.width === 2048 && vp.height === 768) {
      await page.screenshot({
        path: "../docs/qa/screenshots/portal_layout_2048x768_fixed.png",
        fullPage: false,
      });
    }
  }
});

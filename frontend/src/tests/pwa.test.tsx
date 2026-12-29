import fs from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PwaUpdateToast } from "../components/mobile/PwaUpdateToast";
import { PWA_UPDATE_EVENT, isProtectedPwaRoute } from "../lib/pwa/registerServiceWorker";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");

describe("M1 PWA Foundation", () => {
  it("provides a valid web app manifest with existing icon files", () => {
    const manifestPath = path.join(PUBLIC_DIR, "manifest.webmanifest");
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.short_name).toBe("Exavya");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/candidate/dashboard");
    expect(manifest.theme_color).toBe("#1877F2");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    for (const icon of manifest.icons) {
      const filePath = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ""));
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(500);
    }
    expect(fs.existsSync(path.join(PUBLIC_DIR, "icons/apple-touch-icon.png"))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC_DIR, "offline.html"))).toBe(true);
  });

  it("enforces static-only caching rules in sw.js (never /api/*)", () => {
    const sw = fs.readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf-8");
    expect(sw).toContain('if (url.pathname.startsWith("/api/")) return;');
    expect(sw).toContain('if (url.origin !== self.location.origin) return;');
    expect(sw).toContain('if (request.method !== "GET") return;');
    expect(sw).toContain('caches.match("/offline.html")');
    expect(sw).not.toMatch(/caches\.open\([^)]*\).*\/api\//s);
  });

  it("identifies protected exam, interview, and companion routes", () => {
    expect(isProtectedPwaRoute("/candidate/exam/abc-123")).toBe(true);
    expect(isProtectedPwaRoute("/candidate/interview")).toBe(true);
    expect(isProtectedPwaRoute("/companion/123456")).toBe(true);
    expect(isProtectedPwaRoute("/candidate/dashboard")).toBe(false);
    expect(isProtectedPwaRoute("/")).toBe(false);
  });

  it("suppresses update toast during active exams and live interviews", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/candidate/exam/abc-123"]}>
        <PwaUpdateToast />
      </MemoryRouter>,
    );
    act(() => {
      window.dispatchEvent(new Event(PWA_UPDATE_EVENT));
    });
    expect(screen.queryByTestId("pwa-update-toast")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={["/candidate/interview"]}>
        <PwaUpdateToast />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("pwa-update-toast")).not.toBeInTheDocument();
  });

  it("shows non-intrusive update toast on normal routes when SW update waits", () => {
    render(
      <MemoryRouter initialEntries={["/candidate/dashboard"]}>
        <PwaUpdateToast />
      </MemoryRouter>,
    );
    act(() => {
      window.dispatchEvent(new Event(PWA_UPDATE_EVENT));
    });
    expect(screen.getByTestId("pwa-update-toast")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });
});

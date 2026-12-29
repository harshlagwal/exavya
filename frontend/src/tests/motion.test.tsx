import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SmoothScrollProvider } from "../lib/motion/SmoothScrollProvider";
import { prefersReducedMotion } from "../lib/motion/gsapConfig";

const mockDestroy = vi.fn();
const mockOn = vi.fn();
const mockOff = vi.fn();
const mockRaf = vi.fn();
const mockScrollTo = vi.fn();

vi.mock("lenis", () => ({
  default: vi.fn().mockImplementation(() => ({
    on: mockOn,
    off: mockOff,
    raf: mockRaf,
    scrollTo: mockScrollTo,
    destroy: mockDestroy,
  })),
}));

describe("M6 GSAP + Lenis Motion Infrastructure", () => {
  afterEach(() => {
    mockDestroy.mockClear();
    mockOn.mockClear();
    mockOff.mockClear();
    mockRaf.mockClear();
    mockScrollTo.mockClear();
  });

  it("skips Lenis instantiation when prefers-reduced-motion is reduce", async () => {
    const LenisModule = await import("lenis");
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      configurable: true,
    });

    expect(prefersReducedMotion()).toBe(true);

    render(
      <MemoryRouter>
        <SmoothScrollProvider>
          <div>Public Content</div>
        </SmoothScrollProvider>
      </MemoryRouter>,
    );

    expect(LenisModule.default).not.toHaveBeenCalled();
  });

  it("creates Lenis with autoRaf: false and syncTouch: false, and cleans up on unmount", async () => {
    const LenisModule = await import("lenis");
    vi.mocked(LenisModule.default).mockClear();
    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
      configurable: true,
    });

    const { unmount } = render(
      <MemoryRouter>
        <SmoothScrollProvider>
          <div>Public Content</div>
        </SmoothScrollProvider>
      </MemoryRouter>,
    );

    expect(LenisModule.default).toHaveBeenCalledWith(
      expect.objectContaining({
        autoRaf: false,
        syncTouch: false,
        smoothWheel: true,
        lerp: 0.1,
      }),
    );

    unmount();
    expect(mockOff).toHaveBeenCalled();
    expect(mockDestroy).toHaveBeenCalledTimes(1);
  });
});

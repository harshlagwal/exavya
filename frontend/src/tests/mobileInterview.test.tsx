import { act, render, renderHook, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { CandidateCameraPreview } from "../features/interviews/CandidateCameraPreview";
import { useLiveVoiceInterview } from "../features/interviews/useLiveVoiceInterview";

describe("M4 Live AI Interview Mobile Hardening", () => {
  it("renders candidate camera video with autoPlay, muted, and playsInline", () => {
    const videoRef = createRef<HTMLVideoElement>();
    const { container } = render(
      <CandidateCameraPreview
        mode="laptop"
        phoneConnected={false}
        camActive={true}
        camDenied={false}
        videoRef={videoRef}
        onPairPhone={vi.fn()}
        onRetryCamera={vi.fn()}
      />,
    );
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.hasAttribute("autoplay")).toBe(true);
    expect(video?.muted).toBe(true);
    expect(video?.hasAttribute("playsinline")).toBe(true);
  });

  it("shows clear camera recovery guidance and Retry button when permission denied", () => {
    const onRetry = vi.fn();
    render(
      <CandidateCameraPreview
        mode="laptop"
        phoneConnected={false}
        camActive={false}
        camDenied={true}
        videoRef={createRef<HTMLVideoElement>()}
        onPairPhone={vi.fn()}
        onRetryCamera={onRetry}
      />,
    );
    expect(screen.getByText(/Camera blocked/i)).toBeTruthy();
    const retryBtn = screen.getByRole("button", { name: /Retry Camera/i });
    retryBtn.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("exposes audio unlock and non-destructive interruption controls without auto-submitting", () => {
    const { result } = renderHook(() => useLiveVoiceInterview({}));
    expect(result.current.state).toBe("IDLE");
    expect(result.current.audioBlocked).toBe(false);
    expect(result.current.sessionInterrupted).toBe(false);
    expect(typeof result.current.unlockAudio).toBe("function");
    expect(typeof result.current.dismissInterrupt).toBe("function");

    // Backgrounding an IDLE session must not trigger an interruption or auto-finish.
    act(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.state).toBe("IDLE");
    expect(result.current.sessionInterrupted).toBe(false);
  });
});

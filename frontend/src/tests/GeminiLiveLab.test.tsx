import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { GeminiLiveLabPage } from "../features/gemini-live-lab/GeminiLiveLabPage";
import { useGeminiLiveSession } from "../features/gemini-live-lab/useGeminiLiveSession";

function mockMatchMedia() {
  const origMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  return () => {
    window.matchMedia = origMatchMedia;
  };
}

describe("Gemini Live Lab (Isolated WebRTC Prototype)", () => {
  it("handles permission denial, missing mic, session lifecycle, 10-min duration, transcripts, interruption, mute, retry, and cleanup", async () => {
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack, enabled: true }],
      getAudioTracks: () => [{ stop: stopTrack, enabled: true }],
    } as unknown as MediaStream;

    const origMedia = navigator.mediaDevices;
    const deniedErr = new Error("Permission denied");
    deniedErr.name = "NotAllowedError";
    const missingErr = new Error("Requested device not found");
    missingErr.name = "NotFoundError";

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValueOnce(deniedErr)
          .mockRejectedValueOnce(missingErr),
      },
    });

    // 1) Microphone permission denied -> ERROR
    const { result, unmount } = renderHook(() => useGeminiLiveSession());
    await act(async () => {
      await result.current.startSession();
    });
    expect(result.current.state).toBe("ERROR");
    expect(result.current.error).toMatch(/Microphone permission denied/i);

    // 2) Missing microphone -> ERROR
    await act(async () => {
      await result.current.startSession();
    });
    expect(result.current.state).toBe("ERROR");
    expect(result.current.error).toMatch(/No microphone device/i);

    // 3) Full mocked WebRTC session + 600s duration + transcripts + interruption + mute + end
    const setAudioEnabled = vi.fn();
    const closeTransport = vi.fn();
    const completeSession = vi.fn().mockResolvedValue(undefined);
    const sendGreeting = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    async function* fakeReceive() {
      yield { event_type: "output.transcript.start", transcript_id: "m1", delta: "Hello " };
      yield { event_type: "output.transcript.delta", transcript_id: "m1", delta: "Harsh!" };
      yield { event_type: "output.interrupted", transcript_id: "m1" };
      yield { event_type: "input.transcript.start", transcript_id: "u1", delta: "Hi " };
      yield { event_type: "input.transcript.stop", transcript_id: "u1", delta: "there" };
    }

    const connectSpy = vi.fn().mockResolvedValue({
      send: sendGreeting,
      complete: completeSession,
      receive: fakeReceive,
    });

    const hook2 = renderHook(() =>
      useGeminiLiveSession({
        createSessionFn: vi.fn().mockResolvedValue({
          interaction_id: "inter-1",
          auth_token: "auth_tokens/ephemeral-tok",
          model: "gemini-live-1",
          expires_at: new Date().toISOString(),
          max_session_seconds: 600,
        }),
        createTransportFn: vi.fn().mockReturnValue({
          setAudioEnabled,
          close: closeTransport,
        } as never),
        createClientFn: vi.fn().mockReturnValue({
          interactions: {
            connect: connectSpy,
          },
        } as never),
      }),
    );

    act(() => {
      hook2.result.current.setLanguage("hinglish");
    });
    expect(hook2.result.current.language).toBe("hinglish");
    expect(hook2.result.current.maxSessionSeconds).toBe(600);
    expect(hook2.result.current.remainingSeconds).toBe(600);

    await act(async () => {
      await hook2.result.current.startSession();
    });

    expect(connectSpy).toHaveBeenCalledWith(
      "inter-1",
      expect.objectContaining({ api_version: "v1beta" }),
    );
    expect(sendGreeting).toHaveBeenCalledTimes(1);
    expect(hook2.result.current.transcripts).toEqual([
      { id: "m1", role: "model", text: "Hello Harsh!", isFinal: false },
      { id: "u1", role: "user", text: "Hi there", isFinal: true },
    ]);

    act(() => {
      hook2.result.current.toggleMute();
    });
    expect(setAudioEnabled).toHaveBeenCalledWith(false);
    expect(hook2.result.current.muted).toBe(true);

    await act(async () => {
      await hook2.result.current.endSession();
    });
    expect(completeSession).toHaveBeenCalledTimes(1);
    expect(closeTransport).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();
    expect(hook2.result.current.state).toBe("COMPLETED");
    expect(hook2.result.current.transcripts).toEqual([]);

    unmount();
    hook2.unmount();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
  });

  it("handles WebRTC connect failure cleanly and allows retry", async () => {
    const fakeStream = {
      getTracks: () => [{ stop: vi.fn(), enabled: true }],
      getAudioTracks: () => [{ stop: vi.fn(), enabled: true }],
    } as unknown as MediaStream;

    const origMedia = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    const connectSpy = vi
      .fn()
      .mockRejectedValueOnce(new Error("ICE failed"))
      .mockResolvedValueOnce({
        send: vi.fn().mockResolvedValue(undefined),
        complete: vi.fn().mockResolvedValue(undefined),
      });

    const hook = renderHook(() =>
      useGeminiLiveSession({
        createSessionFn: vi.fn().mockResolvedValue({
          interaction_id: "inter-2",
          auth_token: "auth_tokens/tok2",
          model: "gemini-live-1",
          expires_at: new Date().toISOString(),
          max_session_seconds: 600,
        }),
        createTransportFn: vi.fn().mockReturnValue({
          setAudioEnabled: vi.fn(),
          close: vi.fn(),
        } as never),
        createClientFn: vi.fn().mockReturnValue({
          interactions: { connect: connectSpy },
        } as never),
      }),
    );

    await act(async () => {
      await hook.result.current.startSession();
    });
    expect(hook.result.current.state).toBe("ERROR");
    expect(hook.result.current.error).toMatch(/WebRTC handshake failed/i);

    await act(async () => {
      await hook.result.current.startSession();
    });
    expect(hook.result.current.state).toBe("LISTENING");
    expect(hook.result.current.error).toBeNull();

    hook.unmount();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
  });

  it("enforces admin-only access on GeminiLiveLabPage and renders 10:00 timer & status banner for admin", async () => {
    const restoreMatchMedia = mockMatchMedia();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return new Response(
          JSON.stringify({ user_id: "c1", email: "cand@example.edu", roles: ["CANDIDATE"] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });

    const client1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={client1}>
        <MemoryRouter>
          <GeminiLiveLabPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Platform Administrator Access Required/i)).toBeInTheDocument();
    unmount();

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return new Response(
          JSON.stringify({
            user_id: "a1",
            email: "admin@example.edu",
            roles: ["SUPER_ADMIN"],
            permissions: ["role:assign"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/dev/gemini-live/status")) {
        return new Response(
          JSON.stringify({
            enabled: true,
            environment: "development",
            production_blocked: false,
            api_key_configured: true,
            api_key_source_conflict: false,
            model: "gemini-live-1",
            max_session_seconds: 600,
            sdk_version: "3.12.0",
            sdk_compatible: true,
            api_version: "v1beta",
            base_url_override_detected: false,
            available: true,
            message: "Gemini Live Lab is configured and ready for admin testing.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });

    const client2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client2}>
        <MemoryRouter>
          <GeminiLiveLabPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Prototype Cost & Privacy Notice/i)).toBeInTheDocument();
    expect(await screen.findByText(/configured and ready/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Session timer").textContent).toContain("10:00 / 10:00");
    const select = screen.getByLabelText(/Conversation Language/i) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "hi-IN" } });
    expect(select.value).toBe("hi-IN");

    fetchMock.mockRestore();
    restoreMatchMedia();
  });
});

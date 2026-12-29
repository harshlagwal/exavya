import { describe, expect, it, vi } from "vitest";
import {
  createCvTemporalState,
  CV_ABSENCE_REARM_MS,
  CV_GRACE_PERIOD_MS,
  evaluateCvPredictions,
  handleServerPhoneEventResponse,
  PHONE_CONFIDENCE_THRESHOLD,
  uploadConfirmedEventEvidence,
} from "../lib/proctoring/useCameraProctoring";

describe("CV temporal object detection policy", () => {
  it("ignores a single-frame phone-like false detection", () => {
    const state = createCvTemporalState();
    const res = evaluateCvPredictions(
      [
        { class: "person", score: 0.92 },
        { class: "cell phone", score: 0.85 },
      ],
      state,
    );
    expect(res).toEqual({ action: "NONE" });
    expect(state.phoneStreak).toBe(1);
  });

  it("emits PHONE_LIKE_OBJECT only after 3 consecutive high-confidence frames without spamming", () => {
    const state = createCvTemporalState();
    const phoneFrame = [
      { class: "person", score: 0.91 },
      { class: "cell phone", score: 0.824 },
    ];

    expect(evaluateCvPredictions(phoneFrame, state, 2_000)).toEqual({ action: "NONE" });
    expect(evaluateCvPredictions(phoneFrame, state, 6_000)).toEqual({ action: "NONE" });

    const third = evaluateCvPredictions(phoneFrame, state, 10_000);
    expect(third).toEqual({
      action: "EMIT_PHONE_FLAG",
      confidence: 0.824,
      detectionClass: "cell phone",
      consecutiveFrames: 3,
      rearmedAfterAbsenceMs: null,
    });

    // 4th consecutive frame in the same streak (within 15s grace) should not emit
    expect(evaluateCvPredictions(phoneFrame, state, 12_000)).toEqual({ action: "NONE" });
  });

  it("re-emits after 15s grace period or 5s absence re-arming", () => {
    const state = createCvTemporalState();
    const phoneFrame = [
      { class: "person", score: 0.9 },
      { class: "cell phone", score: 0.85 },
    ];
    const clearFrame = [{ class: "person", score: 0.92 }];

    // First confirmation at t=12_000
    evaluateCvPredictions(phoneFrame, state, 4_000);
    evaluateCvPredictions(phoneFrame, state, 8_000);
    expect(evaluateCvPredictions(phoneFrame, state, 12_000).action).toBe("EMIT_PHONE_FLAG");

    // Still present at t=20_000 (< 15s grace) -> suppressed
    expect(evaluateCvPredictions(phoneFrame, state, 20_000)).toEqual({ action: "NONE" });

    // Still present at t=12_000 + CV_GRACE_PERIOD_MS -> renewed warning
    expect(
      evaluateCvPredictions(phoneFrame, state, 12_000 + CV_GRACE_PERIOD_MS).action,
    ).toBe("EMIT_PHONE_FLAG");

    // Phone disappears for >= 5s then returns for 3 frames -> re-armed
    evaluateCvPredictions(clearFrame, state, 30_000);
    evaluateCvPredictions(clearFrame, state, 30_000 + CV_ABSENCE_REARM_MS);
    expect(evaluateCvPredictions(phoneFrame, state, 36_000)).toEqual({ action: "NONE" });
    expect(evaluateCvPredictions(phoneFrame, state, 37_000)).toEqual({ action: "NONE" });
    const rearmed = evaluateCvPredictions(phoneFrame, state, 38_000);
    expect(rearmed.action).toBe("EMIT_PHONE_FLAG");
  });

  it("resets streak on low-confidence detection below threshold", () => {
    const state = createCvTemporalState();
    evaluateCvPredictions(
      [
        { class: "person", score: 0.9 },
        { class: "cell phone", score: 0.81 },
      ],
      state,
    );
    expect(state.phoneStreak).toBe(1);

    const low = evaluateCvPredictions(
      [
        { class: "person", score: 0.9 },
        { class: "cell phone", score: PHONE_CONFIDENCE_THRESHOLD - 0.08 },
      ],
      state,
    );
    expect(low).toEqual({ action: "NONE" });
    expect(state.phoneStreak).toBe(0);
  });

  it("emits nothing when no phone is present and person is visible", () => {
    const state = createCvTemporalState();
    const res = evaluateCvPredictions([{ class: "person", score: 0.95 }], state);
    expect(res).toEqual({ action: "NONE" });
    expect(state.phoneStreak).toBe(0);
    expect(state.absentStreak).toBe(0);
  });

  it("emits FACE_ABSENT after 2 consecutive frames without a person", () => {
    const state = createCvTemporalState();
    expect(evaluateCvPredictions([], state)).toEqual({ action: "NONE" });
    expect(evaluateCvPredictions([], state)).toEqual({
      action: "EMIT_FACE_ABSENT",
      confidence: 0.85,
      consecutiveFrames: 2,
    });
  });
});

describe("Event-linked snapshot capture & upload", () => {
  it("captures and uploads exactly once per persisted event_id", async () => {
    const uploaded = new Set<string>();
    const captureFn = vi.fn(async () => new Blob(["jpeg-data"], { type: "image/jpeg" }));
    const uploadFn = vi.fn(async () => ({ evidence_id: "ev-1", storage_status: "AVAILABLE" }));
    const target = {} as HTMLVideoElement;

    const first = await uploadConfirmedEventEvidence({
      attemptId: "att-1",
      eventId: "evt-1",
      cameraSource: "LAPTOP",
      capturedAt: "2026-12-25T12:00:00Z",
      target,
      uploadedEventIds: uploaded,
      captureFn,
      uploadFn,
    });
    expect(first).toBe("uploaded");
    expect(captureFn).toHaveBeenCalledTimes(1);
    expect(uploadFn).toHaveBeenCalledTimes(1);

    // Duplicate retry for the same eventId is prevented
    const dup = await uploadConfirmedEventEvidence({
      attemptId: "att-1",
      eventId: "evt-1",
      cameraSource: "LAPTOP",
      capturedAt: "2026-12-25T12:00:00Z",
      target,
      uploadedEventIds: uploaded,
      captureFn,
      uploadFn,
    });
    expect(dup).toBe("skipped_duplicate");
    expect(captureFn).toHaveBeenCalledTimes(1);
    expect(uploadFn).toHaveBeenCalledTimes(1);
  });

  it("handles camera unavailable gracefully without throwing", async () => {
    const uploaded = new Set<string>();
    const uploadFn = vi.fn();

    const res = await uploadConfirmedEventEvidence({
      attemptId: "att-1",
      eventId: "evt-2",
      cameraSource: "UNKNOWN",
      capturedAt: "2026-12-25T12:00:00Z",
      target: null,
      uploadedEventIds: uploaded,
      uploadFn,
    });
    expect(res).toBe("unavailable");
    expect(uploadFn).not.toHaveBeenCalled();
  });

  it("handles upload network failure gracefully without stopping assessment", async () => {
    const uploaded = new Set<string>();
    const captureFn = vi.fn(async () => new Blob(["jpeg-data"], { type: "image/jpeg" }));
    const uploadFn = vi.fn(async () => {
      throw new Error("Network offline");
    });

    const res = await uploadConfirmedEventEvidence({
      attemptId: "att-1",
      eventId: "evt-3",
      cameraSource: "PHONE_COMPANION",
      capturedAt: "2026-12-25T12:00:00Z",
      target: {} as HTMLImageElement,
      uploadedEventIds: uploaded,
      captureFn,
      uploadFn,
    });
    expect(res).toBe("failed");
  });
});

describe("Server-authoritative 3-warning response handling", () => {
  it("displays Warning 1 and Warning 2 without local termination and deduplicates retries", async () => {
    const lastWarning = { current: 0 };
    const onWarning = vi.fn();
    const onAutoExit = vi.fn();
    const uploadHelper = vi.fn(async () => "uploaded" as const);

    await handleServerPhoneEventResponse({
      attemptId: "att-1",
      res: {
        event_id: "e1",
        warning_issued: true,
        warning_count: 1,
        attempt_status: "IN_PROGRESS",
        routed_to_review: true,
        warning_message: "Warning 1 of 3: Remove phone.",
      },
      cameraSource: "LAPTOP",
      occurredAt: "2026-12-25T13:00:00Z",
      target: null,
      uploadedEventIds: new Set(),
      lastDisplayedWarningCount: lastWarning,
      onWarning,
      onAutoExit,
      uploadHelper,
    });
    expect(onWarning).toHaveBeenCalledWith(1, "Warning 1 of 3: Remove phone.");
    expect(onAutoExit).not.toHaveBeenCalled();

    // Duplicate retry with same warning_count does not show duplicate banner
    await handleServerPhoneEventResponse({
      attemptId: "att-1",
      res: {
        event_id: "e1",
        warning_issued: true,
        warning_count: 1,
        attempt_status: "IN_PROGRESS",
        routed_to_review: true,
      },
      cameraSource: "LAPTOP",
      occurredAt: "2026-12-25T13:00:01Z",
      target: null,
      uploadedEventIds: new Set(["e1"]),
      lastDisplayedWarningCount: lastWarning,
      onWarning,
      onAutoExit,
      uploadHelper,
    });
    expect(onWarning).toHaveBeenCalledTimes(1);

    // Warning 2
    await handleServerPhoneEventResponse({
      attemptId: "att-1",
      res: {
        event_id: "e2",
        warning_issued: true,
        warning_count: 2,
        attempt_status: "IN_PROGRESS",
        routed_to_review: true,
        warning_message: "Warning 2 of 3: Repeated detection.",
      },
      cameraSource: "LAPTOP",
      occurredAt: "2026-12-25T13:00:20Z",
      target: null,
      uploadedEventIds: new Set(),
      lastDisplayedWarningCount: lastWarning,
      onWarning,
      onAutoExit,
      uploadHelper,
    });
    expect(onWarning).toHaveBeenCalledWith(2, "Warning 2 of 3: Repeated detection.");
    expect(onAutoExit).not.toHaveBeenCalled();
  });

  it("awaits final evidence upload before calling onAutoExit on Warning 3 server termination", async () => {
    const order: string[] = [];
    const uploadHelper = vi.fn(async () => {
      order.push("upload");
      return "uploaded" as const;
    });
    const onAutoExit = vi.fn(() => {
      order.push("exit");
    });

    await handleServerPhoneEventResponse({
      attemptId: "att-1",
      res: {
        event_id: "e3",
        warning_issued: true,
        warning_count: 3,
        attempt_status: "UNDER_REVIEW",
        routed_to_review: true,
        warning_message: "Result Pending Staff Review",
      },
      cameraSource: "LAPTOP",
      occurredAt: "2026-12-25T13:00:40Z",
      target: null,
      uploadedEventIds: new Set(),
      lastDisplayedWarningCount: { current: 2 },
      onWarning: vi.fn(),
      onAutoExit,
      uploadHelper,
    });

    expect(order).toEqual(["upload", "exit"]);
    expect(onAutoExit).toHaveBeenCalledWith("Result Pending Staff Review");
  });
});

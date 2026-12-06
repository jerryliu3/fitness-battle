import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  request: vi.fn(),
  device: vi.fn(),
  dispatch: vi.fn(),
  refresh: vi.fn(),
  dismiss: vi.fn(),
  user: { id: "alice" } as { id: string } | null,
}));
const state = freshState();
state.links = state.links.map((l) => ["apple_health", "strava"].includes(l.provider) ? { ...l, status: "connected", linked: true } : l);
vi.mock("react-native", () => ({
  View: "View",
  Animated: { View: "AnimatedView" },
  Easing: { out: () => () => 0, cubic: () => 0 },
}));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: mock.user, accessToken: `${mock.user?.id}-token`, offlineMode: false }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ state, dispatch: mock.dispatch, refresh: mock.refresh }) }));
vi.mock("../lib/api", () => ({ requestApi: mock.request }));
vi.mock("../lib/env", () => ({ mobileEnv: { apiUrl: "https://example.test" } }));
vi.mock("../lib/device-health", () => ({
  createAppleHealthDeps: (d: unknown) => d,
  createHealthConnectDeps: (d: unknown) => d,
  syncAppleHealth: mock.device,
  syncHealthConnect: mock.device,
}));
vi.mock("../lib/platform-providers", () => ({
  providersForDevice: () => [{ id: "apple_health", name: "Apple Health" }, { id: "strava", name: "Strava" }],
}));
vi.mock("../theme", () => ({
  useThemeColors: () => ({ tennis: "#d4ff00", line: "#e0e5dc" }),
}));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("../ui/focus", () => ({
  FocusButton: "Button",
  FocusSegments: "FocusSegments",
  FocusSheet: ({ open, children, onClosed, title }: any) => createElement("Sheet", { open, onClosed, title }, open ? children : null),
}));
vi.mock("../ui/form-picker", () => ({ NumberPicker: "NumberPicker" }));
vi.mock("../ui/section", () => ({ AppText: "Text", SectionHeader: "Heading" }));
vi.mock("./sync-review", () => ({ SyncReview: "SyncReview" }));
import { SyncReview } from "./sync-review";
import { FocusButton, FocusSegments, FocusSheet } from "../ui/focus";
import { NumberPicker } from "../ui/form-picker";
import { FitnessHistoryImport, HistoryImportPreview } from "./fitness-history-import";

let renderer: ReactTestRenderer;
const button = (label: string) => renderer.root.findAllByType(FocusButton).find((b) => b.props.label === label)!;

beforeEach(() => {
  vi.clearAllMocks();
  mock.user = { id: "alice" };
  state.calibrated = false;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.request.mockImplementation(async (_url, _token, path, options) => {
    if (path === "/api/fitness/history" && options?.body?.mode === "highlights") {
      return {
        lease: "hl-ticket",
        since: "2008-01-01T00:00:00.000Z",
        until: "2026-12-05T18:00:00.000Z",
        mode: "highlights",
        lookback: options.body.lookback ?? "all",
        highlightSince: "2008-01-01T00:00:00.000Z",
      };
    }
    if (path === "/api/fitness/history" && options?.body?.days) {
      return {
        lease: "ticket",
        since: "2026-10-18T18:00:00Z",
        until: "2026-11-17T18:00:00Z",
        mode: "initial",
        lookback: options.body.lookback ?? "all",
        baselineSince: "2026-10-18T18:00:00Z",
        highlightSince: "2008-01-01T00:00:00.000Z",
      };
    }
    return { completed: false, provider: null, days: null };
  });
  mock.device.mockResolvedValue({ ok: true, activities: [] });
  mock.refresh.mockResolvedValue(true);
});
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); vi.unstubAllGlobals(); });

it("offers 90 days + all-time lookback after connection and Later leaves import available in settings", async () => {
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  expect(mock.request).toHaveBeenCalledTimes(1);
  expect(renderer.root.findByType(NumberPicker).props.value).toBe("90");
  expect(renderer.root.findByType(FocusSegments).props.value).toBe("all");
  await act(async () => button("Later").props.onPress());
  expect(mock.device).not.toHaveBeenCalled();
  expect(mock.request.mock.calls.every((c) => !c[3]?.body)).toBe(true);
  await act(async () => renderer.update(createElement(FitnessHistoryImport, { offer: null, onDismiss: mock.dismiss })));
  expect(button("Import fitness history").props.disabled).toBe(false);
  await act(async () => button("Import fitness history").props.onPress());
  expect(renderer.root.findByType(NumberPicker).props.value).toBe("90");
});

it("stages the selected Apple Health range plus highlights until review confirmation", async () => {
  const baseline = { id: "apple_health-a", provider: "apple_health", externalId: "a", categorySlug: "running", startedAt: "2026-11-17T18:00:00Z", metricValue: 5000, movingSec: 1500 };
  const highlight = { id: "apple_health-old", provider: "apple_health", externalId: "old", categorySlug: "running", startedAt: "2022-05-01T12:00:00Z", metricValue: 5000, movingSec: 1200, historyHighlight: true };
  mock.device.mockResolvedValue({
    ok: true,
    activities: [highlight, baseline],
    extracted: {
      baseline: [baseline],
      highlights: [highlight],
      kept: [highlight, baseline],
      summary: { pbCount: 1, distanceCount: 1, durationCount: 1, totalHighlights: 1 },
    },
  });
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  await act(async () => renderer.root.findByType(NumberPicker).props.onChange("30"));
  await act(async () => renderer.root.findByType(FocusSegments).props.onChange("5y"));
  await act(async () => button("Import 30 days").props.onPress());
  expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/history", { body: { provider: "apple_health", days: 30, lookback: "5y" } });
  expect(mock.device).toHaveBeenCalledWith(expect.objectContaining({
    historyLease: "ticket",
    reviewHistory: true,
    historyMode: "initial",
    syncRange: expect.objectContaining({ since: "2026-10-18T18:00:00Z" }),
  }));
  await act(async () => renderer.root.findAllByType(FocusSheet)[0]!.props.onClosed());
  expect(renderer.root.findByType(SyncReview).props.receipt.activities).toHaveLength(1);
  await act(async () => renderer.root.findByType(SyncReview).props.onComplete(["apple_health-a"]));
  expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/sync", {
    method: "PATCH",
    body: { historyLease: "ticket", selected: ["apple_health-a", "apple_health-old"] },
  });
});

it("keeps failed imports retryable", async () => {
  mock.device.mockResolvedValue({ ok: false, message: "Upload failed" });
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  await act(async () => button("Import 90 days").props.onPress());
  expect(button("Import 90 days").props.disabled).toBe(false);
  expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/history", { method: "DELETE", body: { lease: "ticket" } });
  expect(mock.dispatch).not.toHaveBeenCalled();
});

it("exposes repeatable Sync record history in settings after initial import completes", async () => {
  mock.request.mockImplementation(async (_url, _token, path, options) => {
    if (path === "/api/fitness/history" && options?.body?.mode === "highlights") {
      return {
        lease: "hl-ticket",
        since: "2008-01-01T00:00:00.000Z",
        until: "2026-12-05T18:00:00.000Z",
        mode: "highlights",
        lookback: "all",
        highlightSince: "2008-01-01T00:00:00.000Z",
      };
    }
    if (path === "/api/fitness/history" && options?.method === "PATCH") {
      return { persisted: true, count: 1 };
    }
    return { completed: true, provider: "strava", days: 14 };
  });
  const hl = { id: "apple_health-pb", provider: "apple_health", externalId: "pb", categorySlug: "running", startedAt: "2021-05-01T12:00:00Z", metricValue: 5000, movingSec: 1180, historyHighlight: true };
  mock.device.mockResolvedValue({
    ok: true,
    activities: [hl],
    extracted: {
      baseline: [],
      highlights: [hl],
      kept: [hl],
      summary: { pbCount: 1, distanceCount: 1, durationCount: 1, totalHighlights: 1 },
    },
  });

  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  expect(mock.dismiss).toHaveBeenCalled();
  expect(button("Sync record history").props.disabled).toBe(false);

  await act(async () => button("Sync record history").props.onPress());
  await act(async () => button("Scan for records").props.onPress());
  await act(async () => renderer.root.findAllByType(FocusSheet)[0]!.props.onClosed());
  await act(async () => button("Save 1 record").props.onPress());

  expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/history", {
    method: "PATCH",
    body: { provider: "apple_health", lease: "hl-ticket", activities: [hl] },
  });
  expect(renderer.root.findByType(FocusSheet).props.title).toBe("Records synced");
});

it("does not apply a late import to a different account", async () => {
  let resolve!: (value: unknown) => void;
  mock.device.mockReturnValue(new Promise((r) => { resolve = r; }));
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  await act(async () => button("Import 90 days").props.onPress());
  mock.user = { id: "bob" };
  await act(async () => renderer.update(createElement(FitnessHistoryImport, { offer: null, onDismiss: mock.dismiss })));
  await act(async () => resolve({ ok: true, activities: [] }));
  expect(mock.dispatch).not.toHaveBeenCalled();
  expect(button("Import fitness history").props.disabled).toBe(false);
});

it("ignores an old import even after switching away and back to the same account", async () => {
  let resolve!: (value: unknown) => void;
  mock.device.mockReturnValue(new Promise((r) => { resolve = r; }));
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "apple_health", onDismiss: mock.dismiss })); });
  await act(async () => button("Import 90 days").props.onPress());
  mock.user = { id: "bob" };
  await act(async () => renderer.update(createElement(FitnessHistoryImport, { offer: null, onDismiss: mock.dismiss })));
  mock.user = { id: "alice" };
  await act(async () => renderer.update(createElement(FitnessHistoryImport, { offer: null, onDismiss: mock.dismiss })));
  await act(async () => resolve({ ok: true, activities: [] }));
  expect(mock.dispatch).not.toHaveBeenCalled();
  expect(button("Import fitness history").props.disabled).toBe(false);
});

it.each([false, true])("commits Strava history via chunked scan only on swipe (confirmed: %s)", async (confirmed) => {
  mock.request.mockImplementation(async (_url, _token, path, options) => {
    if (options?.body?.days) {
      return {
        lease: "ticket",
        since: "2026-10-18T18:00:00Z",
        until: "2026-11-17T18:00:00Z",
        mode: "initial",
        baselineSince: "2026-10-18T18:00:00Z",
        highlightSince: "2026-10-18T18:00:00Z",
      };
    }
    if (options?.method === "PATCH") {
      return {
        persisted: true,
        boost: {
          multiplier: 3,
          startsAt: new Date(Date.now() - 1000).toISOString(),
          boostEndsAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      };
    }
    if (path === "/api/fitness/history/scan" && options?.body?.action === "scan") {
      return {
        activities: [
          { id: "strava-a", provider: "strava", externalId: "a", categorySlug: "running", startedAt: "2026-11-17T18:00:00Z", metricValue: 5000, movingSec: 1500 },
          { id: "strava-b", provider: "strava", externalId: "b", categorySlug: "running", startedAt: "2026-11-17T19:00:00Z", metricValue: 6000, movingSec: 1800 },
        ],
      };
    }
    if (path === "/api/fitness/history/scan" && options?.body?.action === "stage") {
      return { staged: true };
    }
    return { completed: false };
  });
  await act(async () => { renderer = create(createElement(FitnessHistoryImport, { offer: "strava", onDismiss: mock.dismiss })); });
  await act(async () => button("Import 90 days").props.onPress());
  await act(async () => renderer.root.findAllByType(FocusSheet)[0]!.props.onClosed());
  const review = renderer.root.findByType(SyncReview);
  expect(review.props.receipt.activities.map((a: { id: string }) => a.id)).toEqual(["strava-a", "strava-b"]);
  expect(mock.refresh).not.toHaveBeenCalled();
  expect(mock.request.mock.calls.some((c) => c[3]?.method === "PATCH")).toBe(false);

  await act(async () => review.props.onComplete(confirmed ? ["strava-b"] : [], !confirmed));
  if (confirmed) {
    expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/sync", { method: "PATCH", body: { historyLease: "ticket", selected: ["strava-b"] } });
    expect(mock.refresh).toHaveBeenCalledWith({ skipSyncReview: true });
    expect(renderer.root.findByType(FocusSheet).props.title).toBe("You earned an Effort Boost");
    expect(mock.dismiss).not.toHaveBeenCalled();
    await act(async () => button("Continue").props.onPress());
    expect(mock.dismiss).toHaveBeenCalled();
  } else {
    expect(mock.request).toHaveBeenCalledWith("https://example.test", "alice-token", "/api/fitness/history", { method: "DELETE", body: { lease: "ticket" } });
    expect(mock.request.mock.calls.some((c) => c[3]?.method === "PATCH")).toBe(false);
    expect(button("Import fitness history").props.disabled).toBe(false);
  }
  expect(mock.dispatch).not.toHaveBeenCalled();
});

it("previews calibration and the reward without importing or saving workouts", async () => {
  vi.useFakeTimers();
  try {
    await act(async () => { renderer = create(createElement(HistoryImportPreview)); });
    await act(async () => button("Preview history import").props.onPress());
    expect(renderer.root.findByType(FocusSheet).props.title).toBe("Calibrating your Effort Boost…");
    await act(async () => { await vi.advanceTimersByTimeAsync(650); });
    expect(renderer.root.findByType(FocusSheet).props.title).toBe("You earned an Effort Boost");
    expect(JSON.stringify(renderer.toJSON())).toContain("3×");
    await act(async () => button("Continue").props.onPress());
    expect(button("Preview history import")).toBeDefined();
    expect(mock.request).not.toHaveBeenCalled();
    expect(mock.dispatch).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

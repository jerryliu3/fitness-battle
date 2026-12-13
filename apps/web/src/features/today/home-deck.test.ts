import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshState } from "@fitness-battle/shared";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode }) =>
    createElement("a", props, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/lib/haptics", () => ({
  playCue: vi.fn(),
}));

import { HomeDeck } from "./home-deck";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let renderer: ReactTestRenderer;

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  mocks.push.mockReset();
});

describe("Web HomeDeck", () => {
  it("renders stacked cards, cycles through route and insights, and supports dismiss/restore when caught up", async () => {
    const now = new Date("2026-10-22T14:00:00.000Z");
    const state = freshState(now);
    state.demoNow = now.toISOString();
    state.units = "metric";
    state.activities = [
      {
        id: "mon-run",
        sport: "running",
        startedAt: "2026-10-19T12:00:00.000Z",
        distanceM: 6000,
        movingSec: 1800,
        avgHr: 140,
        verified: true,
        source: "strava",
        provenance: "recorded",
        disposition: "counted",
      },
    ];
    const onOpenTodaySession = vi.fn();
    const onOpenActivities = vi.fn();

    await act(async () => {
      renderer = create(
        createElement(HomeDeck, {
          accountKey: "web-test-user",
          state,
          onOpenTodaySession,
          onOpenActivities,
        }),
      );
    });

    const text = () => JSON.stringify(renderer.toJSON());
    expect(text()).toContain("RECOVERY-FRIENDLY");
    expect(text()).not.toContain("Match a normal recent session.");
    expect(text()).not.toContain("4 cards");

    expect(text()).toContain("Updates");
    expect(text()).toContain("Show card 1 of 4");
    for (let i = 0; i < 2; i++) {
      const dismiss = renderer.root.find(n => n.type === "button" && typeof n.props["aria-label"] === "string" && n.props["aria-label"].startsWith("Dismiss "));
      await act(async () => { dismiss.props.onClick(); await new Promise(r => setTimeout(r, 320)); });
    }
    expect(text()).toContain("Good things are in motion.");

    // Dismiss 1 card: Reset should NOT be visible yet
    const dismissBtn1 = renderer.root.find(
      (n) =>
        n.type === "button" &&
        typeof n.props["aria-label"] === "string" &&
        n.props["aria-label"].startsWith("Dismiss "),
    );
    await act(async () => {
      dismissBtn1.props.onClick();
      await new Promise((r) => setTimeout(r, 320));
    });
    expect(text()).not.toContain("Reset");

    // Dismiss remaining card until all caught up
    for (let i = 0; i < 1; i++) {
      const dismissBtn = renderer.root.find(
        (n) =>
          n.type === "button" &&
          typeof n.props["aria-label"] === "string" &&
          n.props["aria-label"].startsWith("Dismiss "),
      );
      await act(async () => {
        dismissBtn.props.onClick();
        await new Promise((r) => setTimeout(r, 320));
      });
    }

    // Now all caught up: compact message and Reset button appear
    expect(text()).toContain("You’re all caught up.");
    expect(text()).toContain("Reset");

    // Restore cards via Reset button
    const resetBtn = renderer.root.find(
      (n) =>
        n.type === "button" &&
        n.props["aria-label"] === "Reset dismissed cards",
    );
    await act(async () => {
      resetBtn.props.onClick();
    });
    expect(text()).not.toContain("You’re all caught up.");
    expect(text()).toContain("RECOVERY-FRIENDLY");
  });
});

it("cancels an outgoing dismissal when the account changes", async () => {
  vi.useFakeTimers();
  const state = freshState(new Date("2026-10-22T14:00:00Z"));
  state.demoNow = "2026-10-22T14:00:00Z";
  const props = { state, onOpenTodaySession() {}, onOpenActivities() {} };
  await act(async () => { renderer = create(createElement(HomeDeck, { ...props, accountKey: "dismissal-account-before" })); });
  try {
    const title = () => renderer.root.findByType("article").findByType("h3").children.join("");
    const original = title();
    const dismiss = renderer.root.find(node => node.type === "button" && node.props["aria-label"]?.startsWith("Dismiss "));
    await act(async () => dismiss.props.onClick());
    await act(async () => renderer.update(createElement(HomeDeck, { ...props, accountKey: "dismissal-account-after" })));
    await act(async () => { vi.advanceTimersByTime(320); });
    expect(title()).toBe(original);
  } finally { vi.useRealTimers(); }
});

it("rotates active card and indicator dot on swipe without dismissing cards", async () => {
  vi.useFakeTimers();
  const state = freshState(new Date("2026-10-22T14:00:00Z"));
  state.demoNow = "2026-10-22T14:00:00Z";
  await act(async () => {
    renderer = create(
      createElement(HomeDeck, {
        accountKey: "swipe-rotate-web",
        state,
        onOpenTodaySession() {},
        onOpenActivities() {},
      }),
    );
  });
  try {
    const dots = () =>
      renderer.root.findAll(
        (n) =>
          n.type === "button" &&
          typeof n.props["aria-label"] === "string" &&
          n.props["aria-label"].startsWith("Show card "),
      );
    const initialCount = dots().length;
    expect(initialCount).toBe(4);
    expect(dots()[0]!.props["aria-pressed"]).toBe(true);

    const stage = renderer.root.find((n) => n.type === "div" && n.props.className?.includes("home-deck-stage"));
    await act(async () => {
      stage.props.onPointerDown({ button: 0, clientX: 200, clientY: 100, pointerId: 1, target: null });
    });
    await act(async () => {
      stage.props.onPointerUp({ clientX: 110, clientY: 100, pointerId: 1 });
      vi.advanceTimersByTime(300);
    });

    expect(dots()).toHaveLength(initialCount);
    expect(dots()[0]!.props["aria-pressed"]).toBe(false);
    expect(dots()[1]!.props["aria-pressed"]).toBe(true);

    await act(async () => {
      dots()[2]!.props.onClick();
    });
    expect(dots()[2]!.props["aria-pressed"]).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

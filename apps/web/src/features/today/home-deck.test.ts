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

import { clearSessionHomeDeckDismissals, HomeDeck } from "./home-deck";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let renderer: ReactTestRenderer;

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  clearSessionHomeDeckDismissals();
  mocks.push.mockReset();
});

describe("Web HomeDeck", () => {
  it("treats swipe and dismiss identically, keeps fixed indicator slots, and auto-hides Reset after 3s", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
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
    try {
      expect(text()).toContain("RECOVERY-FRIENDLY");
      expect(text()).not.toContain("Match a normal recent session.");
      expect(text()).toContain("Recommendations");
      expect(text()).toContain("Recommendation 1 of 4");

      const indicator = () =>
        renderer.root.find(
          (n) =>
            n.type === "div" &&
            typeof n.props["aria-label"] === "string" &&
            n.props["aria-label"].startsWith("Recommendation "),
        );
      const dots = () =>
        renderer.root.findAll((n) => n.type === "span" && n.props.className === "home-deck-dot");

      expect(dots()).toHaveLength(4);
      expect(indicator().props["aria-label"]).toBe("Recommendation 1 of 4");

      // Swipe card via pointer -> dismisses card 0 and advances position to 2 of 4.
      const stage = renderer.root.find((n) => n.type === "div" && n.props.className?.includes("home-deck-stage"));
      await act(async () => {
        stage.props.onPointerDown({ button: 0, clientX: 200, clientY: 100, pointerId: 1, target: null });
      });
      await act(async () => {
        stage.props.onPointerUp({ clientX: 110, clientY: 100, pointerId: 1 });
        vi.advanceTimersByTime(220);
      });
      expect(dots()).toHaveLength(4);
      expect(indicator().props["aria-label"]).toBe("Recommendation 2 of 4");

      // Keyboard arrow dismisses card 1 -> position 3 of 4.
      await act(async () => {
        stage.props.onKeyDown({ key: "ArrowRight", preventDefault: vi.fn() });
        vi.advanceTimersByTime(220);
      });
      expect(text()).toContain("Good things are in motion.");
      expect(indicator().props["aria-label"]).toBe("Recommendation 3 of 4");

      const dismissBtn = () =>
        renderer.root.find(
          (n) =>
            n.type === "button" &&
            typeof n.props["aria-label"] === "string" &&
            n.props["aria-label"].startsWith("Dismiss "),
        );

      // Dismiss card 3 -> card 4 still shows all 4 dots; dismiss last card -> Reset row.
      await act(async () => {
        dismissBtn().props.onClick();
        vi.advanceTimersByTime(220);
      });
      expect(dots()).toHaveLength(4);
      expect(indicator().props["aria-label"]).toBe("Recommendation 4 of 4");

      await act(async () => {
        dismissBtn().props.onClick();
        vi.advanceTimersByTime(220);
      });
      expect(text()).toContain("You’re all caught up.");
      const resetBtn = renderer.root.find(
        (n) => n.type === "button" && n.props["aria-label"] === "Reset recommendations",
      );
      await act(async () => {
        resetBtn.props.onClick();
      });
      expect(dots()).toHaveLength(4);
      expect(indicator().props["aria-label"]).toBe("Recommendation 1 of 4");
      expect(text()).not.toContain("You’re all caught up.");

      // Leave Reset untouched for 3s -> entire section collapses until next session.
      for (let i = 0; i < 4; i++) {
        await act(async () => {
          dismissBtn().props.onClick();
          vi.advanceTimersByTime(220);
        });
      }
      expect(text()).toContain("You’re all caught up.");
      await act(async () => {
        vi.advanceTimersByTime(3100);
      });
      expect(renderer.root.findAll((n) => n.type === "section")).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("cancels an outgoing dismissal when the account changes", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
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
    await act(async () => { vi.advanceTimersByTime(220); });
    expect(title()).toBe(original);
  } finally { vi.useRealTimers(); }
});

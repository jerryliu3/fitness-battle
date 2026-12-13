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

import { DismissedHomeRecommendations, HomeDeck } from "./home-deck";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let renderer: ReactTestRenderer;

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  mocks.push.mockReset();
});

describe("Web HomeDeck", () => {
  it("supports finite navigation, persistent dismissal, Undo snackbar, immediate collapse, and Preferences restore", async () => {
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

      const dots = () =>
        renderer.root.findAll(
          (n) =>
            n.type === "button" &&
            typeof n.props["aria-label"] === "string" &&
            n.props["aria-label"].startsWith("Recommendation "),
        );

      // Navigate via keyboard without wrapping past ends
      const stage = renderer.root.find((n) => n.type === "div" && n.props.className?.includes("home-deck-stage"));
      await act(async () => {
        stage.props.onKeyDown({ key: "ArrowLeft", preventDefault: vi.fn() });
      });
      expect(dots()[0]!.props["aria-current"]).toBe("true");
      await act(async () => {
        stage.props.onKeyDown({ key: "ArrowRight", preventDefault: vi.fn() });
        vi.advanceTimersByTime(300);
      });
      expect(dots()[1]!.props["aria-current"]).toBe("true");

      // Navigate to Route card and dismiss all remaining cards
      await act(async () => {
        dots()[2]!.props.onClick();
      });
      expect(text()).toContain("Good things are in motion.");

      const dismissBtn = () =>
        renderer.root.find(
          (n) =>
            n.type === "button" &&
            typeof n.props["aria-label"] === "string" &&
            n.props["aria-label"].startsWith("Dismiss "),
        );

      for (let i = 0; i < 4; i++) {
        await act(async () => {
          dismissBtn().props.onClick();
          vi.advanceTimersByTime(300);
        });
      }

      // Section collapses immediately without caught-up/Reset placeholder; single snackbar shows
      expect(renderer.root.findAll((n) => n.type === "section")).toHaveLength(0);
      expect(text()).not.toContain("You’re all caught up.");
      expect(text()).not.toContain("Reset");
      expect(text()).toContain("Recommendation dismissed");

      // Undo restores the last card into canonical section
      const undoBtn = renderer.root.find(
        (n) => n.type === "button" && n.props["aria-label"] === "Undo dismiss recommendation",
      );
      await act(async () => {
        undoBtn.props.onClick();
      });
      expect(renderer.root.findAll((n) => n.type === "section")).toHaveLength(1);
      expect(text()).not.toContain("Recommendation dismissed");

      // Dismiss again and let 6s timer expire
      await act(async () => {
        dismissBtn().props.onClick();
        vi.advanceTimersByTime(300);
      });
      expect(text()).toContain("Recommendation dismissed");
      await act(async () => {
        vi.advanceTimersByTime(6100);
      });
      expect(text()).not.toContain("Recommendation dismissed");

      // Restore remaining card via secondary Preferences list
      let prefsRenderer!: ReactTestRenderer;
      await act(async () => {
        prefsRenderer = create(createElement(DismissedHomeRecommendations, { accountKey: "web-test-user", state }));
      });
      expect(JSON.stringify(prefsRenderer.toJSON())).toContain("Dismissed recommendations");
      const restoreButtons = prefsRenderer.root.findAll(
        (n) => n.type === "button" && n.props["aria-label"]?.startsWith("Restore "),
      );
      expect(restoreButtons).toHaveLength(4);
      await act(async () => {
        restoreButtons[0]!.props.onClick();
      });
      expect(renderer.root.findAll((n) => n.type === "section")).toHaveLength(1);
      await act(async () => prefsRenderer.unmount());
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
    await act(async () => { vi.advanceTimersByTime(320); });
    expect(title()).toBe(original);
  } finally { vi.useRealTimers(); }
});

it("navigates active card and elongated indicator cleanly without wrapping past ends", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const state = freshState(new Date("2026-10-22T14:00:00Z"));
  state.demoNow = "2026-10-22T14:00:00Z";
  await act(async () => {
    renderer = create(
      createElement(HomeDeck, {
        accountKey: "swipe-finite-web",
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
          n.props["aria-label"].startsWith("Recommendation "),
      );
    const initialCount = dots().length;
    expect(initialCount).toBe(4);
    expect(dots()[0]!.props["aria-current"]).toBe("true");

    const stage = renderer.root.find((n) => n.type === "div" && n.props.className?.includes("home-deck-stage"));
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        stage.props.onPointerDown({ button: 0, clientX: 200, clientY: 100, pointerId: 1, target: null });
      });
      await act(async () => {
        stage.props.onPointerUp({ clientX: 110, clientY: 100, pointerId: 1 });
        vi.advanceTimersByTime(300);
      });
    }

    expect(dots()).toHaveLength(initialCount);
    expect(dots()[3]!.props["aria-current"]).toBe("true");

    await act(async () => {
      dots()[2]!.props.onClick();
    });
    expect(dots()[2]!.props["aria-current"]).toBe("true");
  } finally {
    vi.useRealTimers();
  }
});

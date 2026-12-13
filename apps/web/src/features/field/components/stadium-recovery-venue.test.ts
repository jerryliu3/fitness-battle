import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/theme/appearance-provider", () => ({ useAppearanceMode: () => "light" }));
import { StadiumRecoveryVenue } from "./stadium-recovery-venue";

describe("StadiumRecoveryVenue (Web)", () => {
  it("selects an athlete cleanly without capturing pointer prematurely on tap, and renders dash for missing sleep values", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const onSelect = vi.fn();
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => {
        renderer = create(
          createElement(StadiumRecoveryVenue, {
            kind: "recovery",
            athletes: [
              { id: "you", name: "Alice Chen", initials: "AC", you: true, value: null },
              { id: "peer", name: "Noah Brooks", initials: "NB", value: 78.4 },
            ],
            unit: "hrs",
            roundSeed: "week-test",
            selectedId: "peer",
            onSelectAthlete: onSelect,
          }),
        );
      });

      const scene = renderer.root.findByProps({ className: "focus-venue-scene" });
      const setPointerCapture = vi.fn();
      const releasePointerCapture = vi.fn();
      act(() => {
        scene.props.onPointerDown({
          button: 0,
          isPrimary: true,
          pointerId: 1,
          clientX: 100,
          clientY: 100,
          currentTarget: { setPointerCapture, releasePointerCapture },
        });
      });
      expect(setPointerCapture).not.toHaveBeenCalled();

      const youBtn = renderer.root.findByProps({ "aria-label": "Select You, —" });
      expect(youBtn).toBeDefined();
      act(() => {
        youBtn.props.onClick({ stopPropagation: vi.fn() });
      });
      expect(onSelect).toHaveBeenCalledWith("you");

      act(() => {
        scene.props.onPointerMove({
          pointerId: 1,
          clientX: 112,
          clientY: 100,
          currentTarget: { setPointerCapture, releasePointerCapture },
        });
      });
      expect(setPointerCapture).toHaveBeenCalledWith(1);

      act(() => {
        scene.props.onLostPointerCapture();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      act(() => {
        youBtn.props.onClick({ stopPropagation: vi.fn() });
      });
      expect(onSelect).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => renderer.unmount());
      vi.unstubAllGlobals();
    }
  });
});

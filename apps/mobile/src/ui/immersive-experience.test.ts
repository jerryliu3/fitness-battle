import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ImmersiveExperienceProvider,
  useImmersiveExperienceBlocking,
  useImmersiveExperienceHold,
} from "./immersive-experience";

let renderer: ReactTestRenderer;
let blocking = false;

function Probe({ holdA, holdB = false }: { holdA: boolean; holdB?: boolean }) {
  useImmersiveExperienceHold(holdA);
  useImmersiveExperienceHold(holdB);
  blocking = useImmersiveExperienceBlocking();
  return null;
}

function renderTree(holdA: boolean, holdB = false) {
  return createElement(
    ImmersiveExperienceProvider,
    null,
    createElement(Probe, { holdA, holdB }),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  blocking = false;
});

afterEach(async () => {
  if (renderer) {
    await act(async () => {
      renderer.unmount();
    });
  }
  vi.unstubAllGlobals();
});

describe("ImmersiveExperienceProvider", () => {
  it("tracks active holds without triggering a layout update loop", async () => {
    await act(async () => {
      renderer = create(renderTree(false));
    });
    expect(blocking).toBe(false);

    await act(async () => {
      renderer.update(renderTree(true));
    });
    expect(blocking).toBe(true);

    await act(async () => {
      renderer.update(renderTree(true, true));
    });
    expect(blocking).toBe(true);

    await act(async () => {
      renderer.update(renderTree(false, true));
    });
    expect(blocking).toBe(true);

    await act(async () => {
      renderer.update(renderTree(false, false));
    });
    expect(blocking).toBe(false);
  });
});

import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { BootLoadingContext } from "../ui/boot-readiness";
import { useCrewActivities } from "./use-crew-activities";

vi.mock("../lib/use-cached-api", () => ({
  useCachedApi: () => ({ data: undefined, error: "", settled: false }),
}));

it("allows launch to open while the Home Crew feed is pending", async () => {
  const report = vi.fn();
  const renderFeed = vi.fn();
  function Feed() {
    renderFeed(useCrewActivities());
    return null;
  }

  let renderer: ReactTestRenderer | undefined;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () => {
      renderer = create(createElement(BootLoadingContext.Provider, { value: report }, createElement(Feed)));
    });
    expect(renderFeed).toHaveBeenCalledWith({ activities: [], error: "" });
    expect(report).not.toHaveBeenCalled();
  } finally {
    await act(async () => renderer?.unmount());
    vi.unstubAllGlobals();
  }
});

import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { useCrewActivities } from "./use-crew-activities";

vi.mock("../lib/use-cached-api", () => ({
  useCachedApi: () => ({ data: undefined, error: "", settled: false }),
}));

it("renders the Home Crew feed without blocking app launch", async () => {
  const renderFeed = vi.fn();
  function Feed() {
    renderFeed(useCrewActivities());
    return null;
  }

  let renderer: ReactTestRenderer | undefined;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () => {
      renderer = create(createElement(Feed));
    });
    expect(renderFeed).toHaveBeenCalledWith({ activities: [], error: "" });
  } finally {
    await act(async () => renderer?.unmount());
    vi.unstubAllGlobals();
  }
});

import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCrewPassport } from "./use-crew-passport";

vi.mock("@/components/auth-context", () => ({
  useAuth: () => ({ user: { id: "user-1" }, offlineMode: false }),
}));

let latest: ReturnType<typeof useCrewPassport> | null = null;
function Harness({ crewId }: { crewId: string }) {
  latest = useCrewPassport(crewId, {
    members: [],
    entries: [],
    sport: "all",
    format: "duration",
    targetSessions: 4,
    targetDistanceM: 40_000,
    previousDistanceM: null,
    now: "2026-12-09T00:00:00.000Z",
  });
  return null;
}

describe("useCrewPassport", () => {
  let renderer: ReactTestRenderer | undefined;
  afterEach(async () => {
    if (renderer) await act(async () => renderer!.unmount());
    renderer = undefined;
    latest = null;
    vi.unstubAllGlobals();
  });

  it("skips /api/crews/passport requests for non-UUID preview crew IDs", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      renderer = create(createElement(Harness, { crewId: "solo-preview" }));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(latest?.available).toBe(false);
  });
});

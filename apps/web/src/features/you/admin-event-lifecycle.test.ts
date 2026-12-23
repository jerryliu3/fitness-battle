import { describe, expect, it } from "vitest";
import { adminEventPhase } from "./admin-event-lifecycle";

const edition = {
  published: true, settledAt: null,
  registrationOpensAt: "2026-12-01T05:00:00Z",
  registrationClosesAt: "2026-12-07T10:00:00Z",
  startsAt: "2026-12-07T11:00:00Z",
  endsAt: "2026-12-14T05:00:00Z",
};
describe("admin event lifecycle", () => {
  it.each([
    ["2026-12-01T04:59:59Z", "Upcoming"],
    ["2026-12-01T05:00:00Z", "Registration"],
    ["2026-12-07T10:00:00Z", "Registration locked"],
    ["2026-12-07T11:00:00Z", "Active"],
    ["2026-12-14T05:00:00Z", "Ended · awaiting settlement"],
  ])("classifies %s as %s", (time, phase) => {
    expect(adminEventPhase(edition, new Date(time))).toBe(phase);
  });
  it("keeps unpublished editions as drafts", () => {
    expect(adminEventPhase({ ...edition, published: false }, new Date(edition.endsAt))).toBe("Draft");
  });
  it("requires recorded settlement rather than elapsed time", () => {
    expect(adminEventPhase({ ...edition, settledAt: edition.endsAt }, new Date(edition.endsAt))).toBe("Settled");
  });
});

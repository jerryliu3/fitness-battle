import { expect, it } from "vitest";
import {
  crewMemberRelayColor,
  crewRelay,
  crewVenueMemberRoute,
  crewVenueRouteProgress,
  crewVenueRouteSegments,
  crewWeekRelay,
  filterCrewMembersWithPeriodActivity,
  crewMemberWeekValue,
  crewRelayIsEmpty,
  crewRelayRosterFootnote,
} from "./crew-relay";
it("keeps member identity and ribbon colors stable when API row order changes",()=>{
 const a={id:"a",name:"A",value:10,sessions:1},b={id:"b",name:"B",value:20,sessions:2};
 expect(crewRelay([b,a],100)).toEqual(crewRelay([a,b],100));
});
it("maps roster relay colors by sorted member id, including inactive members", () => {
  const ids = ["zeta", "alpha", "mu"];
  const model = crewRelay(
    [
      { id: "alpha", name: "A", value: 1, sessions: 1 },
      { id: "mu", name: "M", value: 2, sessions: 1 },
    ],
    10,
  );
  expect(crewMemberRelayColor("alpha", ids, model)).toBe(model.segments[0]!.color);
  expect(crewMemberRelayColor("zeta", ids)).toBe(
    crewMemberRelayColor("zeta", ids.slice().reverse()),
  );
});
it("maps 3D venue paint to weekly route progress instead of relay stripes", () => {
  const relay = crewRelay(
    [
      { id: "a", name: "A", value: 1, sessions: 1 },
      { id: "b", name: "B", value: 126, sessions: 4 },
      { id: "c", name: "C", value: 9, sessions: 2 },
    ],
    100,
  );
  expect(crewVenueRouteProgress(relay)).toBe(1);
  expect(crewVenueMemberRoute(relay, 126, relay.segments[1]!.fraction)).toBe(1);
  const route = crewVenueRouteSegments(relay);
  expect(route[0]!.start).toBe(0);
  expect(route[0]!.fraction).toBeCloseTo(0.01);
  expect(route[1]!.fraction).toBeCloseTo(0.99);
  expect(route.map((segment) => segment.fraction).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  expect(relay.segments[2]!.start).toBeGreaterThan(0.1);
  expect(route.find((segment) => segment.id === "c")).toBeUndefined();
});

it("represents over-goal distance and zero contributors without overflow", () => {
  const relay = crewRelay(
    [
      { id: "a", name: "A", value: 80, sessions: 2 },
      { id: "b", name: "B", value: 40, sessions: 1 },
      { id: "c", name: "C", value: 0, sessions: 0 },
    ],
    100,
  );
  expect(relay.total).toBe(120);
  expect(relay.remaining).toBe(0);
  expect(relay.finish).toBeCloseTo(100 / 144);
  expect(relay.segments.map((s) => s.share)).toEqual([2 / 3, 1 / 3, 0]);
  expect(relay.segments.reduce((t, s) => t + s.fraction, 0)).toBeCloseTo(1 / 1.2);
});
it("keeps empty weeks finite and everyone inspectable", () => {
  const relay = crewRelay([{ id: "a", name: "A", value: 0, sessions: 0 }], 100);
  expect(relay.segments[0]!.share).toBe(0);
  expect(relay.segments).toHaveLength(1);
  expect(relay.finish).toBeCloseTo(1 / 1.2);
});

it("labels a configured volume goal separately from missing prior-week history",()=>{
 const result=crewWeekRelay({members:[{user_id:"a",display_name:"A"}],entries:[{user_id:"a",distance_m:120000,moving_sec:3600}],format:"volume",sport:"running",targetSessions:4,targetDistanceM:100000,previousDistanceM:null});
 expect(result.kind).toBe("distance");expect(result.target).toBe(100000);expect(result.model.finish).toBeLessThan(result.model.segments[0]!.fraction);
});
it("shares period totals and active-member filtering across crew surfaces",()=>{
 const entries=[{user_id:"a",distance_m:5000,moving_sec:1200},{user_id:"b",distance_m:0,moving_sec:0}];
 expect(crewMemberWeekValue(entries,"a","distance_m")).toBe(5000);
 expect(crewMemberWeekValue(entries,"a","moving_sec")).toBe(1200);
 expect(filterCrewMembersWithPeriodActivity([{user_id:"a"},{user_id:"b"}],entries,"distance_m").map(m=>m.user_id)).toEqual(["a"]);
});
it("omits members with zero distance or sessions from the relay model",()=>{
 const result=crewWeekRelay({members:[{user_id:"a",display_name:"A"},{user_id:"b",display_name:"B"}],entries:[{user_id:"a",distance_m:5000,moving_sec:1200}],format:"volume",sport:"running",targetSessions:4,targetDistanceM:10000,previousDistanceM:null});
 expect(result.model.segments.map(s=>s.id)).toEqual(["a"]);
 expect(result.inactiveCount).toBe(1);
 expect(crewRelayIsEmpty(result.model)).toBe(false);
});
it("marks an all-zero crew week as empty and explains session roster targets",()=>{
 const empty=crewWeekRelay({members:[{user_id:"a",display_name:"A"}],entries:[],format:"personal_target",sport:"strength",targetSessions:3});
 expect(crewRelayIsEmpty(empty.model)).toBe(true);
 expect(crewRelayRosterFootnote(true,1,2)).toMatch(/logged yet/);
 expect(crewRelayRosterFootnote(false,1,2)).toBeNull();
});
it("uses shared hours and moving_sec when format is duration", () => {
  const result = crewWeekRelay({
    members: [{ user_id: "a", display_name: "A" }],
    entries: [{ user_id: "a", distance_m: 0, moving_sec: 18000 }],
    format: "duration",
    sport: "all",
    targetSessions: 3,
    targetHours: 10,
  });
  expect(result.metric).toBe("moving_sec");
  expect(result.kind).toBe("time");
  expect(result.target).toBe(36000);
  expect(result.model.total).toBe(18000);
});
it("keeps final roster colors as teammates begin contributing during playback", () => {
  const members = ["alex", "sam", "you"].map(user_id => ({ user_id, display_name: user_id }));
  const input = { members, sport: "running", format: "relay", targetSessions: 12 };
  const entries = members.map(m => ({ user_id: m.user_id, distance_m: 100, moving_sec: 60 }));
  const final = crewWeekRelay({ ...input, entries }).model;
  for (const count of [0, 1, 2, 3]) {
    const model = crewWeekRelay({ ...input, entries: entries.slice().reverse().slice(0, count) }).model;
    for (const segment of model.segments) {
      expect(segment.color).toBe(final.segments.find(s => s.id === segment.id)!.color);
      expect(segment.color).toBe(crewMemberRelayColor(segment.id, members.map(m => m.user_id)));
    }
  }
});

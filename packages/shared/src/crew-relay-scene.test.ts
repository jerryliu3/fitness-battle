import { expect, it } from "vitest";
import { crewRelay } from "./compete/crew-relay";
import { crewRelayScene } from "./crew-relay-scene";
it("keeps the dimensional finish at the real baseline after the crew exceeds it",()=>{
 const model=crewRelay([{id:"a",name:"A",value:80,sessions:3},{id:"b",name:"B",value:40,sessions:2},{id:"c",name:"C",value:0,sessions:0}],100);
 const scene=crewRelayScene(model,320,"crew");
 expect(scene.segments.map(s=>s.id)).toEqual(["a","b"]);expect(scene.finish.every(n=>n.tag==="path")).toBe(true);
 expect(JSON.stringify(scene)).not.toMatch(/NaN|Infinity|undefined/);
 expect(model.segments[2]!.value).toBe(0);
});
it("does not manufacture a finish line without previous-week distance",()=>{
 const model=crewRelay([{id:"a",name:"A",value:0,sessions:0}],null),scene=crewRelayScene(model,248,"empty");
 expect(scene.finish).toHaveLength(0);expect(scene.segments).toHaveLength(0);expect(scene.ground.length).toBeGreaterThan(0);
});

it("leaves visible unfilled runway before and beyond the true finish",()=>{
 for(const total of [0,40,100,140]){
  const model=crewRelay([{id:"a",name:"A",value:total,sessions:1}],100);
  expect(model.finish).toBeLessThan(1);
  expect(model.segments[0]!.start+model.segments[0]!.fraction).toBeLessThan(1);
  expect(total<100?model.segments[0]!.fraction<model.finish!:model.segments[0]!.fraction>=model.finish!).toBe(true);
  expect(crewRelayScene(model,320,"runway").finish.length).toBeGreaterThanOrEqual(6);
 }
});

it("keeps every finish check on the block (top plane and wrapping front face) without flags", () => {
  const model = crewRelay([{ id: "a", name: "A", value: 80, sessions: 3 }], 100);
  for (const width of [248, 640]) {
    const scene = crewRelayScene(model, width, "plane");
    const length = width - 52;
    const checks = scene.finish.filter(node => node.tag === "path" && String(node.attrs.d).includes(" L"));
    expect(checks).toHaveLength(24);
    const topChecks = checks.slice(0, 16);
    for (const check of topChecks) {
      const coords = String(check.attrs.d).match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      for (let i = 0; i < coords.length; i += 2) {
        const x = coords[i]!, y = coords[i + 1]!;
        // Invert the top-plane projection, independently of checker subdivision.
        const depth = (174 - y - 30 * (x - 16) / length) / (46 - 720 / length);
        const fraction = (x - 16 - 24 * depth) / length;
        expect(depth).toBeGreaterThanOrEqual(-1e-6);
        expect(depth).toBeLessThanOrEqual(1 + 1e-6);
        expect(Math.abs(fraction - model.finish!) * length).toBeLessThanOrEqual(5.0001);
      }
    }
    const faceChecks = checks.slice(16);
    expect(faceChecks).toHaveLength(8);
    for (let i = 0; i < faceChecks.length; i++) {
      const check = faceChecks[i]!;
      const row = Math.floor(i / 2);
      const col = i % 2;
      expect(check.attrs.fill).not.toBe(topChecks[(7 - row) * 2 + col]!.attrs.fill);
      const coords = String(check.attrs.d).match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      for (let j = 0; j < coords.length; j += 2) {
        const x = coords[j]!, y = coords[j + 1]!;
        const fraction = (x - 16) / length;
        expect(Math.abs(fraction - model.finish!) * length).toBeLessThanOrEqual(5.0001);
        expect(y).toBeGreaterThanOrEqual(174 - 30 * fraction - 1e-6);
        expect(y).toBeLessThanOrEqual(202 - 30 * fraction + 1e-6);
      }
    }
    expect(scene.finish.filter(node => node.tag === "line")).toHaveLength(0);
  }
});

it("renders athlete relay segments as one continuous shape without white divider seams", () => {
  const model = crewRelay(
    [{ id: "a", name: "A", value: 40, sessions: 1 }, { id: "b", name: "B", value: 60, sessions: 2 }],
    100,
  );
  const scene = crewRelayScene(model, 320, "cont");
  expect(scene.segments).toHaveLength(2);
  for (const segment of scene.segments) {
    expect(segment.nodes.some(node => node.attrs.stroke === "white")).toBe(false);
    expect(segment.nodes.filter(node => node.tag === "path")).toHaveLength(2);
  }
  const firstFaceX = String(scene.segments[0]!.nodes[1]!.attrs.d).match(/M([\d.]+) [\d.]+ L([\d.]+)/)!;
  const secondFaceX = String(scene.segments[1]!.nodes[1]!.attrs.d).match(/M([\d.]+) /)!;
  expect(Number(secondFaceX[1])).toBeLessThanOrEqual(Number(firstFaceX[2]));
});

it("dims non-focused relay segments in collective gold mode when a member is highlighted", () => {
  const model = crewRelay(
    [{ id: "a", name: "A", value: 40, sessions: 1 }, { id: "b", name: "B", value: 20, sessions: 1 }],
    100,
  );
  const scene = crewRelayScene(model, 320, "focus", true, { collectiveGold: true, highlightMemberId: "a" });
  expect(scene.segments[0]!.nodes[1]!.attrs.fill).toBe("#d4a62a");
  expect(scene.segments[1]!.nodes[1]!.attrs.fill).toBe("#7d8c7a");
});

it("renders collective gold fill and dark-mode unfilled track material when requested", () => {
  const model = crewRelay(
    [{ id: "a", name: "A", value: 40, sessions: 1 }, { id: "b", name: "B", value: 20, sessions: 1 }],
    100,
  );
  const scene = crewRelayScene(model, 320, "gold", true, { collectiveGold: true, dark: true });
  expect(scene.ground[0]!.attrs.fill).toBe("#2a313c");
  expect(scene.segments[0]!.nodes[1]!.attrs.fill).toBe("#d4a62a");
  expect(scene.segments[1]!.nodes[1]!.attrs.fill).toBe("#d4a62a");
});

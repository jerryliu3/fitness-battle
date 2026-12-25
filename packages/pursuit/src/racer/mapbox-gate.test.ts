import { describe, expect, it, vi } from "vitest";
import { MapboxTileGate, attachMapboxHygiene } from "./mapbox-gate";

describe("MapboxTileGate", () => {
  it("passes non-tile and normal tile requests synchronously when idle", () => {
    let t = 0;
    const gate = new MapboxTileGate({ now: () => t });

    const styleReq = gate.ask("https://api.mapbox.com/styles/v1/mapbox/standard", "Style");
    expect(styleReq).toEqual({ url: "https://api.mapbox.com/styles/v1/mapbox/standard" });
    expect(gate.asked).toBe(0);

    const tileReq = gate.ask("https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/15/1/2.vector.pbf", "Tile");
    expect(tileReq).toEqual({ url: "https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/15/1/2.vector.pbf" });
    expect(gate.asked).toBe(1);
    gate.close();
  });

  it("debounces tiles while passing, drops aborted tiles, and pumps LIFO", async () => {
    let t = 1000;
    const gate = new MapboxTileGate({ debounceMs: 200, now: () => t });
    gate.passing = true;

    const ac1 = new AbortController();
    const order: string[] = [];

    const p1 = Promise.resolve(
      gate.ask("https://api.mapbox.com/v4/streets/15/1/1.pbf", "Tile", { signal: ac1.signal }),
    ).then(() => order.push("aborted"));
    const p2 = Promise.resolve(
      gate.ask("https://api.mapbox.com/v4/streets/15/1/2.pbf", "Tile"),
    ).then(() => order.push("older"));
    const p3 = Promise.resolve(
      gate.ask("https://api.mapbox.com/v4/streets/15/1/3.pbf", "Tile"),
    ).then(() => order.push("newest"));

    // Abort p1 before debounce elapses -> never counted as asked
    ac1.abort();
    await p1;
    expect(gate.asked).toBe(0);

    // Advance past debounce -> newest resolves before older (LIFO)
    t += 250;
    gate.pump();
    await Promise.all([p2, p3]);
    expect(gate.asked).toBe(2);
    expect(order).toEqual(["aborted", "newest", "older"]);
    gate.close();
  });

  it("caches retry query param after 429 refusal", () => {
    let t = 0;
    const gate = new MapboxTileGate({ now: () => t });
    gate.refuse({}, { z: 15, x: 10, y: 20 });
    const req = gate.ask("https://api.mapbox.com/v4/streets/15/10/20.pbf?sku=abc", "Tile");
    expect(req).toBeInstanceOf(Promise);
    gate.close();
  });
});

describe("attachMapboxHygiene", () => {
  it("installs unloadTile on batched-model sources and detaches cleanly", () => {
    let listener: ((e: unknown) => void) | null = null;
    const destroy = vi.fn();
    const notify = vi.fn();
    const source: Record<string, unknown> = {
      type: "batched-model",
      id: "landmarks",
      scope: "basemap",
    };
    const fakeMap = {
      on: (_ev: string, fn: (e: unknown) => void) => {
        listener = fn;
      },
      off: vi.fn(),
      style: {
        _mergedSourceCaches: {
          a: { _source: source },
        },
      },
    };

    const detach = attachMapboxHygiene(fakeMap);
    expect(listener).not.toBeNull();
    listener!({});
    expect(typeof source.unloadTile).toBe("function");

    (source.unloadTile as (tile: unknown) => void)({
      uid: 42,
      destroy,
      actor: { notify },
    });
    expect(destroy).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith("removeTile", {
      uid: 42,
      type: "batched-model",
      source: "landmarks",
      scope: "basemap",
    });

    detach();
    expect(fakeMap.off).toHaveBeenCalledWith("sourcedata", listener);
  });
});

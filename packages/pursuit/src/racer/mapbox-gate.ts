/**
 * Mapbox GL JS tile request gate and 3.x runtime hygiene helpers.
 *
 * 1. `MapboxTileGate` (`transformRequest: gate.ask`):
 *    - While `passing` is true (fast camera sweeps / `fitBounds`), tile fetches are
 *      held briefly (`debounceMs`) and cancelled immediately if Mapbox aborts them
 *      once offscreen, then dispatched LIFO so tiles currently in view load first.
 *    - If Mapbox returns HTTP 429, switches into a rolling-window rate cap and
 *      reloads refused tiles cleanly once headroom returns.
 *
 * 2. `attachMapboxHygiene(map)`:
 *    - Releases out-of-view `batched-model` landmark tiles (prevents GPU/RAM growth
 *      across repeated zoom in/out cycles in Mapbox GL JS 3.x).
 *    - Guards buildings straddling two tile edges from collapsing to sea level on
 *      elevated terrain.
 *    - Both hooks use optional chaining and degrade silently to a no-op if Mapbox
 *      internals change in a future release.
 */

const MINUTE_MS = 60_000;
const TILE_KEY_RE = /\/(\d+\/\d+\/\d+)[^/]*$/;

function tileKeyFromUrl(url: string): string {
  const base = url.split("?")[0] ?? url;
  return TILE_KEY_RE.exec(base)?.[1] ?? "";
}

type WaitingRequest = {
  url: string;
  name: string;
  since: number;
  resolve: (result: { url: string }) => void;
};

export interface MapboxTileGateOptions {
  /** Hold duration (ms) for tiles requested while `passing` is true. Default 280 ms. */
  debounceMs?: number;
  /** Rolling per-minute request budget after a 429 refusal. Default 540. */
  rateLimitPerMinute?: number;
  /** Clock function (injectable for deterministic unit tests). */
  now?: () => number;
}

export class MapboxTileGate {
  passing = false;
  asked = 0;

  private readonly debounceMs: number;
  private readonly limit: number;
  private readonly now: () => number;
  private sent: number[] = [];
  private seen = new Set<string>();
  private queue: WaitingRequest[] = [];
  private refused = new Map<string, number>();
  private rateLimited = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private mapRef: unknown = null;
  private lastRetry = 0;

  constructor(options: MapboxTileGateOptions = {}) {
    this.debounceMs = options.debounceMs ?? 280;
    this.limit = options.rateLimitPerMinute ?? 540;
    this.now = options.now ?? (() => performance.now());
  }

  /** Pass directly to Mapbox `new mapboxgl.Map({ transformRequest: gate.ask })`. */
  ask = (
    url: string,
    resourceType?: string,
    options?: { signal?: AbortSignal },
  ): { url: string } | Promise<{ url: string }> => {
    if (resourceType !== "Tile" || !url.includes("/v4/")) {
      return { url };
    }
    const retryCount = this.refused.get(tileKeyFromUrl(url));
    const base = url.split("?")[0] ?? url;
    const name = retryCount ? `${base}#${retryCount}` : base;
    if (retryCount) {
      url += `${url.includes("?") ? "&" : "?"}again=${retryCount}`;
    }
    if (this.seen.has(name)) {
      return { url };
    }
    if (!this.rateLimited && !this.passing) {
      return this.send(url, name);
    }

    return new Promise<{ url: string }>((resolve) => {
      const item: WaitingRequest = {
        url,
        name,
        since: this.now(),
        resolve,
      };
      this.queue.push(item);
      options?.signal?.addEventListener(
        "abort",
        () => {
          const idx = this.queue.indexOf(item);
          if (idx >= 0) {
            this.queue.splice(idx, 1);
            resolve({ url });
          }
        },
        { once: true },
      );
      this.schedule();
    });
  };

  /** True when rate-limited tiles have been queued for more than 2 seconds. */
  get late(): boolean {
    return (
      this.rateLimited &&
      this.queue.length > 0 &&
      this.now() - this.queue[0]!.since > 2000
    );
  }

  /** Record a Mapbox 429 tile refusal so it can be retried once budget recovers. */
  refuse(
    map: unknown,
    tile?: { z: number; x: number; y: number },
  ): void {
    this.rateLimited = true;
    this.mapRef = map;
    if (tile) {
      const key = `${tile.z}/${tile.x}/${tile.y}`;
      this.refused.set(key, (this.refused.get(key) ?? 0) + 1);
    }
    this.schedule();
  }

  /** Flush pending promises and clear the pump interval on map unmount. */
  close(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    for (const item of this.queue.splice(0)) {
      item.resolve({ url: item.url });
    }
    this.mapRef = null;
  }

  /** Pump queued requests immediately (also exposed for deterministic tests). */
  pump(): void {
    const now = this.now();
    let budget = this.availableBudget();
    // LIFO: tiles requested most recently correspond to the current viewport.
    for (let i = this.queue.length - 1; i >= 0 && budget > 0; i--) {
      const item = this.queue[i]!;
      if (this.passing && now - item.since < this.debounceMs) continue;
      this.queue.splice(i, 1);
      budget--;
      item.resolve(
        this.seen.has(item.name) ? { url: item.url } : this.send(item.url, item.name),
      );
    }
  }

  private schedule(): void {
    if (this.timer === undefined) {
      this.timer = setInterval(() => {
        this.pump();
        this.retryRefused();
        if (!this.rateLimited && this.queue.length === 0) {
          clearInterval(this.timer);
          this.timer = undefined;
        }
      }, 100);
    }
    this.pump();
  }

  private availableBudget(): number {
    if (!this.rateLimited) return Infinity;
    const cutoff = this.now() - MINUTE_MS;
    while (this.sent.length > 0 && this.sent[0]! < cutoff) {
      this.sent.shift();
    }
    return Math.max(0, this.limit - this.sent.length);
  }

  private send(url: string, name: string): { url: string } {
    this.asked++;
    this.sent.push(this.now());
    if (this.sent.length > 2 * this.limit) {
      this.sent.splice(0, this.limit);
    }
    this.seen.add(name);
    return { url };
  }

  private retryRefused(): void {
    const now = this.now();
    if (
      this.refused.size === 0 ||
      now - this.lastRetry < 1000 ||
      this.queue.length > 0 ||
      this.availableBudget() <= 0
    ) {
      return;
    }
    this.lastRetry = now;
    const mapAny = this.mapRef as {
      style?: {
        getSourceCaches?: () => Array<{
          _tiles?: Iterable<[string, { state?: string; tileID?: { canonical?: { z: number; x: number; y: number } } }]>;
          _reloadTile?: (id: string, state: string) => void;
        }>;
      };
    } | null;
    for (const cache of mapAny?.style?.getSourceCaches?.() ?? []) {
      for (const [id, tile] of cache._tiles ?? []) {
        const canonical = tile.tileID?.canonical;
        if (
          tile.state === "errored" &&
          canonical &&
          this.refused.has(`${canonical.z}/${canonical.x}/${canonical.y}`)
        ) {
          cache._reloadTile?.(id, "expired");
        }
      }
    }
  }
}

interface MapboxHygieneTarget {
  on(event: string, listener: (e: unknown) => void): void;
  off?(event: string, listener: (e: unknown) => void): void;
  style?: {
    _mergedSourceCaches?: Record<
      string,
      {
        _source?: {
          type?: string;
          id?: string;
          scope?: string;
          unloadTile?: (tile: {
            uid?: unknown;
            destroy?: () => void;
            actor?: { notify?: (event: string, payload: unknown) => void };
          }) => void;
        };
      }
    >;
  };
}

/**
 * Attach Mapbox GL JS 3.x memory & tile-seam hygiene hooks.
 * Safe no-op if Mapbox internals differ; returns a cleanup callback.
 */
export function attachMapboxHygiene(map: MapboxHygieneTarget): () => void {
  const onSourceData = (event: unknown) => {
    // 1. Release offscreen batched-model 3D landmark tiles so memory stays bounded.
    for (const cache of Object.values(map.style?._mergedSourceCaches ?? {})) {
      const source = cache?._source;
      if (source?.type !== "batched-model" || source.unloadTile) continue;
      source.unloadTile = (tile) => {
        tile.destroy?.();
        tile.actor?.notify?.("removeTile", {
          uid: tile.uid,
          type: source.type,
          source: source.id,
          scope: source.scope,
        });
      };
    }

    // 2. Prevent buildings straddling two tile edges from collapsing to sea level (0m sentinel 3150).
    const tileBuckets = (event as { tile?: { buckets?: Record<string, object> } })
      ?.tile?.buckets;
    if (!tileBuckets) return;
    for (const bucket of Object.values(tileBuckets)) {
      if (!bucket) continue;
      const proto = Object.getPrototypeOf(bucket) as {
        writeCentroidToBuffer?: (data: { centroidXY?: { x: number; y: number } }) => unknown;
        __fbUprightPatched?: boolean;
      } | null;
      const write = proto?.writeCentroidToBuffer;
      if (!proto || !write || proto.__fbUprightPatched) continue;
      proto.__fbUprightPatched = true;
      proto.writeCentroidToBuffer = function (data) {
        const c = data?.centroidXY;
        if (c && c.x === 3150 && (c.y & 7) === 7) {
          data.centroidXY = Object.assign(
            Object.create(Object.getPrototypeOf(c)),
            { x: 0, y: 0 },
          );
        }
        return write.call(this, data);
      };
    }
  };

  map.on("sourcedata", onSourceData);
  return () => {
    map.off?.("sourcedata", onSourceData);
  };
}

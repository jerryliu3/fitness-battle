import type * as THREE from "three";
import { PartsFile } from "./parts";
import { studioLight } from "./light";
import { useParts } from "./wardrobe";

export interface RacerAssets {
  parts: PartsFile;
  environment: THREE.CubeTexture;
}

let cachedPromise: Promise<RacerAssets> | null = null;

/**
 * Fetch and initialize the pre-baked 3D racer parts bundle once per page.
 * Defaults to `/avatar` served from `apps/web/public/avatar/`.
 */
export function loadRacerAssets(baseUrl = "/avatar"): Promise<RacerAssets> {
  if (!cachedPromise) {
    const cleanBase = baseUrl.replace(/\/$/, "");
    cachedPromise = Promise.all([
      fetch(`${cleanBase}/parts.bin`).then((r) => {
        if (!r.ok) throw new Error(`Failed to load parts.bin (${r.status})`);
        return r.arrayBuffer();
      }),
      fetch(`${cleanBase}/light.bin`).then((r) => {
        if (!r.ok) throw new Error(`Failed to load light.bin (${r.status})`);
        return r.arrayBuffer();
      }),
    ])
      .then(([partsBuf, lightBuf]) => {
        const parts = new PartsFile(new Uint8Array(partsBuf));
        useParts(parts);
        const environment = studioLight(new Uint8Array(lightBuf));
        return { parts, environment };
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
}

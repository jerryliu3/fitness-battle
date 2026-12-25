/**
 * Mapbox GL JS 3D CustomLayerInterface for skinned pre-baked racer avatars.
 * Adapted directly from avatar-race-app 2 (`phone/src/mapbox/cast.ts` + `racers.ts`):
 *   - Decomposes Mapbox's projection matrix into a real PerspectiveCamera so
 *     rim lighting & fresnel shaders know the true eye position (`Guest.draw`).
 *   - Uses 5-point `queryTerrainElevation` grounding + globe altitude scaling
 *     (`40075016.686 / 40030228.9`) so feet never sink on hills.
 *   - Draws subtle ground contact blob shadows under each racer.
 *   - Automatically switches between 3D bodies (`zoom >= minZoom && pitch > 8°`)
 *     and hidden bodies (letting 2D/3D portrait pins take over at far zoom or 2D flat).
 */
import * as THREE from "three";
import { avatarRecipeForIndex, type AvatarRecipe } from "@fitness-battle/shared";
import { Avatar, LEG } from "./shared/avatar.js";
import { STRIDE } from "./shared/gait.js";
import { LOOK } from "./shared/look.js";
import { loadRacerAssets } from "./loader";
import { recipeToLook } from "./racer-avatar";
import type { Mode } from "./wardrobe";

export interface MapboxRacerRunner {
  id: string;
  lngLat: [number, number];
  /** Heading in degrees clockwise from north (0 = N, 90 = E, 180 = S). */
  bearing: number;
  /** Cumulative distance in meters used to drive stride phase. */
  distanceM: number;
  recipe?: AvatarRecipe | null;
  mode?: Mode;
  ghost?: boolean;
  /** When false, avatar idles softly instead of sprinting in place. */
  moving?: boolean;
}

export interface MapboxRacersLayerOptions {
  origin: [number, number];
  assetsBaseUrl?: string;
  /** Visual multiplier over true human height (default 1 = real scale; 6-14 for street overview). */
  visualScale?: number;
  /** Minimum map zoom at which 3D meshes render (below this, 2D portrait pins handle display). */
  minZoom?: number;
}

export interface MapboxRacersController {
  layer: {
    id: string;
    type: "custom";
    renderingMode: "3d";
    onAdd: (map: MinimalMapboxInstance, gl: WebGLRenderingContext | WebGL2RenderingContext) => void;
    render: (gl: WebGLRenderingContext | WebGL2RenderingContext, matrix: number[]) => void;
    onRemove: () => void;
  };
  setRunners: (runners: MapboxRacerRunner[]) => void;
  setVisualScale: (scale: number) => void;
  dispose: () => void;
}

interface MinimalMapboxInstance {
  getCanvas(): HTMLCanvasElement;
  getZoom(): number;
  getPitch(): number;
  triggerRepaint(): void;
  queryTerrainElevation?: (lngLat: [number, number]) => number | null | undefined;
}

const DEG = Math.PI / 180;
const CYCLE = STRIDE * LEG;
const EARTH_CIRC = 40075016.686;
const EARTH_POLAR = 40030228.9;

function mercatorXY(lon: number, lat: number): [number, number] {
  return [
    (lon + 180) / 360,
    (1 - Math.asinh(Math.tan(lat * DEG)) / Math.PI) / 2,
  ];
}

/**
 * Extracts a true PerspectiveCamera (position + orientation + projection) from
 * Mapbox's combined MVP matrix so Three.js PBR shaders compute accurate view vectors.
 */
class GuestRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  readonly renderer: THREE.WebGLRenderer;

  constructor(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    canvas: HTMLCanvasElement,
    root: THREE.Group,
    env: THREE.Texture | null,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      antialias: true,
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    if (env) this.scene.environment = env;
    this.scene.add(root);
  }

  setEnvironment(env: THREE.Texture) {
    this.scene.environment = env;
  }

  draw(mvp: THREE.Matrix4) {
    const e = mvp.elements;
    const row = (i: number) => new THREE.Vector3(e[i]!, e[i + 4]!, e[i + 8]!);
    const X = row(0);
    const Y = row(1);
    const W = row(3);
    const inv = new THREE.Matrix3().set(
      X.x, X.y, X.z,
      Y.x, Y.y, Y.z,
      W.x, W.y, W.z,
    );
    if (Math.abs(inv.determinant()) < 1e-12) return;
    inv.invert();

    const eye = new THREE.Vector3(-e[12]!, -e[13]!, -e[15]!).applyMatrix3(inv);
    const f = W.clone().normalize();
    const r = X.clone().addScaledVector(f, -X.dot(f)).normalize();
    const u = new THREE.Vector3().crossVectors(r, f);

    const c = this.camera;
    c.matrixAutoUpdate = false;
    c.matrix.makeBasis(r, u, f.clone().negate()).setPosition(eye);
    c.matrixWorld.copy(c.matrix);
    c.matrixWorldInverse.copy(c.matrix).invert();
    c.projectionMatrix.multiplyMatrices(mvp, c.matrix);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.matrixWorldAutoUpdate = false;

    this.renderer.resetState();
    this.renderer.render(this.scene, c);
    this.renderer.resetState();
  }

  dispose() {
    this.renderer.dispose();
  }
}

export function createMapboxRacersLayer(
  options: MapboxRacersLayerOptions,
): MapboxRacersController {
  const [originLon, originLat] = options.origin;
  const assetsBaseUrl = options.assetsBaseUrl ?? "/avatar";
  const minZoom = options.minZoom ?? 15.6;
  let visualScale = options.visualScale ?? 8;

  const root = new THREE.Group();
  const people = new THREE.Group();
  root.add(people);

  const sun = new THREE.DirectionalLight(LOOK.keyColor, LOOK.key);
  sun.position.set(7, 15, -6);
  root.add(sun, new THREE.HemisphereLight(LOOK.skyFill, LOOK.groundFill, LOOK.fill));

  // Local meter frame anchored at `origin`: +X east, +Y up, +Z south.
  const s = 1 / (EARTH_CIRC * Math.cos(originLat * DEG));
  const [mx, my] = mercatorXY(originLon, originLat);
  const tall = (s * EARTH_CIRC) / EARTH_POLAR;
  const flatMatrix = new THREE.Matrix4().set(
    s, 0, 0, mx,
    0, 0, s, my,
    0, tall, 0, 0,
    0, 0, 0, 1,
  );
  const mvpMatrix = new THREE.Matrix4();
  const kx = 111320 * Math.cos(originLat * DEG);
  const ky = 110990;

  let map: MinimalMapboxInstance | null = null;
  let guest: GuestRenderer | null = null;
  let envTexture: THREE.CubeTexture | null = null;
  let assetsReady = false;
  let disposed = false;
  let runners: MapboxRacerRunner[] = [];

  type Entry = {
    avatar: Avatar;
    holder: THREE.Group;
    shadow: THREE.Mesh;
    recipeKey: string;
    mode: Mode;
    ghost: boolean;
  };
  const entries = new Map<string, Entry>();
  const shadowGeo = new THREE.CircleGeometry(1, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: "#2a2333",
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  function syncEntries() {
    const alive = new Set<string>();
    const detail = runners.length > 8 ? "far" : "group";

    runners.forEach((runner, idx) => {
      alive.add(runner.id);
      const mode: Mode = runner.mode ?? "run";
      const recipe = runner.recipe ?? avatarRecipeForIndex(idx);
      const recipeKey = JSON.stringify(recipe);
      const ghost = Boolean(runner.ghost);
      const existing = entries.get(runner.id);

      if (
        !existing ||
        existing.recipeKey !== recipeKey ||
        existing.mode !== mode ||
        existing.ghost !== ghost
      ) {
        if (existing) {
          people.remove(existing.holder);
          existing.avatar.mat.dispose();
        }
        const avatar = new Avatar(recipeToLook(recipe));
        avatar.detail = detail;
        avatar.seed = (idx * 1.73) % 9;
        avatar.set(recipeToLook(recipe), mode);
        avatar.mount.traverse((o) => {
          o.castShadow = o.receiveShadow = false;
          o.frustumCulled = false;
        });
        if (ghost) {
          avatar.mat.transparent = true;
          avatar.mat.opacity = 0.34;
          avatar.mat.depthWrite = false;
        }
        const holder = new THREE.Group();
        holder.add(avatar.mount);
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.05;
        shadow.scale.set(
          mode === "run" || mode === "stand" ? 0.38 : 0.55,
          mode === "run" || mode === "stand" ? 0.38 : 1.05,
          1,
        );
        holder.add(shadow);
        holder.scale.setScalar(visualScale);
        people.add(holder);
        entries.set(runner.id, { avatar, holder, shadow, recipeKey, mode, ghost });
      }
    });

    for (const [id, entry] of entries) {
      if (!alive.has(id)) {
        people.remove(entry.holder);
        entry.avatar.mat.dispose();
        entries.delete(id);
      }
    }
  }

  function groundElevation(lon: number, lat: number): number {
    const query = map?.queryTerrainElevation;
    if (!query) return 0;
    const N = 1.2 / ky;
    const E = N / Math.cos(lat * DEG);
    const sample = (a: number, b: number) => query([lon + a * E, lat + b * N]) ?? 0;
    return Math.max(sample(0, 0), sample(1, 0), sample(-1, 0), sample(0, 1), sample(0, -1)) + 0.1;
  }

  const layer: MapboxRacersController["layer"] = {
    id: "overtaek-hybrid-racers",
    type: "custom",
    renderingMode: "3d",
    onAdd(mapInstance, gl) {
      map = mapInstance;
      guest = new GuestRenderer(gl, mapInstance.getCanvas(), root, null);
      loadRacerAssets(assetsBaseUrl)
        .then((assets) => {
          if (disposed) return;
          envTexture = assets.createEnvironment();
          guest?.setEnvironment(envTexture);
          assetsReady = true;
          syncEntries();
          map?.triggerRepaint();
        })
        .catch(() => {
          /* Keep portrait markers active if /avatar assets fail to load. */
        });
    },
    render(_gl, matrix) {
      if (!guest || !assetsReady || disposed || !map) return;
      const zoom = map.getZoom();
      const pitch = map.getPitch();
      const show3d = zoom >= minZoom && pitch > 8;
      people.visible = show3d;
      if (!show3d) return;

      const time = performance.now() / 1000;
      let anyMoving = false;

      for (const runner of runners) {
        const entry = entries.get(runner.id);
        if (!entry) continue;
        const [lon, lat] = runner.lngLat;
        const x = (lon - originLon) * kx;
        const z = -(lat - originLat) * ky;
        const y = groundElevation(lon, lat);
        entry.holder.position.set(x, y, z);
        const rad = runner.bearing * DEG;
        entry.holder.rotation.y = Math.atan2(Math.sin(rad), -Math.cos(rad));

        const moving = runner.moving !== false;
        if (moving) anyMoving = true;
        const dist = runner.distanceM;
        entry.avatar.pose({
          time,
          dist,
          phase: moving ? ((dist / CYCLE) % 1 + 1) % 1 : 0,
          look: Math.sin(time * 0.7 + entry.avatar.seed) * 0.25,
          lean: 0,
          steer: 0,
          sway: 0,
          crank: moving ? dist * 1.1 : 0,
        });
      }

      mvpMatrix.fromArray(matrix).multiply(flatMatrix);
      guest.draw(mvpMatrix);
      if (anyMoving) map.triggerRepaint();
    },
    onRemove() {
      dispose();
    },
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const entry of entries.values()) {
      people.remove(entry.holder);
      entry.avatar.mat.dispose();
    }
    entries.clear();
    shadowGeo.dispose();
    shadowMat.dispose();
    envTexture?.dispose();
    envTexture = null;
    guest?.dispose();
    guest = null;
    map = null;
  }

  return {
    layer,
    setRunners(next) {
      runners = next;
      if (assetsReady) syncEntries();
      map?.triggerRepaint();
    },
    setVisualScale(scale) {
      visualScale = scale;
      for (const entry of entries.values()) {
        entry.holder.scale.setScalar(visualScale);
      }
      map?.triggerRepaint();
    },
    dispose,
  };
}

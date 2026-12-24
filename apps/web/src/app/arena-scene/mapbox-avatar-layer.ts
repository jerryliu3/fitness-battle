import mapboxgl from "mapbox-gl";
import * as THREE from "three";
import { avatarRecipeForIndex, type AvatarRecipe } from "@fitness-battle/shared";
import {
  createRacerAvatar,
  loadRacerAssets,
  type Mode,
  type RacerAvatarHandle,
} from "@fitness-battle/pursuit/racer";

export interface MapAvatarRunner {
  id: string;
  name: string;
  lngLat: [number, number];
  /** Heading in degrees clockwise from north (0 = N, 90 = E, 180 = S). */
  bearing: number;
  /** Cumulative distance in meters used to drive stride phase. */
  distanceM: number;
  recipe?: AvatarRecipe | null;
  mode?: Mode;
  ghost?: boolean;
}

export interface MapboxAvatarLayerOptions {
  origin: [number, number];
  assetsBaseUrl?: string;
  /** Visual multiplier over true human height so avatars read clearly on city streets. */
  visualScale?: number;
}

/**
 * Mapbox GL JS CustomLayerInterface (`renderingMode: "3d"`) that renders our
 * pre-baked skinned Three.js racers directly inside Mapbox's WebGL context.
 *
 * Uses a local meter frame anchored at `origin` to avoid Float32 jitter in
 * Web Mercator space.
 */
export class MapboxAvatarLayer implements mapboxgl.CustomLayerInterface {
  readonly id = "overtaek-3d-avatars";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;

  private map: mapboxgl.Map | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private originMercator: mapboxgl.MercatorCoordinate;
  private meterScale: number;
  private assetsBaseUrl: string;
  private visualScale: number;

  private assetsReady = false;
  private disposed = false;
  private runners: MapAvatarRunner[] = [];
  private handles = new Map<string, { handle: RacerAvatarHandle; recipeKey: string; mode: Mode }>();

  private readonly rotationX = new THREE.Matrix4().makeRotationAxis(
    new THREE.Vector3(1, 0, 0),
    Math.PI / 2,
  );
  private readonly modelTransform = new THREE.Matrix4();
  private readonly mapMatrix = new THREE.Matrix4();

  constructor(options: MapboxAvatarLayerOptions) {
    this.originMercator = mapboxgl.MercatorCoordinate.fromLngLat(options.origin, 0);
    this.meterScale = this.originMercator.meterInMercatorCoordinateUnits();
    this.assetsBaseUrl = options.assetsBaseUrl ?? "/avatar";
    this.visualScale = options.visualScale ?? 14;

    // Bright daylight rig matching Mapbox Standard day lighting.
    const sun = new THREE.DirectionalLight("#fff5e4", 2.4);
    sun.position.set(120, 260, 140);
    this.scene.add(sun);
    this.scene.add(new THREE.HemisphereLight("#d8e7ff", "#b89f86", 1.35));

    this.modelTransform
      .makeTranslation(
        this.originMercator.x,
        this.originMercator.y,
        this.originMercator.z ?? 0,
      )
      .scale(new THREE.Vector3(this.meterScale, -this.meterScale, this.meterScale))
      .multiply(this.rotationX);
  }

  setVisualScale(scale: number) {
    this.visualScale = scale;
    for (const { handle } of this.handles.values()) {
      handle.group.scale.setScalar(1.18 * this.visualScale);
    }
    this.map?.triggerRepaint();
  }

  setRunners(next: MapAvatarRunner[]) {
    this.runners = next;
    if (this.assetsReady) this.syncHandles();
    this.map?.triggerRepaint();
  }

  private syncHandles() {
    const alive = new Set<string>();
    this.runners.forEach((runner, i) => {
      alive.add(runner.id);
      const mode: Mode = runner.mode ?? "run";
      const recipe = runner.recipe ?? avatarRecipeForIndex(i);
      const recipeKey = JSON.stringify(recipe);
      const existing = this.handles.get(runner.id);

      if (!existing || existing.recipeKey !== recipeKey || existing.mode !== mode) {
        if (existing) {
          this.scene.remove(existing.handle.group);
          existing.handle.dispose();
        }
        const handle = createRacerAvatar(recipe, i, {
          mode,
          detail: "group",
          ghost: runner.ghost,
        });
        handle.group.scale.setScalar(1.18 * this.visualScale);
        this.scene.add(handle.group);
        this.handles.set(runner.id, { handle, recipeKey, mode });
      }
    });

    for (const [id, entry] of this.handles) {
      if (!alive.has(id)) {
        this.scene.remove(entry.handle.group);
        entry.handle.dispose();
        this.handles.delete(id);
      }
    }
  }

  onAdd(map: mapboxgl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true,
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;

    loadRacerAssets(this.assetsBaseUrl)
      .then((assets) => {
        if (this.disposed) return;
        this.scene.environment = assets.environment;
        this.assetsReady = true;
        this.syncHandles();
        this.map?.triggerRepaint();
      })
      .catch(() => {
        /* Stay silent in WebGL layer if /avatar assets fail to load. */
      });
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, matrix: number[]) {
    if (!this.renderer || !this.assetsReady || this.disposed) return;

    const time = performance.now() / 1000;
    for (const runner of this.runners) {
      const entry = this.handles.get(runner.id);
      if (!entry) continue;
      const m = mapboxgl.MercatorCoordinate.fromLngLat(runner.lngLat, 0);
      const dx = (m.x - this.originMercator.x) / this.meterScale;
      const dz = (m.y - this.originMercator.y) / this.meterScale;
      entry.handle.group.position.set(dx, 0, dz);
      // Bearing: 0 = North (-Z in Three frame), 90 = East (+X in Three frame).
      const rad = (runner.bearing * Math.PI) / 180;
      entry.handle.group.rotation.y = Math.atan2(Math.sin(rad), -Math.cos(rad));
      entry.handle.pose(runner.distanceM * 0.015, time);
    }

    this.mapMatrix.fromArray(matrix);
    this.camera.projectionMatrix.copy(this.mapMatrix).multiply(this.modelTransform);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.map?.triggerRepaint();
  }

  onRemove() {
    this.disposed = true;
    for (const entry of this.handles.values()) {
      this.scene.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.handles.clear();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }
}

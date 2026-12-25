/**
 * On-demand painted building facade sprites for web Mapbox GL JS (`styleimagemissing`).
 * Adapted from avatar-race-app 2 (`phone/src/mapbox/fronts.ts` + `phone/src/race/mass.ts`).
 *
 * Sprites are painted lazily only for the zoom/facade IDs the map actually requests,
 * and the offscreen WebGL easel automatically tears down after 5s of idle time.
 */
import * as THREE from "three";
import {
  HYBRID_FLOOR,
  HYBRID_GLASS_COLORS,
  HYBRID_STOREY,
  type RegionalHabit,
} from "@fitness-battle/shared";

type FacadeKind = "home" | "door" | "hut" | "tower" | "lobby";
type Tone = readonly [number, number, number];

const IS_COARSE =
  typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const MAX_SPRITE_PX = IS_COARSE ? 256 : 512;

const v3 = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

const toneCache = new Map<string, Tone>();
const tmpColor = new THREE.Color();
function toTone(hex: string): Tone {
  let t = toneCache.get(hex);
  if (!t) {
    tmpColor.set(hex);
    t = [
      Math.round(tmpColor.r * 255),
      Math.round(tmpColor.g * 255),
      Math.round(tmpColor.b * 255),
    ];
    toneCache.set(hex, t);
  }
  return t;
}

class FacadeMass {
  n = 0;
  private pos = new Int16Array(1024);
  private nor = new Int8Array(1024);
  private col = new Uint8Array(1024);
  private win = new Int16Array(1024);
  private low = new Uint8Array(1024);

  put(
    x: number,
    y: number,
    c: Tone,
    a: number,
    b: number,
    d: number,
    e: number,
    look: number,
    trim: number,
  ) {
    const i = this.n++ * 4;
    this.pos[i] = Math.round(x * 32);
    this.pos[i + 1] = Math.round(y * 32);
    this.pos[i + 2] = 0;
    this.nor[i] = 0;
    this.nor[i + 1] = 0;
    this.nor[i + 2] = 127;
    this.col[i] = c[0];
    this.col[i + 1] = c[1];
    this.col[i + 2] = c[2];
    this.col[i + 3] = look;
    this.low[i] = c[0];
    this.low[i + 1] = c[1];
    this.low[i + 2] = c[2];
    this.low[i + 3] = trim;
    this.win[i] = a;
    this.win[i + 1] = b;
    this.win[i + 2] = d;
    this.win[i + 3] = e;
  }

  build() {
    const g = new THREE.BufferGeometry();
    const n = this.n * 4;
    g.setAttribute("position", new THREE.BufferAttribute(this.pos.slice(0, n), 4));
    g.setAttribute("normal", new THREE.BufferAttribute(this.nor.slice(0, n), 4, true));
    g.setAttribute("color", new THREE.BufferAttribute(this.col.slice(0, n), 4, true));
    g.setAttribute("win", new THREE.BufferAttribute(this.win.slice(0, n), 4));
    g.setAttribute("low", new THREE.BufferAttribute(this.low.slice(0, n), 4, true));
    return g;
  }
}

function createFacadeMaterial(dark: boolean) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    envMapIntensity: 0,
  });
  const glassA = dark ? v3("#2e445e") : v3("#6d9fc6");
  const glassB = dark ? v3("#f0c46c") : v3("#a3cde6");
  const towerGlassA = dark ? v3("#273b54") : v3("#5f86ad");
  const towerGlassB = dark ? v3("#c9a863") : v3("#86aecd");
  const warmGlow = dark ? v3("#ffd98a") : v3("#ffe7b8");

  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 win; attribute vec4 low; varying vec4 vWin; varying vec4 vLow;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWin = win; vLow = low;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec4 vWin; varying vec4 vLow;
float box(vec2 p, vec2 c, vec2 h, vec2 e) { vec2 a = clamp((h - abs(p - c)) / e + 0.5, 0.0, 1.0); return a.x * a.y; }
float hole(vec2 p, vec2 c, vec2 h, vec2 e, float k) { vec2 q = p - c; float x = min(1.0, abs(q.x) / h.x), top = h.y - h.x * k * (1.0 - sqrt(1.0 - x * x)); return clamp((h.x - abs(q.x)) / e.x + 0.5, 0.0, 1.0) * clamp((top - q.y) / e.y + 0.5, 0.0, 1.0) * clamp((h.y + q.y) / e.y + 0.5, 0.0, 1.0); }
float lines(float v, float gap, float thick, float e) { float d = abs(fract(v / gap + 0.5) - 0.5) * gap; return clamp((thick - d) / e + 0.5, 0.0, 1.0) * clamp(2.0 - 5.0 * e / gap, 0.0, 1.0); }
float luck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 pick(float k) { return k < 0.2 ? ${v3("#a4504a")} : k < 0.4 ? ${v3("#4a6d9c")} : k < 0.6 ? ${v3("#5a8a74")} : k < 0.8 ? ${v3("#8a5f45")} : ${v3("#6f6296")}; }
vec3 skin(vec3 c, float stuff, vec2 p, vec2 e) {
  if (stuff < 0.5) return c;
  if (stuff < 1.5) return c * (1.0 - 0.2 * lines(p.y, 0.3, 0.03, e.y));
  if (stuff < 2.5) { float row = floor(p.y / 0.27), f = clamp(2.0 - 7.0 * max(e.y, e.x * 0.4), 0.0, 1.0); vec2 b = vec2(p.x + mod(row, 2.0) * 0.36, p.y); c *= 1.0 + (luck(vec2(floor(b.x / 0.72), row)) - 0.5) * 0.2 * f; return mix(c, c * 1.12 + 0.06, 0.6 * max(lines(p.y, 0.27, 0.022, e.y), lines(b.x, 0.72, 0.022, e.x) * f)); }
  if (stuff < 3.5) { float row = floor(p.y / 0.7), f = clamp(2.0 - 3.0 * e.y, 0.0, 1.0); vec2 b = vec2(p.x + mod(row, 2.0) * 0.8, p.y); c *= 1.0 + (luck(vec2(floor(b.x / 1.6), row)) - 0.5) * 0.09 * f; return c * (1.0 - 0.16 * max(lines(p.y, 0.7, 0.025, e.y), lines(b.x, 1.6, 0.025, e.x) * f)); }
  return c * (1.0 - 0.14 * max(lines(p.y, 3.4, 0.035, e.y), lines(p.x, 3.2, 0.035, e.x)));
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 slope = fwidth(vWin.xy);
if (vWin.w > 0.5) {
  float st = floor(vWin.w + 0.5), kind = mod(st, 8.0), floors = mod(floor(st / 8.0), 64.0), seed = mod(floor(st / 512.0), 16.0), front = mod(floor(st / 8192.0), 2.0);
  vec3 wall = diffuseColor.rgb;
  float lk = floor(vColor.a * 255.0 + 0.5), stuff = mod(lk, 8.0), style = mod(floor(lk / 8.0), 8.0), shop = mod(floor(lk / 64.0), 2.0);
  vec2 at = vWin.xy / 64.0, cell = floor(at), size = max(vec2(floor(vWin.z / 256.0), mod(vWin.z, 256.0)) * 0.1, 0.5), m = (at - cell) * size, e = max(slope / 64.0 * size, 1e-4), o = size * 0.5, h = vec2(0.72, 0.8), p = at * size;
  float r = luck(cell + seed * 7.0), rim = 0.12, arch = 0.0, door = 0.0; bool base = cell.y < 0.5 && front > 0.5, isShop = false;
  vec3 trim = mix(wall * 0.42, ${v3("#fffaf0")}, vLow.a), glass = mix(${glassA}, ${glassB}, r), tint = pick(fract(seed * 0.37 + cell.x * 0.21)), extra = trim; float more = 0.0;
  float near = clamp(1.9 - 3.6 * max(e.x / size.x, e.y / size.y), 0.0, 1.0);
  wall = skin(wall, cell.y < 0.5 && stuff > 0.5 && stuff < 1.5 ? 0.0 : stuff, p, e);
  if (kind > 3.5 && kind < 5.5 && front > 0.5 && cell.y >= 0.0 && cell.y < min(2.0, floors * 0.2)) {
    isShop = true; rim = 0.0; o.y = size.y * 0.5; h = vec2(size.x * 0.5 - 0.16, size.y * 0.5 - (cell.y < 0.5 ? 0.12 : 0.34)); glass = mix(mix(glass, vec3(0.62, 0.8, 0.9), 0.6), ${warmGlow}, cell.y < 0.5 ? 0.42 : 0.14); wall = mix(wall, trim, 0.35);
  } else if (base && shop > 0.5) {
    isShop = true; float way = mod(cell.x + seed, 3.0) < 0.5 ? 1.0 : 0.0; o.y = way > 0.5 ? 1.2 : 1.55; h = vec2(size.x * 0.5 - 0.24, way > 0.5 ? 1.2 : 1.0); if (way > 0.5) h.x = min(h.x, 0.95); glass = mix(glass, ${warmGlow}, 0.45);
    float hood = mod(floor(cell.x / 3.0) + seed, 3.0) < 1.5 ? 1.0 : 0.0; vec3 board = mix(tint, trim, 0.25);
    wall = mix(wall, hood > 0.5 ? mix(tint * 1.25, trim, step(0.5, fract(p.x * 1.4)) * 0.85) : board, box(m, vec2(size.x * 0.5, 2.98), vec2(size.x * 0.5 - (hood > 0.5 ? 0.0 : 0.12), 0.3), e));
  } else if (kind < 1.5) {
    if (base && mod(cell.x + seed, 4.0) < 0.5) { o.y = 1.25; h = vec2(0.8, 1.25); door = 1.0; arch = style > 1.5 && style < 4.5 ? 1.0 : 0.0; }
  } else if (kind < 4.5) {
    h = vec2(size.x * 0.27, size.y * 0.3); glass = mix(${towerGlassA}, ${towerGlassB}, r); rim = 0.0; more = box(m, vec2(o.x, 0.12), vec2(size.x, 0.1), e) * 0.5;
  } else {
    h = vec2(size.x * 0.5 - 0.06, size.y * 0.5 - 0.4); glass = wall * mix(0.62, 0.86, r); rim = 0.0;
  }
  if (door < 0.5 && !isShop && kind < 3.5 && style > 0.5) {
    if (style < 3.5) { h = vec2(0.66, 0.92); rim = 0.0; arch = mod(seed, 3.0) < 0.5 ? 0.35 : 0.0; more = max(box(m, vec2(o.x, o.y + h.y + 0.13), vec2(h.x + 0.16, 0.13), e) * (arch > 0.0 ? 0.0 : 1.0), box(m, vec2(o.x, o.y - h.y - 0.08), vec2(h.x + 0.16, 0.08), e)); }
    else if (style < 4.5) { h = vec2(0.5, 0.98); rim = 0.14; float s = max(box(m, vec2(o.x - h.x - 0.42, o.y), vec2(0.25, h.y), e), box(m, vec2(o.x + h.x + 0.42, o.y), vec2(0.25, h.y), e)); if (s > 0.0) { more = s; extra = mix(${v3("#5d7a63")}, ${v3("#8a6a52")}, step(2.5, mod(seed, 5.0))); } }
    else { h = vec2(0.52, 1.12); o.y = 1.32; rim = 0.12; more = box(m, vec2(o.x, 0.08), vec2(size.x, 0.08), e); }
  }
  h.x = min(h.x, size.x * (isShop ? 0.46 : 0.37)); h.y = min(h.y, size.y * 0.47); o.y = max(o.y, h.y + 0.02);
  float in1 = hole(m, o, h, e, arch), edge = rim > 0.0 ? hole(m, o, h + rim, e, arch) : 0.0, share = 4.0 * h.x * h.y / (size.x * size.y);
  vec2 q = m - o;
  if (door > 0.5) { glass = tint; }
  else if (kind < 3.5) { glass = mix(glass * 0.86, glass * 1.1, clamp(q.y / h.y * 0.5 + 0.5, 0.0, 1.0)); if (!isShop && r > 0.55) glass = mix(glass, ${v3("#fff3df")}, 0.45 * step(h.y * (r - 0.75) * 3.0, q.y)); }
  diffuseColor.rgb = mix(mix(wall, glass, share), mix(mix(mix(wall, extra, more), trim, edge), glass, in1), near);
}`,
      );
  };
  m.customProgramCacheKey = () => (dark ? "hybrid-facade-dark" : "hybrid-facade-light");
  return m;
}

function createEasel(lat: number, habit: RegionalHabit, dark: boolean) {
  const canvas = document.createElement("canvas");
  const gl = new THREE.WebGLRenderer({
    canvas,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  gl.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0, 2);
  camera.position.z = 1;
  scene.add(new THREE.AmbientLight("#ffffff", Math.PI));
  const skin = createFacadeMaterial(dark);
  const copy = document.createElement("canvas");
  const pen = copy.getContext("2d", { willReadFrequently: true })!;
  const pxPerMeter = (z: number) =>
    (512 * 2 ** z) / (40075016.686 * Math.cos((lat * Math.PI) / 180));

  const draw = (set: FacadeKind, i: number, z: number) => {
    const glassy = set === "tower" || set === "lobby";
    const low = set !== "home" && set !== "tower";
    const unit = glassy ? HYBRID_STOREY : HYBRID_FLOOR;
    const rows = 16 / unit;
    const kind = glassy ? (i % 3 === 1 ? 4 : 5) : 1;
    const baseHex = glassy
      ? HYBRID_GLASS_COLORS[i % HYBRID_GLASS_COLORS.length]!
      : habit.walls[i % habit.walls.length]!;
    const wall = toTone(baseHex);
    const y0 = low ? 0 : 4;
    const look = glassy
      ? 0
      : habit.stuff[i % habit.stuff.length]! +
        8 * habit.style[(i * 5 + (i >> 2)) % habit.style.length]! +
        (set === "door" && i % 2 ? 64 : 0);
    const size = Math.round(unit * 10) * 257;
    const paint = kind + 8 * 24 + 512 * ((i * 3) % 16) + (low ? 8192 : 0);
    const mass = new FacadeMass();
    const trim = i % 5 === 4 ? 40 : 255;

    camera.top = rows;
    camera.updateProjectionMatrix();
    for (let r = 0; r < rows; r++) {
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        mass.put(
          x,
          r + y,
          wall,
          x * 256,
          (y0 + y + (low ? 0 : r)) * 64,
          size,
          paint,
          look,
          trim,
        );
      }
    }

    const mesh = new THREE.Mesh(mass.build(), skin);
    mesh.scale.setScalar(1 / 32);
    scene.add(mesh);

    const real = unit * 4 * pxPerMeter(z);
    const high = 2 ** (z - 12);
    const h = Math.max(16, Math.min(MAX_SPRITE_PX, high * 2));
    const n = Math.max(16, Math.round((real * h) / high));
    gl.setSize(n, h, false);
    gl.render(scene, camera);
    copy.width = n;
    copy.height = h;
    pen.drawImage(canvas, 0, 0);
    const data = pen.getImageData(0, 0, n, h);

    mesh.removeFromParent();
    mesh.geometry.dispose();
    return { data, ratio: h / high };
  };

  return {
    draw,
    close() {
      gl.dispose();
      gl.forceContextLoss();
      skin.dispose();
      copy.width = 0;
    },
  };
}

interface MinimalMapboxMap {
  hasImage(id: string): boolean;
  addImage(id: string, data: ImageData, opts: { pixelRatio: number }): void;
  removeImage(id: string): void;
  on(event: "styleimagemissing", fn: (e: { id: string }) => void): void;
  off(event: "styleimagemissing", fn: (e: { id: string }) => void): void;
  once(event: "remove", fn: () => void): void;
  off(event: "remove", fn: () => void): void;
}

const cleanupMap = new WeakMap<object, () => void>();

/**
 * Registers a lazy `styleimagemissing` listener on a Mapbox GL JS map to paint
 * architectural facade sprites on demand. Returns a detach/cleanup function.
 */
export function attachHybridFacades(
  map: MinimalMapboxMap,
  lat: number,
  habit: RegionalHabit,
  dark = false,
): () => void {
  cleanupMap.get(map)?.();
  let easel: ReturnType<typeof createEasel> | null = null;
  let easelUnavailable = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const created = new Set<string>();

  const teardownEasel = () => {
    clearTimeout(idleTimer);
    easel?.close();
    easel = null;
  };

  const onMissing = ({ id }: { id: string }) => {
    if (easelUnavailable) return;
    const match = /^(home|door|hut|tower|lobby)(\d+)-(\d+)$/.exec(id);
    if (!match || map.hasImage(id)) return;
    try {
      easel ??= createEasel(lat, habit, dark);
      const { data, ratio } = easel.draw(
        match[1] as FacadeKind,
        Number(match[2]),
        Number(match[3]),
      );
      map.addImage(id, data, { pixelRatio: ratio });
      created.add(id);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(teardownEasel, 5000);
    } catch {
      easelUnavailable = true;
      teardownEasel();
    }
  };

  map.on("styleimagemissing", onMissing);
  map.once("remove", teardownEasel);

  const detach = () => {
    map.off("styleimagemissing", onMissing);
    map.off("remove", teardownEasel);
    teardownEasel();
    for (const id of created) {
      try {
        if (map.hasImage(id)) map.removeImage(id);
      } catch {
        /* Map may already be removed during unmount. */
      }
    }
    created.clear();
  };
  cleanupMap.set(map, detach);
  return detach;
}

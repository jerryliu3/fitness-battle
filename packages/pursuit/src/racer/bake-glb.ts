/**
 * Pure-JS glTF 2.0 binary (.glb) baker for Mapbox v11 native `<Models>` + `<ModelLayer>`.
 *
 * Takes any `AvatarRecipe` + loaded `PartsFile`, evaluates exact skeletal skinning
 * for the requested activity/stride phase on CPU, bakes the 5-color palette + seam cuts
 * + contact ambient occlusion into normalized U8 `COLOR_0`, and emits compact `.glb`
 * files (~85–95 KB at `far` LOD) with zero external dependencies.
 *
 * Because Mapbox Maps SDK v11 `ModelLayer` renders static glTF meshes (ignoring
 * embedded glTF skeletal animations), `bakeRacerStrideFrames` bakes an 8-frame
 * periodic stride cycle (`HYBRID_STRIDE_FRAMES = 8`) from a single `Avatar` instance
 * so native Metal can swap GPU-resident frame IDs at ~11 Hz with legs and arms pumping.
 */
import * as THREE from "three";
import type { AvatarRecipe } from "@fitness-battle/shared";
import { Avatar } from "./shared/avatar.js";
import { LOOK, makeUniforms, paint } from "./shared/look.js";
import { recipeToLook } from "./racer-avatar";
import type { Mode } from "./wardrobe";

export const HYBRID_STRIDE_FRAMES = 16;
export const HYBRID_RMESH_RUN_FRAMES = 8;
export const RMESH_MAGIC = 0x48534d52; // "RMSH" little-endian

export interface BakeGlbOptions {
  mode?: Mode;
  /** Stride phase [0..1) for running pose; 0.14 is a dynamic mid-stride pose. */
  phase?: number;
  detail?: "near" | "group" | "far";
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function pad4(n: number): number {
  return (n + 3) & ~3;
}

interface SampledAvatarMesh {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint16Array | Uint32Array;
  vertCount: number;
}

function samplePosedAvatar(
  avatar: Avatar,
  palette: THREE.Color[],
  phase: number,
  time = 0.4,
): SampledAvatarMesh {
  avatar.pose({
    time,
    dist: phase * 1.4,
    phase,
    look: 0,
    lean: 0,
    steer: 0,
    sway: 0,
    crank: phase * Math.PI * 2,
  });
  avatar.mount.updateMatrixWorld(true);

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const skinnedPos = new THREE.Vector3();
  const skinnedNor = new THREE.Vector3();
  const boneMat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();

  avatar.mount.traverse((obj) => {
    if (!obj.visible || !(obj instanceof THREE.Mesh)) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute("position");
    const norAttr = geom.getAttribute("normal");
    const palAttr = geom.getAttribute("pal");
    const cutAttr = geom.getAttribute("cuts");
    const aoAttr = geom.getAttribute("ao");
    const idxAttr = geom.getIndex();
    if (!posAttr || !norAttr || !idxAttr) return;

    const isSkinned = obj instanceof THREE.SkinnedMesh && obj.skeleton;
    if (isSkinned) {
      obj.skeleton.update();
    }
    const worldMat = obj.matrixWorld;
    const worldNormalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
    const siAttr = isSkinned ? geom.getAttribute("skinIndex") : null;
    const swAttr = isSkinned ? geom.getAttribute("skinWeight") : null;

    const baseVertex = positions.length / 3;
    const count = posAttr.count;

    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(posAttr, i);
      n.fromBufferAttribute(norAttr, i);

      if (isSkinned && siAttr && swAttr) {
        skinnedPos.set(0, 0, 0);
        skinnedNor.set(0, 0, 0);
        const bones = obj.skeleton.bones;
        const invs = obj.skeleton.boneInverses;
        const bind = obj.bindMatrix;
        const bindInv = obj.bindMatrixInverse;
        const vBind = v.clone().applyMatrix4(bind);

        for (let k = 0; k < 4; k++) {
          const w = swAttr.getComponent(i, k);
          if (w <= 0) continue;
          const bIdx = siAttr.getComponent(i, k);
          const bone = bones[bIdx];
          const inv = invs[bIdx];
          if (!bone || !inv) continue;
          boneMat.multiplyMatrices(bone.matrixWorld, inv);
          skinnedPos.addScaledVector(vBind.clone().applyMatrix4(boneMat), w);
          normalMat.getNormalMatrix(boneMat);
          skinnedNor.addScaledVector(n.clone().applyMatrix3(normalMat), w);
        }
        skinnedPos.applyMatrix4(bindInv).applyMatrix4(worldMat);
        skinnedNor.normalize();
      } else {
        skinnedPos.copy(v).applyMatrix4(worldMat);
        skinnedNor.copy(n).applyMatrix3(worldNormalMat).normalize();
      }

      positions.push(skinnedPos.x, skinnedPos.y, skinnedPos.z);
      normals.push(skinnedNor.x, skinnedNor.y, skinnedNor.z);

      // Evaluate look.js palette + seam cut + baked AO into linear COLOR_0.
      let r = 0.85;
      let g = 0.85;
      let b = 0.85;
      if (palAttr) {
        const px = palAttr.getX(i);
        const py = palAttr.getY(i);
        const cx = cutAttr ? cutAttr.getX(i) : -1;
        const cy = cutAttr ? cutAttr.getY(i) : 0;
        const cz = cutAttr ? cutAttr.getZ(i) : 0;
        const cw = cutAttr ? cutAttr.getW(i) : 0;

        let cA: THREE.Color;
        let cB: THREE.Color;
        let t = 0;
        if (px < -0.5) {
          const inBand = cw >= 0.47 && cw <= 0.58 && cy <= 0;
          cA = palette[2]!;
          cB = palette[1]!;
          t = inBand ? 1 : 0;
        } else {
          const aIdx = Math.max(0, Math.min(palette.length - 1, Math.round(px)));
          const bIdx = Math.max(0, Math.min(palette.length - 1, Math.round(py)));
          cA = palette[aIdx]!;
          cB = palette[bIdx]!;
          t = cx >= 0 ? 1 : 0;
          if (cw > 0 && Math.abs(cy) <= cw && cz >= 0) t = 1;
        }
        r = cA.r + (cB.r - cA.r) * t;
        g = cA.g + (cB.g - cA.g) * t;
        b = cA.b + (cB.b - cA.b) * t;
      }

      const rawAo = aoAttr ? aoAttr.getX(i) : 1;
      const shade = 1 + (clamp01(rawAo) - 1) * LOOK.ao;
      const deepDark = rawAo < 0 ? 1 - 0.62 * clamp01(-rawAo) : 1;
      const mul = (0.45 + 0.55 * shade) * deepDark;
      const exp = 1 + 0.55 * (1 - shade);
      const lr = clamp01(Math.pow(clamp01(r), exp) * mul);
      const lg = clamp01(Math.pow(clamp01(g), exp) * mul);
      const lb = clamp01(Math.pow(clamp01(b), exp) * mul);
      colors.push(
        Math.round((Number.isFinite(lr) ? lr : srgbToLinear(0.8)) * 255),
        Math.round((Number.isFinite(lg) ? lg : srgbToLinear(0.8)) * 255),
        Math.round((Number.isFinite(lb) ? lb : srgbToLinear(0.8)) * 255),
        255,
      );
    }

    const flipWinding = worldMat.determinant() < 0;
    for (let i = 0; i < idxAttr.count; i += 3) {
      const a = baseVertex + idxAttr.getX(i);
      const b = baseVertex + idxAttr.getX(i + 1);
      const c = baseVertex + idxAttr.getX(i + 2);
      if (flipWinding) {
        indices.push(a, c, b);
      } else {
        indices.push(a, b, c);
      }
    }
  });

  const vertCount = positions.length / 3;
  const posArr = new Float32Array(positions);
  const norArr = new Float32Array(normals);
  const colArr = new Uint8Array(colors);
  const useUint32 = vertCount > 65535;
  const idxArr = useUint32 ? new Uint32Array(indices) : new Uint16Array(indices);
  return { positions: posArr, normals: norArr, colors: colArr, indices: idxArr, vertCount };
}

function encodePosedAvatarToGlb(
  avatar: Avatar,
  palette: THREE.Color[],
  phase: number,
): Uint8Array {
  const { positions: posArr, normals: norArr, colors: colArr, indices: idxArr, vertCount } =
    samplePosedAvatar(avatar, palette, phase);
  const useUint32 = idxArr instanceof Uint32Array;

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posArr.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const val = posArr[i + k]!;
      if (val < min[k]!) min[k] = val;
      if (val > max[k]!) max[k] = val;
    }
  }
  if (!Number.isFinite(min[0])) {
    min[0] = min[1] = min[2] = 0;
    max[0] = max[1] = max[2] = 0;
  }

  const posBytes = posArr.byteLength;
  const norBytes = norArr.byteLength;
  const colBytes = colArr.byteLength;
  const idxBytes = idxArr.byteLength;

  const offPos = 0;
  const offNor = pad4(offPos + posBytes);
  const offCol = pad4(offNor + norBytes);
  const offIdx = pad4(offCol + colBytes);
  const binLen = pad4(offIdx + idxBytes);

  const bin = new Uint8Array(binLen);
  bin.set(new Uint8Array(posArr.buffer), offPos);
  bin.set(new Uint8Array(norArr.buffer), offNor);
  bin.set(colArr, offCol);
  bin.set(new Uint8Array(idxArr.buffer), offIdx);

  const gltf = {
    asset: { version: "2.0", generator: "overtaek-racer-baker" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "racer" }],
    materials: [
      {
        name: "racer-mat",
        alphaMode: "OPAQUE",
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.05,
          roughnessFactor: 0.78,
        },
        doubleSided: true,
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: offPos, byteLength: posBytes, target: 34962 },
      { buffer: 0, byteOffset: offNor, byteLength: norBytes, target: 34962 },
      { buffer: 0, byteOffset: offCol, byteLength: colBytes, target: 34962 },
      { buffer: 0, byteOffset: offIdx, byteLength: idxBytes, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertCount, type: "VEC3", min, max },
      { bufferView: 1, componentType: 5126, count: vertCount, type: "VEC3" },
      {
        bufferView: 2,
        componentType: 5121,
        normalized: true,
        count: vertCount,
        type: "VEC4",
      },
      {
        bufferView: 3,
        componentType: useUint32 ? 5125 : 5123,
        count: idxArr.length,
        type: "SCALAR",
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLen = pad4(jsonRaw.byteLength);
  const totalLen = 12 + 8 + jsonLen + 8 + binLen;

  const glb = new Uint8Array(totalLen);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, jsonLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonRaw, 20);
  glb.fill(0x20, 20 + jsonRaw.byteLength, 20 + jsonLen);
  const binChunkAt = 20 + jsonLen;
  view.setUint32(binChunkAt, binLen, true);
  view.setUint32(binChunkAt + 4, 0x004e4942, true);
  glb.set(bin, binChunkAt + 8);

  return glb;
}

/**
 * Evaluates a single posed `Avatar` mesh (+ optional vehicle meshes for ride/drive)
 * into one merged, vertex-colored glTF 2.0 binary (.glb) buffer.
 */
export function bakeRacerGlb(
  recipe: AvatarRecipe,
  options: BakeGlbOptions = {},
): Uint8Array {
  const mode = options.mode ?? "run";
  const phase = options.phase ?? 0.14;
  const detail = options.detail ?? "far";

  const look = recipeToLook(recipe);
  const uniforms = makeUniforms();
  paint(uniforms, look);
  const palette: THREE.Color[] = uniforms.uPal.value;

  const avatar = new Avatar(look);
  avatar.detail = detail;
  avatar.seed = 0;
  avatar.set(look, mode);
  try {
    return encodePosedAvatarToGlb(avatar, palette, phase);
  } finally {
    avatar.mat.dispose();
  }
}

/**
 * Bakes a full periodic stride cycle (`frameCount` evenly spaced poses across `[0, 1)`)
 * reusing one `Avatar` instance so native Mapbox `<ModelLayer>` can animate limbs smoothly.
 */
export function bakeRacerStrideFrames(
  recipe: AvatarRecipe,
  options: Omit<BakeGlbOptions, "phase"> & { frameCount?: number } = {},
): Uint8Array[] {
  const mode = options.mode ?? "run";
  const detail = options.detail ?? "far";
  const frameCount = Math.max(1, Math.floor(options.frameCount ?? HYBRID_STRIDE_FRAMES));

  const look = recipeToLook(recipe);
  const uniforms = makeUniforms();
  paint(uniforms, look);
  const palette: THREE.Color[] = uniforms.uPal.value;

  const avatar = new Avatar(look);
  avatar.detail = detail;
  avatar.seed = 0;
  avatar.set(look, mode);
  try {
    const frames: Uint8Array[] = [];
    for (let f = 0; f < frameCount; f++) {
      frames.push(encodePosedAvatarToGlb(avatar, palette, f / frameCount));
    }
    return frames;
  } finally {
    avatar.mat.dispose();
  }
}

/**
 * Bakes a compact binary morph-target pack (`.rmesh`) for native Metal `CustomLayerHost`:
 * - 16-byte header: `[RMESH_MAGIC, vertexCount, indexCount, runFrameCount]` (u32 LE)
 * - Static `Uint16` triangle indices (4-byte aligned)
 * - Static `Uint8` RGBA linear vertex colors (`vertexCount * 4`)
 * - `(1 + runFrameCount)` vertex frames: frame 0 is calm `stand`, frames `1..F` are
 *   evenly spaced `run` stride keyframes (`[px, py, pz, nx, ny, nz]` float32 per vertex).
 */
export function bakeRacerRmesh(
  recipe: AvatarRecipe,
  options: { runFrameCount?: number; detail?: "near" | "group" | "far" } = {},
): Uint8Array {
  const runFrameCount = Math.max(1, Math.floor(options.runFrameCount ?? HYBRID_RMESH_RUN_FRAMES));
  const detail = options.detail ?? "far";

  const look = recipeToLook(recipe);
  const uniforms = makeUniforms();
  paint(uniforms, look);
  const palette: THREE.Color[] = uniforms.uPal.value;

  const avatar = new Avatar(look);
  avatar.detail = detail;
  avatar.seed = 0;

  try {
    // Keep the running outfit/geometry consistent across stand & run so vertices morph 1:1.
    avatar.set(look, "run");
    avatar.mode = "stand";
    const stand = samplePosedAvatar(avatar, palette, 0, 0);
    if (stand.vertCount > 65535) {
      throw new Error(`bakeRacerRmesh: vertexCount ${stand.vertCount} exceeds Uint16 limit`);
    }

    avatar.mode = "run";
    const runFrames: SampledAvatarMesh[] = [];
    for (let f = 0; f < runFrameCount; f++) {
      const frame = samplePosedAvatar(avatar, palette, f / runFrameCount, 0.4);
      if (frame.vertCount !== stand.vertCount || frame.indices.length !== stand.indices.length) {
        throw new Error(
          `bakeRacerRmesh: topology mismatch between stand (${stand.vertCount}v) and run[${f}] (${frame.vertCount}v)`,
        );
      }
      runFrames.push(frame);
    }

    const vertCount = stand.vertCount;
    const idxCount = stand.indices.length;
    const totalFrames = 1 + runFrameCount;

    const headerBytes = 16;
    const idxBytes = pad4(idxCount * 2);
    const colBytes = pad4(vertCount * 4);
    const frameFloats = vertCount * 6;
    const frameBytes = frameFloats * 4;
    const totalBytes = headerBytes + idxBytes + colBytes + totalFrames * frameBytes;

    const out = new Uint8Array(totalBytes);
    const view = new DataView(out.buffer);
    view.setUint32(0, RMESH_MAGIC, true);
    view.setUint32(4, vertCount, true);
    view.setUint32(8, idxCount, true);
    view.setUint32(12, runFrameCount, true);

    const idxU16 = new Uint16Array(out.buffer, headerBytes, idxCount);
    idxU16.set(stand.indices);

    out.set(stand.colors, headerBytes + idxBytes);

    const allFrames = [stand, ...runFrames];
    let offset = headerBytes + idxBytes + colBytes;
    for (const frame of allFrames) {
      const dst = new Float32Array(out.buffer, offset, frameFloats);
      const pos = frame.positions;
      const nor = frame.normals;
      for (let i = 0; i < vertCount; i++) {
        const s = i * 3;
        const d = i * 6;
        dst[d] = pos[s]!;
        dst[d + 1] = pos[s + 1]!;
        dst[d + 2] = pos[s + 2]!;
        dst[d + 3] = nor[s]!;
        dst[d + 4] = nor[s + 1]!;
        dst[d + 5] = nor[s + 2]!;
      }
      offset += frameBytes;
    }

    return out;
  } finally {
    avatar.mat.dispose();
  }
}

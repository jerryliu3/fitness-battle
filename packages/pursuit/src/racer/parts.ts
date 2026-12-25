// Reads the parts file made by tools/bring-over.mjs. A part is only unpacked the first time somebody wears it.
import * as THREE from 'three';

type Level = { at: number; v: number; i: number; skin: 0 | 1; lo: number[]; size: number[] };
export type Kit = { names: true | undefined; p: Float32Array; n: Float32Array; pal: Float32Array; cut: Float32Array; ao: Float32Array; si: Uint16Array; sw: Float32Array; i: Uint16Array };
export type Part = { near: Kit; group: Kit; far: Kit };
export type Node = { name: string; at: number[]; turn: number[]; data: Record<string, number>; part?: number; casts?: boolean; catches?: boolean; kids: Node[] };
export type Build = { wide: number; eyes: number[][]; parts: Record<string, number>; vehicles: Record<'ride' | 'drive', Node> };

const pad = (n: number) => Math.ceil(n / 4) * 4;

export class PartsFile {
  readonly builds: Record<string, Build>;
  private list: { near: Level; group: Level; far: Level }[];
  private base: number;
  private made: Part[] = [];

  constructor(private bytes: Uint8Array) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    let text = ''; for (let q = 4; q < 4 + size; q += 4096) text += String.fromCharCode(...bytes.subarray(q, Math.min(q + 4096, 4 + size)));
    const head = JSON.parse(text); this.builds = head.builds; this.list = head.parts; this.base = 4 + size;
  }

  part(id: number): Part {
    // Each version is unpacked when it is asked for, so a line-up never pays for the close-up shapes.
    return (this.made[id] ??= (() => {
      const { near, group, far } = this.list[id], self = this, out: Partial<Part> = {};
      return { get near() { return (out.near ??= self.open(near)); }, get group() { return (out.group ??= self.open(group)); }, get far() { return (out.far ??= self.open(far)); } } as Part;
    })());
  }

  private open({ at, v, i, skin, lo, size }: Level): Kit {
    let o = this.bytes.byteOffset + this.base + at; const buf = this.bytes.buffer, real = THREE.DataUtils.fromHalfFloat;
    const next = <T>(T: { new (b: ArrayBufferLike, o: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number) => { const a = new T(buf, o, n); o += pad(n * T.BYTES_PER_ELEMENT); return a; };
    const P = next(Uint16Array, v * 3), N = next(Int16Array, v * 3), C = next(Uint16Array, v * 4), A = next(Uint16Array, v), I = next(Uint16Array, i), L = next(Int8Array, v * 2);
    const p = new Float32Array(v * 3), n = new Float32Array(v * 3), cut = new Float32Array(v * 4), ao = new Float32Array(v);
    for (let q = 0; q < v * 3; q++) { const e = q % 3; p[q] = lo[e] + (P[q] / 65535) * size[e]; n[q] = N[q] / 32767; }
    for (let q = 0; q < v * 4; q++) cut[q] = real(C[q]);
    for (let q = 0; q < v; q++) ao[q] = real(A[q]);
    const si = new Uint16Array(skin ? v * 4 : 0), sw = new Float32Array(skin ? v * 4 : 0);
    if (skin) { si.set(next(Uint8Array, v * 4)); const W = next(Uint8Array, v * 4); for (let q = 0; q < v * 4; q++) sw[q] = W[q] / 255; }
    return { names: skin ? true : undefined, p, n, pal: Float32Array.from(L), cut, ao, si, sw, i: I };
  }
}

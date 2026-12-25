import type * as THREE from "three";
import type { Look } from "../wardrobe";

export const LOOK: {
  shade: string;
  rough: number;
  rim: number;
  rimPow: number;
  env: number;
  key: number;
  fill: number;
  ao: number;
  keyColor: string;
  skyFill: string;
  groundFill: string;
};

export interface LookUniforms {
  uPal: { value: THREE.Color[] };
  uRough: { value: Float32Array };
  uRim: { value: THREE.Color };
}

export function makeUniforms(): LookUniforms;
export function paint(uniforms: LookUniforms, spec: Look): void;
export function makeMaterial(uniforms: LookUniforms): THREE.MeshStandardMaterial;

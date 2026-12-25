import type * as THREE from "three";
import type { Kit } from "../parts";

export const SLOT: Record<string, number>;
export function join(parts: Kit[]): THREE.BufferGeometry & { levels?: unknown };

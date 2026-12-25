import type * as THREE from "three";
export function rideBike(group: THREE.Object3D, fit: Record<string, unknown>): (state: unknown) => THREE.Object3D | void;
export function driveKart(group: THREE.Object3D): (state: unknown) => THREE.Object3D | void;

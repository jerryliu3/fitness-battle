declare module "./shared/avatar.js" {
  import type * as THREE from "three";
  import type { Look, Mode } from "./wardrobe";

  export const LEG: number;

  export interface RacerPoseState {
    time: number;
    dist: number;
    phase: number;
    look: number;
    lean: number;
    steer?: number;
    sway?: number;
    surge?: number;
    crank?: number;
    throttle?: number;
    wheelTurn?: number;
    pitch?: number;
    shake?: number;
  }

  export interface RacerFrame {
    top: number;
    cz: number;
    half: number;
    side: number;
    head: number;
    scale: number;
  }

  export class Avatar {
    mount: THREE.Group;
    leaner: THREE.Group;
    mat: THREE.MeshStandardMaterial;
    detail: "near" | "group";
    seed: number;
    wave: number;
    tris: number;
    spec: Look;
    mode: Mode;
    now: {
      w: { body: { d: { head: number }; bind: Record<string, number[]> } };
      rig: { P: Record<string, THREE.Vector3> };
      scale: number;
    };
    constructor(spec: Look);
    recolour(): void;
    prepare(mode: Mode): Generator<void, void, unknown>;
    set(spec: Look, mode: Mode): this;
    pose(st: RacerPoseState): void;
    frame(): RacerFrame;
  }
}

declare module "./shared/gait.js" {
  export const STRIDE: number;
}

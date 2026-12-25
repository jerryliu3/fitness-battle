import type { AvatarRecipe } from "@fitness-battle/shared";
import * as THREE from "three";
import { Avatar, LEG } from "./shared/avatar.js";
import { STRIDE } from "./shared/gait.js";
import type { Look, Mode } from "./wardrobe";

export interface RacerAvatarHandle {
  group: THREE.Group;
  avatar: Avatar;
  pose: (distance: number, time?: number, speed?: number) => void;
  setRecipe: (recipe: AvatarRecipe, mode?: Mode) => void;
  setGhost: (ghost: boolean) => void;
  dispose: () => void;
}

const CYCLE = STRIDE * LEG;

export function recipeToLook(recipe: AvatarRecipe, name = ""): Look {
  return {
    name,
    build: recipe.build,
    hair: recipe.hair,
    cap: recipe.cap,
    glasses: recipe.glasses,
    top: recipe.top,
    bottom: recipe.bottom,
    colors: { ...recipe.colors },
  };
}

/**
 * Wraps the pre-baked 3D racer Avatar in a small handle matching LivePursuit's
 * distance-driven runner lifecycle.
 */
export function createRacerAvatar(
  recipe: AvatarRecipe,
  index: number,
  options: { mode?: Mode; detail?: "near" | "group" | "far"; ghost?: boolean } = {},
): RacerAvatarHandle {
  const mode = options.mode ?? "run";
  const avatar = new Avatar(recipeToLook(recipe));
  avatar.detail = options.detail ?? "group";
  avatar.seed = (index * 1.73) % 9;
  avatar.set(recipeToLook(recipe), mode);

  // Match LivePursuit scale (approx 1.85 units tall).
  avatar.mount.scale.setScalar(1.18);

  if (options.ghost) {
    avatar.mat.transparent = true;
    avatar.mat.opacity = 0.34;
    avatar.mat.depthWrite = false;
    avatar.mount.traverse((o: THREE.Object3D) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
  }

  return {
    group: avatar.mount,
    avatar,
    pose(distance: number, time = 0) {
      const dist = distance * 2.2;
      const phase = ((dist / CYCLE) % 1 + 1) % 1;
      avatar.pose({
        time,
        dist,
        phase,
        look: 0,
        lean: 0,
        steer: 0,
        sway: 0,
        crank: (time * 88 * Math.PI * 2) / 60,
      });
    },
    setRecipe(next: AvatarRecipe, nextMode = mode) {
      avatar.set(recipeToLook(next), nextMode);
    },
    setGhost(ghost: boolean) {
      avatar.mat.transparent = ghost;
      avatar.mat.opacity = ghost ? 0.34 : 1;
      avatar.mat.depthWrite = !ghost;
      avatar.mat.needsUpdate = true;
    },
    dispose() {
      avatar.mount.traverse((o: THREE.Object3D) => {
        if (o instanceof THREE.Mesh && o.geometry) {
          o.geometry.dispose();
        }
      });
      avatar.mat.dispose();
    },
  };
}

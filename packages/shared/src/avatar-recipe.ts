/**
 * Versioned 3D racer avatar recipe matching the pre-baked parts bundle
 * (packages/pursuit/src/racer / apps/web/public/avatar/parts.bin).
 * Cosmetic only; never affects distance or standings.
 */

export const AVATAR_BUILDS = ["regular", "broad"] as const;
export type AvatarBuildId = (typeof AVATAR_BUILDS)[number];

export const AVATAR_HAIRS = ["short", "crop", "tail", "long"] as const;
export type AvatarHairId = (typeof AVATAR_HAIRS)[number];

export const AVATAR_TOPS = ["tee", "long", "jacket"] as const;
export type AvatarTopId = (typeof AVATAR_TOPS)[number];

export const AVATAR_BOTTOMS = ["shorts", "tights", "joggers"] as const;
export type AvatarBottomId = (typeof AVATAR_BOTTOMS)[number];

export const AVATAR_SKIN_SWATCHES = [
  ["Light", "#f6d3bb"],
  ["Peach", "#e3a981"],
  ["Tan", "#c68a5e"],
  ["Bronze", "#9a6442"],
  ["Brown", "#74472f"],
  ["Deep", "#4c2d20"],
] as const;

export const AVATAR_HAIR_SWATCHES = [
  ["Black", "#2b2326"],
  ["Dark brown", "#4a2f24"],
  ["Brown", "#7f4424"],
  ["Ginger", "#b4552d"],
  ["Blonde", "#d9a45b"],
] as const;

export const AVATAR_CLOTH_SWATCHES = [
  ["White", "#ffffff"],
  ["Sun", "#ffc21f"],
  ["Coral", "#ff5d4a"],
  ["Lilac", "#b79bff"],
  ["Cobalt", "#2459e0"],
  ["Forest", "#1f6b4a"],
  ["Navy", "#26295c"],
] as const;

export interface AvatarRecipeColors {
  skin: string;
  hair: string;
  kit: string;
  kit2: string;
  shoe: string;
}

export interface AvatarRecipe {
  schema: 1;
  build: AvatarBuildId;
  hair: AvatarHairId;
  cap: boolean;
  glasses: boolean;
  top: AvatarTopId;
  bottom: AvatarBottomId;
  colors: AvatarRecipeColors;
}

export const DEFAULT_AVATAR_RECIPE: AvatarRecipe = {
  schema: 1,
  build: "regular",
  hair: "short",
  cap: false,
  glasses: false,
  top: "tee",
  bottom: "shorts",
  colors: {
    skin: "#c68a5e",
    hair: "#2b2326",
    kit: "#ffc21f",
    kit2: "#26295c",
    shoe: "#ffffff",
  },
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const BUILD_SET = new Set<string>(AVATAR_BUILDS);
const HAIR_SET = new Set<string>(AVATAR_HAIRS);
const TOP_SET = new Set<string>(AVATAR_TOPS);
const BOTTOM_SET = new Set<string>(AVATAR_BOTTOMS);

function validHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR.test(value)
    ? value.toLowerCase()
    : fallback;
}

/** Validate and normalize an untrusted recipe payload; returns null if clearly malformed. */
export function parseAvatarRecipe(input: unknown): AvatarRecipe | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  if (r.schema !== undefined && r.schema !== 1) return null;
  if (typeof r.build !== "string" || !BUILD_SET.has(r.build)) return null;
  if (typeof r.hair !== "string" || !HAIR_SET.has(r.hair)) return null;
  if (typeof r.top !== "string" || !TOP_SET.has(r.top)) return null;
  if (typeof r.bottom !== "string" || !BOTTOM_SET.has(r.bottom)) return null;
  const colors = r.colors;
  if (!colors || typeof colors !== "object") return null;
  const c = colors as Record<string, unknown>;
  if (
    typeof c.skin !== "string" || !HEX_COLOR.test(c.skin) ||
    typeof c.hair !== "string" || !HEX_COLOR.test(c.hair) ||
    typeof c.kit !== "string" || !HEX_COLOR.test(c.kit) ||
    typeof c.kit2 !== "string" || !HEX_COLOR.test(c.kit2) ||
    typeof c.shoe !== "string" || !HEX_COLOR.test(c.shoe)
  ) {
    return null;
  }
  return {
    schema: 1,
    build: r.build as AvatarBuildId,
    hair: r.hair as AvatarHairId,
    cap: Boolean(r.cap),
    glasses: Boolean(r.glasses),
    top: r.top as AvatarTopId,
    bottom: r.bottom as AvatarBottomId,
    colors: {
      skin: validHex(c.skin, DEFAULT_AVATAR_RECIPE.colors.skin),
      hair: validHex(c.hair, DEFAULT_AVATAR_RECIPE.colors.hair),
      kit: validHex(c.kit, DEFAULT_AVATAR_RECIPE.colors.kit),
      kit2: validHex(c.kit2, DEFAULT_AVATAR_RECIPE.colors.kit2),
      shoe: validHex(c.shoe, DEFAULT_AVATAR_RECIPE.colors.shoe),
    },
  };
}

/** Stable fallback recipe for runners who haven't customized their 3D avatar yet. */
export function avatarRecipeForIndex(index: number): AvatarRecipe {
  const presets: AvatarRecipe[] = [
    { schema: 1, build: "regular", hair: "tail", cap: false, glasses: false, top: "tee", bottom: "shorts", colors: { skin: "#c68a5e", hair: "#4a2f24", kit: "#ffc21f", kit2: "#26295c", shoe: "#ffffff" } },
    { schema: 1, build: "broad", hair: "short", cap: false, glasses: false, top: "jacket", bottom: "joggers", colors: { skin: "#f6d3bb", hair: "#b4552d", kit: "#1f6b4a", kit2: "#26295c", shoe: "#ffffff" } },
    { schema: 1, build: "regular", hair: "long", cap: false, glasses: false, top: "tee", bottom: "tights", colors: { skin: "#74472f", hair: "#2b2326", kit: "#ff5d4a", kit2: "#26295c", shoe: "#b79bff" } },
    { schema: 1, build: "regular", hair: "crop", cap: true, glasses: false, top: "long", bottom: "joggers", colors: { skin: "#9a6442", hair: "#2b2326", kit: "#ffffff", kit2: "#2459e0", shoe: "#ff5d4a" } },
    { schema: 1, build: "broad", hair: "crop", cap: false, glasses: true, top: "tee", bottom: "shorts", colors: { skin: "#4c2d20", hair: "#2b2326", kit: "#b79bff", kit2: "#26295c", shoe: "#ffc21f" } },
    { schema: 1, build: "regular", hair: "tail", cap: false, glasses: false, top: "jacket", bottom: "tights", colors: { skin: "#e3a981", hair: "#2b2326", kit: "#2459e0", kit2: "#26295c", shoe: "#ffffff" } },
  ];
  return presets[Math.abs(Math.floor(index)) % presets.length]!;
}

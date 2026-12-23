import { describe, expect, it } from "vitest";
import {
  DEFAULT_AVATAR_RECIPE,
  avatarRecipeForIndex,
  parseAvatarRecipe,
} from "./avatar-recipe";

describe("avatarRecipe", () => {
  it("accepts and normalizes valid recipes", () => {
    const parsed = parseAvatarRecipe({
      ...DEFAULT_AVATAR_RECIPE,
      colors: { ...DEFAULT_AVATAR_RECIPE.colors, kit: "#FFC21F" },
    });
    expect(parsed).toEqual(DEFAULT_AVATAR_RECIPE);
  });

  it("rejects malformed recipes", () => {
    expect(parseAvatarRecipe(null)).toBeNull();
    expect(parseAvatarRecipe({ ...DEFAULT_AVATAR_RECIPE, schema: 2 })).toBeNull();
    expect(parseAvatarRecipe({ ...DEFAULT_AVATAR_RECIPE, build: "giant" })).toBeNull();
    expect(
      parseAvatarRecipe({
        ...DEFAULT_AVATAR_RECIPE,
        colors: { ...DEFAULT_AVATAR_RECIPE.colors, kit: "red" },
      }),
    ).toBeNull();
  });

  it("returns deterministic fallback presets", () => {
    expect(avatarRecipeForIndex(0)).toEqual(avatarRecipeForIndex(6));
    expect(parseAvatarRecipe(avatarRecipeForIndex(3))).not.toBeNull();
  });
});

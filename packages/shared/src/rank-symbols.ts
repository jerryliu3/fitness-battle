/** Visual identities only. Score bands/eligibility remain in compete/ranks.ts. */
export const RANK_SYMBOLS = [
  { id: "beginner", name: "Beginner" },
  { id: "rookie", name: "Rookie" },
  { id: "active", name: "Active" },
  { id: "challenger", name: "Challenger" },
  { id: "athlete", name: "Athlete" },
  { id: "elite", name: "Elite" },
  { id: "master", name: "Master" },
  { id: "olympian", name: "Olympian" },
  { id: "champion", name: "Champion" },
] as const;

export type RankSymbolId = (typeof RANK_SYMBOLS)[number]["id"];
export type RankSymbolVariant = "badge" | "frame";

/** Both variants share this exact portrait aperture, in logical 160×160 canvas units. */
export const RANK_SYMBOL_GEOMETRY = {
  size: 160,
  portrait: { x: 38, y: 40, size: 84 },
} as const;


export interface RankMaterialPalette {
  /** Card face gradient stops (light, mid, deep). */
  surface: string;
  mid: string;
  deep: string;
  /** Shield rim and 3D slab edge. */
  rim: string;
  edge: string;
  /** Subtle light row background & border for rank lists ("How scoring works"). */
  rowTint: string;
  rowBorder: string;
}

/** Single source of truth for rank colors shared by the Athlete Crest and rank list rows. */
export const RANK_MATERIALS: Record<RankSymbolId, RankMaterialPalette> = {
  beginner: { surface: "#ede5d1", mid: "#f9f4e8", deep: "#dcd0b5", rim: "#c4b082", edge: "#b09b6d", rowTint: "#f8f5ed", rowBorder: "#e4dbc6" },
  rookie: { surface: "#d9976d", mid: "#ecb996", deep: "#b36b45", rim: "#8f4d2b", edge: "#7d4326", rowTint: "#faf0e8", rowBorder: "#e8cdb8" },
  active: { surface: "#d4dce2", mid: "#f4f7f9", deep: "#aab5be", rim: "#3e8f8c", edge: "#347775", rowTint: "#eef5f5", rowBorder: "#c5dcdb" },
  challenger: { surface: "#ebbfb0", mid: "#f9dfd5", deep: "#d59a87", rim: "#2a7858", edge: "#236349", rowTint: "#f7efec", rowBorder: "#d9e3dd" },
  athlete: { surface: "#e4c166", mid: "#f7e5a8", deep: "#c19638", rim: "#9f751d", edge: "#876318", rowTint: "#fbf6e6", rowBorder: "#ead9a6" },
  elite: { surface: "#1f408f", mid: "#305ab8", deep: "#13265a", rim: "#d4a945", edge: "#a67f28", rowTint: "#edf1fa", rowBorder: "#c6d1ea" },
  master: { surface: "#9a1d28", mid: "#c22e3a", deep: "#661019", rim: "#cfa348", edge: "#9d7728", rowTint: "#f8ecee", rowBorder: "#e5c6cb" },
  olympian: { surface: "#232429", mid: "#383940", deep: "#111216", rim: "#dab04a", edge: "#a68024", rowTint: "#f1f1f2", rowBorder: "#d6d3cb" },
  champion: { surface: "#f2edfb", mid: "#fdfcff", deep: "#e3edf7", rim: "#cfa446", edge: "#b38e3d", rowTint: "#f6f3fc", rowBorder: "#e2d6b6" },
};

import { portraitArt } from "./portrait-art";
import { SPORTS, type SportId } from "./compete/sports";

const tones = ["#ffe1c9", "#efbf96", "#d99b68", "#b77650", "#925837", "#71412f", "#502e26", "#40251f"];
const gradients = [
  ["#fff4a4", "#efc530"], ["#adf7f4", "#3884cb"], ["#e1f799", "#319982"],
  ["#e2cbff", "#7164cc"], ["#ffcfbd", "#da5081"], ["#e7ebe9", "#69849b"],
];

const activities = [...SPORTS, { id: "recovery", name: "Recovery" }];

/** Vector viewBox size; character layers are 256×256 PNG with alpha. */
export const PORTRAIT_VIEW_SIZE = 256;
/** Raster export / upload resolution (SVG width scales the embedded art cleanly). */
export const PORTRAIT_EXPORT_SIZE = 1024;

export const portraitGroups = [
  { field: "face", label: "Gender", options: ["Male", "Female"] },
  { field: "tone", label: "Skin tone", options: ["Porcelain", "Sand", "Honey", "Caramel", "Chestnut", "Umber", "Espresso", "Ebony"] },
  { field: "activity", label: "Style", options: ["Cap", "Helmet", "Jacket", "Headphones", "Crew neck"] },
  { field: "color", label: "Background", options: ["Yellow", "Glacier", "Grove", "Iris", "Rose", "Slate"] },
] as const;

export type Portrait = Record<typeof portraitGroups[number]["field"], number>;

const portraitRanges = { face: 2, tone: 8, activity: 5, color: 6 } as const;

export function parsePortrait(value: unknown): Portrait | undefined {
  if (!value || typeof value !== "object") return undefined;
  const p = value as Partial<Portrait>;
  if (
    typeof p.face === "number" && Number.isInteger(p.face) && p.face >= 0 && p.face < portraitRanges.face &&
    typeof p.tone === "number" && Number.isInteger(p.tone) && p.tone >= 0 && p.tone < portraitRanges.tone &&
    typeof p.activity === "number" && Number.isInteger(p.activity) && p.activity >= 0 && p.activity < portraitRanges.activity &&
    typeof p.color === "number" && Number.isInteger(p.color) && p.color >= 0 && p.color < portraitRanges.color
  ) {
    return { face: p.face, tone: p.tone, activity: p.activity, color: p.color };
  }
  return undefined;
}

/** Recover vector picker settings from a preset avatar URL, when present. */
export function portraitFromAvatarUrl(avatarUrl: string | null | undefined): Portrait | undefined {
  if (!avatarUrl) return undefined;
  const match = avatarUrl.match(/presets\/v1\/(\d+)-(\d+)-(\d+)-(\d+)(?:\.jpg)?(?:\?|$|#)/i)
    ?? avatarUrl.match(/presets\/v1\/(\d+)-(\d+)-(\d+)-(\d+)(?:\.jpg)?$/i);
  if (!match) return undefined;
  return parsePortrait({
    face: Number(match[1]),
    activity: Number(match[2]),
    tone: Number(match[3]),
    color: Number(match[4]),
  });
}

export function portraitForAvatarEditor(state: {
  avatarUrl?: string | null;
  avatarPortrait?: Portrait | null;
  primary?: SportId | null;
}): Portrait {
  return (
    parsePortrait(state.avatarPortrait) ??
    portraitFromAvatarUrl(state.avatarUrl) ??
    initialPortrait(state.primary)
  );
}

export function portraitSwatch(field: keyof Portrait, index: number) {
  if (field === "color") return gradients[index];
  if (field === "tone") return [tones[index]!];
}

export function initialPortrait(sport?: SportId | null): Portrait {
  const activity = activities.findIndex(item => item.id === sport);
  return { face: 0, tone: 2, activity: Math.max(0, activity), color: 0 };
}

export function portraitImage({ face, activity, tone }: Portrait) {
  return `data:image/png;base64,${portraitArt[face]![activity]![tone]!}`;
}

export function presetAvatarStoragePath(portrait: Portrait): string {
  return `presets/v1/${portrait.face}-${portrait.activity}-${portrait.tone}-${portrait.color}.jpg`;
}

export function portraitSvg(portrait: Portrait) {
  const [light, dark] = gradients[portrait.color]!;
  const size = PORTRAIT_VIEW_SIZE;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${PORTRAIT_EXPORT_SIZE}" height="${PORTRAIT_EXPORT_SIZE}" viewBox="0 0 ${size} ${size}">
    <defs><linearGradient id="sky" x1="75%" y1="0%" x2="22%" y2="100%">
      <stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient></defs>
    <rect width="${size}" height="${size}" fill="url(#sky)"/>
    <image width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" href="${portraitImage(portrait)}"/>
  </svg>`;
}

export function portraitSvgDataUri(portrait: Portrait): string {
  return `data:image/svg+xml,${encodeURIComponent(portraitSvg(portrait))}`;
}

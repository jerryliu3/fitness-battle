import { portraitArt } from "./portrait-art";
import { SPORTS, type SportId } from "./compete/sports";

const tones = ["#ffe1c9", "#efbf96", "#d99b68", "#b77650", "#925837", "#71412f", "#502e26", "#40251f"];
const gradients = [
  ["#ffe59b", "#ed714c"], ["#adf7f4", "#3884cb"], ["#e1f799", "#319982"],
  ["#e2cbff", "#7164cc"], ["#ffcfbd", "#da5081"], ["#e7ebe9", "#69849b"],
];

const activities = [...SPORTS, { id: "recovery", name: "Recovery" }];

export const portraitGroups = [
  { field: "face", label: "Style", options: ["Female", "Male"] },
  { field: "tone", label: "Skin tone", options: ["Porcelain", "Sand", "Honey", "Caramel", "Chestnut", "Umber", "Espresso", "Ebony"] },
  { field: "activity", label: "Activity", options: activities.map(item => item.name) },
  { field: "color", label: "Background", options: ["Sunrise", "Glacier", "Grove", "Iris", "Rose", "Slate"] },
] as const;

export type Portrait = Record<typeof portraitGroups[number]["field"], number>;

export function portraitSwatch(field: keyof Portrait, index: number) {
  if (field === "color") return gradients[index];
  if (field === "tone") return [tones[index]!];
}

export function initialPortrait(sport?: SportId | null): Portrait {
  const activity = activities.findIndex(item => item.id === sport);
  return { face: 0, tone: 3, activity: Math.max(0, activity), color: 1 };
}

export function portraitSvg(portrait: Portrait) {
  const [light, dark] = gradients[portrait.color]!;
  const layer = portraitArt[portrait.face]![portrait.activity]![portrait.tone]!;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 256 256">
    <defs><linearGradient id="sky" x1="75%" y1="0%" x2="22%" y2="100%">
      <stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient></defs>
    <rect width="256" height="256" fill="url(#sky)"/>
    <image width="256" height="256" href="data:image/png;base64,${layer}"/>
  </svg>`;
}

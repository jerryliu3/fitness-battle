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

// All paths share a 100-unit artboard. Only catalog colors and fixed geometry enter the SVG.
export function portraitSvg(p: Portrait) {
  const [light, dark] = gradients[p.color]!;
  const skin = tones[p.tone]!, hair = "#201d24", kit = "#243955";
  const activity = activities[p.activity]!.id;
  const running = activity === "running", cycling = activity === "cycling";
  const walking = activity === "walking", strength = activity === "strength";
  const ink = "#142033", white = "#fffdf4", shadow = "#180f19";
  const male = p.face === 1;
  const scene = running ? 1 : cycling ? 2 : walking ? 3 : strength ? 0 : 4;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">
    <defs><linearGradient id="sky" x1="75%" y1="0%" x2="22%" y2="100%">
    <stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient></defs><rect width="100" height="100" fill="url(#sky)"/>`;
  function path(fill: string, d: string, opacity = 1) {
    svg += `<path d="${d}" fill="${fill}" opacity="${opacity}"/>`;
  }
  function circle(x: number, y: number, r: number, fill: string, opacity = 1) {
    svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;
  }
  if (scene) {
    circle(79, 28, 12, white, .48);
    path(white, [
      "", "M0 70Q30 48 100 48V49Q31 50 0 72ZM0 78Q31 53 100 53V54Q31 55 0 80ZM0 88Q31 58 100 58V59Q31 60 0 90Z",
      "M0 54L17 40L53 70L87 37L100 52V100H0Z",
      "M0 51H12V35H20V66H74V51H83V40H91V59H100V100H0Z",
      "M0 56H100V100H0Z",
    ][scene]!, .36);
    if (scene > 1) path(dark, scene === 4 ? "M0 62H31L17 65H0ZM63 69H100V74Z" : "M0 75L29 56L58 78L100 54V100H0Z", .4);
  }

  // Hair behind the neck.
  if (!male) {
    path(hair, "M36 32C26 23 15 28 14 44S15 64 6 72Q20 72 23 56L22 64C31 55 21 39 36 40Z");
    path(white, "M29 31Q16 28 17 50Q20 34 29 34Z", .15);
  }
  // Neck and profile. Shadows use the same translucent tint for every complexion.
  path(skin, male ? "M36 45L33 68L23 76L56 90L69 80L59 72L60 56Z" : "M39 46Q40 67 29 71L24 76L55 90L68 80Q53 70 57 55Z");
  path(shadow, male ? "M36 48L59 57V71L44 62Z" : "M39 48L56 54L56 67L43 60Z", .19);
  path(skin, (male
    ? "M30 40C22 7 68 5 71 32L71 39L70 41Q72 46 76 49Q77 52 71 52"
    : "M30 40C23 8 70 5 71 33L69 41Q69 45 75 49Q76 51 71 52") +
    "L71 54L70 55L71 57L70 59" +
    (male ? "L70 64Q70 68 66 68L48 65L37 53Z" : "L69 62Q69 66 65 66Q56 64 44 55L35 51Z"));
  path(shadow, "M66 51L71 50L71 52Z", .32);
  path(ink, male ? "M57 37L66 35L71 37L70 39L63 38Z" : "M57 38Q64 33 70 37Q65 36 57 38Z");
  path(white, "M60 42Q64 39 68 42Q65 45 60 42Z", .86);
  circle(65.4, 42, 1.35, ink);
  path(ink, male ? "M59 42Q64 38 69 42Q64 40 59 42Z" : "M57 40L61 41Q65 38 69 42Q65 40 60 43Z");
  path(shadow, "M62 55Q67 56 71 54L70 56Q66 57 62 55Z", .72);
  path(white, "M65 57L70 56L69 58Z", .23);

  path(hair, "M37 57Q28 51 28 34Q30 13 54 13Q70 15 71 31L66 26L51 33L48 46L40 48Z");
  if (!running && !cycling) {
    if (male) {
      path(hair, "M27 38Q23 24 34 18L31 16Q41 10 52 12Q66 14 72 9Q80 23 64 28L49 31Z");
    } else {
      path(hair, "M26 38Q23 12 50 11Q70 10 73 29Q66 28 62 22Q57 35 32 41Z");
      path(white, "M31 30Q36 14 57 15Q41 17 31 30Z", .15);
    }
  }
  path(skin, "M47 45C40 36 36 44 41 50Q44 54 48 51Z");
  path(shadow, "M46 46Q41 40 41 47Q43 45 45 50Z", .26);

  // Sportswear follows the shoulder and neckline.
  path(kit, "M2 103Q6 78 24 74L34 68Q46 81 60 73L73 79Q83 84 90 103Z");
  path(ink, "M7 102Q11 80 27 78Q42 77 49 102Z", .18);
  path(white, "M15 80L33 70Q45 82 58 75L60 77Q45 85 32 74Z", .3);
  if (running || strength) {
    path(skin, "M10 102Q15 78 29 80Q40 82 40 102Z");
    path(white, "M14 87Q31 66 42 100L40 100Q31 70 14 87Z", .65);
  }
  if (walking || cycling) {
    path(kit, cycling ? "M30 72L32 63Q43 72 60 69L64 79L51 84Z" : "M23 75L24 57L50 66L58 80L61 68L73 74L77 86Z");
    path(ink, cycling ? "M32 64Q47 72 60 70L61 74Q43 78 31 69Z" : "M25 60L48 68L57 81L26 72Z", .33);
    path(white, "M59 76L61 75L68 100H66Z", .65);
    if (cycling) path(white, "M7 91Q23 84 44 91L46 96Q25 89 5 96Z", .84);
  }
  if (running) {
    path(ink, "M25 37Q21 12 48 10Q68 9 74 29L89 31Q88 34 70 34L47 36L29 40Z");
    path("#405878", "M25 35Q24 12 48 10Q66 9 74 29L49 32Z");
    path(white, "M47 32Q46 14 54 11Q68 13 74 29Z", .15);
    path(white, "M58 23L66 18L63 23Z");
    path(white, "M49 32L74 28L89 31L74 30Z", .6);
  }
  if (cycling) {
    path(ink, "M29 35L33 34L46 55L51 34L54 34L49 56L61 67L58 69L45 58Z");
    path(ink, "M23 39C13 23 26 8 49 8Q74 8 79 30L77 33L52 36L46 40Q35 43 23 39Z");
    path("#f4f6ef", "M22 35C15 21 30 8 49 8Q72 8 78 29L51 33L43 37Z");
    path("#c2cfda", "M21 30Q35 34 56 30L44 37L22 35Z");
    path(ink, "M25 25Q33 14 57 15Q41 17 32 25Q27 29 25 25ZM42 12Q63 9 73 25Q62 15 42 12ZM36 29Q48 17 66 23Q53 22 43 29Q38 32 36 29Z");
    path("#51657b", "M24 36L44 38L39 40L25 39Z");

    path(ink, "M44 39L75 36Q76 45 70 48L63 49Q59 48 56 42L44 41Z");
    path("#41748e", "M58 40L73 38Q72 47 64 47Z");
    path("#b1ebfa", "M61 40L70 39L64 46Z");
  }
  if (strength) {
    path(ink, "M34 45C26 14 47 3 61 13C42 12 36 27 40 45Z");
    path(white, "M35 34Q34 12 54 11Q37 13 35 34Z", .45);
    circle(39, 46, 11, ink);
    circle(38, 45, 9, "#66778a");
    circle(38, 45, 7.5, "#354862");
    path(white, "M33 47Q32 40 39 40Q34 42 33 47Z", .45);
  }
  return svg + "</svg>";
}

import { APP_COLORS, type ColorMode } from "../appearance";

// The route completes before the readiness gate releases the exit (full sequence — weekly recap / studies).
export const SPLIT_REVEAL_HOLD = 2380;
export const SPLIT_REVEAL_END = SPLIT_REVEAL_HOLD + 870;
export const SPLIT_REVEAL_EXIT = SPLIT_REVEAL_HOLD + 380;

/**
 * Launch splash: arrow strike through the O (shared `splitRevealSvg` virtual clock).
 * Stops with cut ring + arrow visible, before the ring group drops (1480) and trail (1650+).
 */
export const SPLIT_REVEAL_LAUNCH_STRIKE_AT = 1380;
export const SPLIT_REVEAL_LAUNCH_STRIKE_MS = 450;
export const SPLIT_REVEAL_LAUNCH_LOCKUP_MS = 120;
export const SPLIT_REVEAL_LAUNCH_FADE_MS = 250;
export const SPLIT_REVEAL_LAUNCH_TOTAL_MS =
  SPLIT_REVEAL_LAUNCH_STRIKE_MS + SPLIT_REVEAL_LAUNCH_LOCKUP_MS + SPLIT_REVEAL_LAUNCH_FADE_MS;
/** Wall-clock fallback before the breathe loop appears on blocking boot. */
export const SPLIT_REVEAL_LAUNCH_BREATHE_AFTER_MS = 900;
const EXIT = SPLIT_REVEAL_EXIT;
const phase = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t-a)/(b-a)));
const ramp = (t: number, a: number, b: number) => {
  const x = phase(t,a,b);
  return x*x*(3-2*x);
};

/** Once the exit starts, finish it even if a new background request begins. */
export function advanceSplitReveal(time: number, delta: number, ready: boolean) {
  const limit = ready || time > SPLIT_REVEAL_HOLD ? SPLIT_REVEAL_END : SPLIT_REVEAL_HOLD;
  return Math.min(limit, time + delta);
}

// Pure mathematical vector geometry matching assets/brand/overtaek-mark.png at infinite resolution.
export const SPLIT_REVEAL_CUT_RING =
  "M30.33 144.52A81.45 81.45 0 0 1 138.1 25.86L125 35L149.49 34.46L132.92 52.09A57.26 57.26 0 0 0 47.52 127L84 102.5L16.5 167.5Z" +
  "M39.96 155.04L57.08 137.91A57.26 57.26 0 0 0 142.48 63L103 88.5L155 39L155.2 66.5L164.58 52.65A81.45 81.45 0 0 1 39.96 155.04Z";
export const SPLIT_REVEAL_ARROW = "M137 30.5L179 8L159.5 53L167 22Z";
export const SPLIT_REVEAL_GOLD = "#f7c948";

/** Shared, data-free SVG scene for the browser and react-native-svg. */
export function splitRevealSvg(width: number, height: number, time: number, pulse: number, id: string, mode: ColorMode = "light") {
  const cx = width/2;
  const cy = height/2;
  const scale = Math.min(1.35, width/270, height/440);
  const gold = SPLIT_REVEAL_GOLD;
  const background = mode === "dark" ? APP_COLORS.dark.paper : "white";
  const mark = mode === "dark" ? APP_COLORS.dark.ink : "black";
  const gap = cx*ramp(time,EXIT,SPLIT_REVEAL_END);
  const root = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  if (gap > 0) {
    if (gap >= cx) return root + "</svg>";
    return root +
      `<rect x="0" width="${cx-gap}" height="${height}" fill="${background}"/><rect x="${cx+gap}" width="${cx-gap}" height="${height}" fill="${background}"/>` +
      `<path d="M${cx-gap} 0V${height} M${cx+gap} 0V${height}" stroke="${gold}" stroke-width="${4.5*scale}"/>` +
      "</svg>";
  }
  const lift = ramp(time,1050,1800);
  const roll = -Math.PI/4*lift;
  const heading = roll-Math.PI/4;
  const dx = Math.cos(heading), dy = Math.sin(heading);
  const distance = -205 + (379/760)*time;
  const p = distance <= -40 ? distance : 15-55*Math.exp(-(distance+40)/55);
  const lead = distance-p;
  const exit = phase(time,SPLIT_REVEAL_HOLD,EXIT);
  const x = cx + p*dx*scale;
  const y = cy + p*dy*scale - (cy+52*scale)*exit**2;
  const tailX = x-13*dx*scale;
  const tailY = y-13*dy*scale;
  const growth = ramp(time,1650,SPLIT_REVEAL_HOLD);
  const controlX = tailX-52*dx*scale;
  const controlY = tailY-52*dy*scale;
  const firstX = tailX+(controlX-tailX)*growth;
  const firstY = tailY+(controlY-tailY)*growth;
  const secondX = controlX+(cx-controlX)*growth;
  const secondY = controlY+(height+12-controlY)*growth;
  const endX = firstX+(secondX-firstX)*growth;
  const endY = firstY+(secondY-firstY)*growth;
  const trailOpacity = ramp(time,1650,1880)*(1-.2*pulse);
  const trail = growth > 0 ? `<defs><linearGradient id="${id}-trail" gradientUnits="userSpaceOnUse" x1="${tailX}" y1="${tailY}" x2="${endX}" y2="${endY}"><stop offset="0%" stop-color="${gold}"/><stop offset="74%" stop-color="${gold}"/><stop offset="100%" stop-color="${gold}" stop-opacity="${ramp(growth,.78,1)}"/></linearGradient></defs><path d="M${tailX} ${tailY}Q${firstX} ${firstY} ${endX} ${endY}" fill="none" stroke="url(#${id}-trail)" stroke-width="${4.5*scale}" stroke-linecap="round" opacity="${trailOpacity}"/>` : "";
  const edge = Math.min(distance,174)-12;
  const angle = roll*180/Math.PI;
  const ringOpacity = 1-ramp(time,1110,1480);
  const ring = ringOpacity > 0 ? `<defs>
    <clipPath id="${id}-uncut"><rect x="${edge}" y="-100" width="400" height="200" transform="rotate(-45)"/></clipPath>
    <clipPath id="${id}-cut"><rect x="-400" y="-100" width="${400+edge}" height="200" transform="rotate(-45)"/></clipPath>
    </defs><g transform="translate(${cx} ${cy}) scale(${scale}) rotate(${angle}) translate(${-lead*Math.SQRT1_2} ${lead*Math.SQRT1_2})" opacity="${ringOpacity}">
    <circle r="43" fill="none" stroke="${mark}" stroke-width="15" clip-path="url(#${id}-uncut)"/>
    <g clip-path="url(#${id}-cut)"><path d="${SPLIT_REVEAL_CUT_RING}" fill="${mark}" transform="scale(.62) translate(-95 -95)"/></g></g>` : "";
  return root + `<rect width="${width}" height="${height}" fill="${background}"/>${trail}${ring}<path d="${SPLIT_REVEAL_ARROW}" fill="${gold}" opacity="${ramp(time,40,230)}" transform="translate(${x+.95*dy*scale} ${y-.95*dx*scale}) rotate(${angle}) scale(${.62*scale}) translate(-180 -7)"/></svg>`;
}

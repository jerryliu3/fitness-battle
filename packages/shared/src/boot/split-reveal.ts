import { APP_COLORS, type ColorMode } from "../appearance";

// The route completes before the readiness gate releases the exit.
export const SPLIT_REVEAL_HOLD = 2380;
export const SPLIT_REVEAL_END = SPLIT_REVEAL_HOLD + 870;
const EXIT = SPLIT_REVEAL_HOLD + 380;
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

// Silhouettes traced from assets/brand/overtaek-mark.png.
const CUT_RING = "M14 85L15 85L15 79L16 79L16 75L17 75L18 69L19 69L19 66L20 66L25 54L27 53L29 48L32 46L32 44L44 32L46 32L48 29L50 29L54 25L56 25L56 24L66 20L66 19L72 18L72 17L75 17L75 16L79 16L79 15L84 15L84 14L113 15L113 16L116 16L116 17L123 18L127 21L130 21L131 23L138 26L137 28L133 29L132 31L126 33L125 35L149 34L149 36L133 52L129 48L127 48L125 45L121 44L118 41L108 39L108 38L103 38L103 37L89 37L89 38L83 38L83 39L80 39L80 40L76 40L76 41L66 45L65 47L60 49L50 59L50 61L47 63L47 65L46 65L43 73L42 73L41 79L40 79L40 82L39 82L39 89L38 89L38 101L39 101L40 111L41 111L43 119L45 120L48 127L50 125L52 125L54 122L56 122L57 120L59 120L64 115L66 115L68 112L70 112L72 109L74 109L75 107L80 105L82 102L84 102L84 103L17 168L16 168L16 166L19 164L21 159L27 153L27 151L30 149L31 144L28 142L25 135L23 134L23 132L21 130L21 127L19 125L19 122L18 122L17 116L16 116L15 106L14 106ZM40 154L56 138L58 138L64 144L66 144L66 145L74 148L74 149L81 150L81 151L86 151L86 152L102 152L102 151L111 150L111 149L114 149L116 147L119 147L119 146L123 145L124 143L129 141L131 138L133 138L139 132L139 130L143 127L143 125L145 124L145 122L148 118L148 115L150 113L150 110L151 110L153 92L152 92L152 84L151 84L150 77L148 75L148 72L146 71L145 67L141 64L138 67L136 67L135 69L133 69L132 71L130 71L129 73L127 73L126 75L124 75L123 77L121 77L120 79L118 79L117 81L115 81L114 83L112 83L111 85L107 86L105 89L103 89L103 88L107 84L109 84L126 66L128 66L155 39L155 67L156 67L158 61L160 60L162 54L164 53L165 56L167 57L171 67L172 67L173 73L174 73L174 76L175 76L175 80L176 80L176 85L177 85L177 108L176 108L175 117L174 117L172 126L171 126L168 134L166 135L166 137L164 138L162 143L159 145L159 147L149 157L147 157L145 160L143 160L139 164L137 164L137 165L127 169L127 170L124 170L122 172L115 173L115 174L110 174L110 175L104 175L104 176L84 176L84 175L77 175L77 174L73 174L73 173L67 172L67 171L64 171L64 170L62 170L60 168L57 168L56 166L52 165L48 161L46 161L42 156L40 156Z";
const ARROW = "M137 30L143 28L144 26L152 23L153 21L155 21L155 20L157 20L157 19L167 15L168 13L170 13L170 12L172 12L172 11L179 8L177 16L176 16L174 22L173 22L173 25L172 25L170 31L169 31L169 34L168 34L165 42L164 42L164 45L163 45L160 53L159 53L159 49L160 49L160 45L161 45L161 42L162 42L162 38L163 38L163 34L164 34L164 30L165 30L165 26L166 26L167 22L163 22L163 23L158 24L158 25L143 29L143 30L140 30L140 31L137 31Z";
const GOLD = "#f7c948";

/** Shared, data-free SVG scene for the browser and react-native-svg. */
export function splitRevealSvg(width: number, height: number, time: number, pulse: number, id: string, mode: ColorMode = "light") {
  const cx = width/2;
  const cy = height/2;
  const scale = Math.min(1.35, width/270, height/440);
  const gold = GOLD;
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
    <g clip-path="url(#${id}-cut)"><path d="${CUT_RING}" fill="${mark}" transform="scale(.62) translate(-95 -95)"/></g></g>` : "";
  return root + `<rect width="${width}" height="${height}" fill="${background}"/>${trail}${ring}<path d="${ARROW}" fill="${gold}" opacity="${ramp(time,40,230)}" transform="translate(${x+.95*dy*scale} ${y-.95*dx*scale}) rotate(${angle}) scale(${.62*scale}) translate(-180 -7)"/></svg>`;
}

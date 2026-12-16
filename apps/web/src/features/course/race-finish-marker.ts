import { MEDAL_GOLD, raceFinishMarkerBandWidth, SHELL_TYPOGRAPHY } from "@fitness-battle/shared";

const CHECK_LIGHT = "#f5f6f0";
const CHECK_DARK = "#1a2f2c";

/** Build a DOM marker for the weekly geographic finish line (perpendicular checkered band). */
export function createRaceFinishMarkerElement(heading: number, zoom: number, ink: string, paper: string, pathLineWidthPx: number, flat = false) {
  const bandW = Math.round(raceFinishMarkerBandWidth(pathLineWidthPx, zoom));
  const bandH = Math.max(6, Math.round(bandW / 7));
  const padX = Math.max(4, Math.round(pathLineWidthPx * 0.45));
  const headingToken = SHELL_TYPOGRAPHY.heading;
  const labelScale = Math.max(0.9, Math.min(1.2, bandW / 52));
  const labelSize = Math.round(headingToken.size * labelScale);
  const labelGap = 0;
  const labelMinWidth = Math.round(labelSize * 3.6);
  const w = Math.max(bandW + padX * 2, labelMinWidth + 6);
  const labelBlockH = Math.round(headingToken.lineHeight * labelScale) + labelGap;
  const h = bandH + labelBlockH + padX;
  const bandX = (w - bandW) / 2;
  const crossBearing = heading;
  const cellW = bandW / 8;
  const cellH = bandH / 2;
  let checks = "";
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      const fill = (row + col) % 2 === 0 ? CHECK_LIGHT : CHECK_DARK;
      checks += `<rect x="${col * cellW}" y="${row * cellH}" width="${cellW + 0.35}" height="${cellH + 0.35}" fill="${fill}"/>`;
    }
  }
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  const track = headingToken.tracking * labelSize;
  root.style.cssText = flat
    ? `pointer-events:none;display:flex;align-items:center;justify-content:center;transform:rotate(${crossBearing}deg);transform-origin:center center`
    : `pointer-events:none;width:${w}px;height:${h}px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;transform:rotate(${crossBearing}deg);transform-origin:center center`;
  root.innerHTML = flat
    ? `<div style="margin:0;font-family:Urbanist,system-ui,sans-serif;font-size:${labelSize}px;line-height:${labelSize}px;font-weight:${headingToken.weight};letter-spacing:${track}px;color:${MEDAL_GOLD.cssValue};text-align:center;text-shadow:0 0 4px ${paper}">Goal</div>`
    : `<div style="margin:0;font-family:Urbanist,system-ui,sans-serif;font-size:${labelSize}px;line-height:${labelSize}px;font-weight:${headingToken.weight};letter-spacing:${track}px;color:${MEDAL_GOLD.cssValue};text-align:center">Goal</div>
  <svg width="${w}" height="${bandH + 2}" viewBox="0 0 ${w} ${bandH + 2}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${bandX - 1}" y="0" width="${bandW + 2}" height="${bandH + 2}" rx="1.5" fill="${paper}" stroke="${ink}" stroke-width="1" opacity="0.92"/>
      <g transform="translate(${bandX} 1)">${checks}</g>
  </svg>`;
  return root;
}
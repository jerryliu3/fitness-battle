import { raceFinishMarkerScale } from "@fitness-battle/shared";

const CHECK_LIGHT = "#f3f5ed";
const CHECK_DARK = "#1e3430";

/** Build a DOM marker for the weekly geographic finish gate. */
export function createRaceFinishMarkerElement(heading: number, zoom: number, ink: string, paper: string) {
  const scale = raceFinishMarkerScale(zoom);
  const gateW = Math.round(34 * scale);
  const gateH = Math.round(44 * scale);
  const postW = Math.max(2, Math.round(3 * scale));
  const labelSize = Math.max(8, Math.round(8.5 * scale));
  const cellW = gateW / 4;
  const cellH = gateH / 6;
  let checks = "";
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 4; col++) {
      const fill = (row + col) % 2 === 0 ? CHECK_LIGHT : CHECK_DARK;
      checks += `<rect x="${col * cellW}" y="${row * cellH}" width="${cellW + 1}" height="${cellH + 1}" fill="${fill}"/>`;
    }
  }
  const totalW = gateW + postW * 2 + Math.round(10 * scale);
  const totalH = gateH + labelSize + Math.round(12 * scale);
  const gateX = postW + Math.round(5 * scale);
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.style.cssText = `pointer-events:none;width:${totalW}px;height:${totalH}px;transform:rotate(${heading}deg);transform-origin:center center;display:flex;align-items:flex-end;justify-content:center`;
  root.innerHTML = `<svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg">
    <rect x="${gateX - postW - 2}" y="${labelSize + 4}" width="${postW}" height="${gateH + 2}" rx="${postW / 2}" fill="${ink}"/>
    <rect x="${gateX + gateW + 2}" y="${labelSize + 4}" width="${postW}" height="${gateH + 2}" rx="${postW / 2}" fill="${ink}"/>
    <rect x="${gateX - 1}" y="${labelSize + 3}" width="${gateW + 2}" height="${gateH + 2}" rx="2" fill="${paper}" stroke="${ink}" stroke-width="1.2"/>
    <g transform="translate(${gateX} ${labelSize + 4})">${checks}</g>
    <text x="${totalW / 2}" y="${labelSize}" fill="${ink}" font-size="${labelSize}" font-weight="700" text-anchor="middle" font-family="Urbanist,system-ui,sans-serif">FINISH</text>
  </svg>`;
  return root;
}
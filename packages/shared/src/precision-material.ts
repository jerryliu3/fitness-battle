import type { ColorMode } from './appearance';

/** Presentation recipes only. Geographic scenes retain their own materials. */
export function precisionMaterial(mode: ColorMode) {
  const dark = mode === 'dark';
  return {
    top: dark ? '#211d15' : '#f3e7c5',
    gold: '#ffb800', goldOpacity: dark ? .30 : .34,
    reflectedGold: '#cda53a', reflectedOpacity: dark ? .15 : .16,
    silver: '#acbfcc', silverOpacity: dark ? .07 : .08,
    surface: dark ? '#ffffff0b' : '#ffffffb8',
    edge: dark ? '#ffffff13' : '#142b3b14',
    highlight: dark ? '#ffffff0a' : '#ffffffe6',
    buttonBase: '#a46b00',
  };
}

/** A personal range occupies the middle third, expanding symmetrically for outliers. */
export function personalRangeDomain(current: number | null, low: number, high: number) {
  if (![low, high].every(Number.isFinite) || high < low) return null;
  const span = Math.max(high - low, Math.abs((low + high) / 2) * .1, 1);
  const center = (low + high) / 2;
  const observed = current != null && Number.isFinite(current) ? current : null;
  const radius = Math.max(span * 1.5, observed == null ? 0 : Math.abs(observed - center) * 1.15);
  const min = center - radius, max = center + radius;
  const fraction = (value: number) => (value - min) / (max - min);
  return { min, max, low: fraction(low), high: fraction(high), current: observed == null ? null : fraction(observed) };
}

export interface DayInterval { start: number; end: number }

const gaugePoint = (fraction: number) => {
  const angle = (135 + 270 * fraction) * Math.PI / 180;
  return { x: 72 + 54 * Math.cos(angle), y: 72 + 54 * Math.sin(angle) };
};
const gaugeArc = (from: number, to: number) => {
  const a = gaugePoint(from), b = gaugePoint(to);
  return `M${a.x},${a.y} A54,54 0 ${to-from > 2/3 ? 1 : 0} 1 ${b.x},${b.y}`;
};

/** Both renderers use the same geometry and nullable historical evidence. */
export function personalRangeGeometry(current: number | null, low: number | null, high: number | null) {
  const domain = low != null && high != null ? personalRangeDomain(current, low, high) : null;
  return { track: gaugeArc(0, 1), band: domain && domain.high > domain.low ? gaugeArc(domain.low, domain.high) : null,
    marker: domain?.current != null ? gaugePoint(domain.current) : null, domain };
}

/** Calendar-day fractions; callers own timezone and DST conversion. */
export function dayInstrumentPaths(intervals: readonly DayInterval[]) {
  const point = (fraction: number) => {
    const angle = (fraction * 360 - 90) * Math.PI / 180;
    return { x: 130 + 110 * Math.cos(angle), y: 130 + 110 * Math.sin(angle) };
  };
  return intervals.filter(i => Number.isFinite(i.start) && Number.isFinite(i.end) && i.start >= 0 && i.end <= 1 && i.end > i.start).map(i => {
    const a = point(i.start), b = point(i.end);
    if (i.end-i.start === 1) return 'M130,20 A110,110 0 0 1 130,240 A110,110 0 0 1 130,20';
    return `M${a.x},${a.y} A110,110 0 ${i.end-i.start>.5?1:0} 1 ${b.x},${b.y}`;
  });
}

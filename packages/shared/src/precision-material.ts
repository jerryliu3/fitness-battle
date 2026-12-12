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

export interface DayInterval { start: number; end: number }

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

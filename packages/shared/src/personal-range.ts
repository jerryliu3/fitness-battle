/** A descriptive range sits near the middle third, with room for current outliers. */
export function personalRangeDomain(current: number | null, low: number, high: number) {
  if (![low, high].every(Number.isFinite) || high < low) return null;
  const center = (low + high) / 2;
  const span = Math.max(high - low, Math.abs(center) * 0.1, 1);
  const observed = current != null && Number.isFinite(current) ? current : null;
  const radius = Math.max(span * 1.5, observed == null ? 0 : Math.abs(observed - center) * 1.15);
  const min = center - radius;
  const max = center + radius;
  const fraction = (value: number) => (value - min) / (max - min);
  return {
    min, max,
    low: fraction(low), high: fraction(high),
    current: observed == null ? null : fraction(observed),
  };
}

const point = (fraction: number) => {
  const angle = (135 + 270 * fraction) * Math.PI / 180;
  return { x: 72 + 54 * Math.cos(angle), y: 72 + 54 * Math.sin(angle) };
};
const arc = (from: number, to: number) => {
  const a = point(from);
  const b = point(to);
  return `M${a.x},${a.y} A54,54 0 ${to - from > 2 / 3 ? 1 : 0} 1 ${b.x},${b.y}`;
};

/** Shared native/web geometry. Missing evidence never invents a band or current marker. */
export function personalRangeGeometry(current: number | null, low: number | null, high: number | null) {
  const domain = low != null && high != null ? personalRangeDomain(current, low, high) : null;
  return {
    track: arc(0, 1),
    band: domain && domain.high > domain.low ? arc(domain.low, domain.high) : null,
    marker: domain?.current != null ? point(domain.current) : null,
    domain,
  };
}

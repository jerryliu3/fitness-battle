import { describe, expect, it } from 'vitest';
import { personalRangeDomain, precisionMaterial } from './precision-material';
describe('personal range domain', () => {
  it('places typical readings in the middle third with room on both sides', () => {
    const m = personalRangeDomain(55, 48, 62)!;
    expect(m.low).toBeCloseTo(1/3); expect(m.high).toBeCloseTo(2/3);
  });
  it('keeps an outlier inside the domain without changing the observed band', () => {
    const m = personalRangeDomain(300, 48, 62)!;
    expect(m.max).toBeGreaterThan(300); expect(m.current).toBeLessThan(1);
    expect(m.min + m.low * (m.max-m.min)).toBeCloseTo(48);
  });
  it('handles missing readings, constant history and invalid bands', () => {
    expect(personalRangeDomain(null,52,52)?.current).toBeNull();
    expect(personalRangeDomain(52,52,52)?.max).toBeGreaterThan(52);
    expect(personalRangeDomain(52,60,40)).toBeNull();
    expect(personalRangeDomain(52,NaN,60)).toBeNull();
  });
});
it('retains substantial gold atmosphere in both appearances', () => {
  expect(precisionMaterial('light').goldOpacity).toBeGreaterThan(.3);
  expect(precisionMaterial('dark').goldOpacity).toBeGreaterThan(.2);
});

import { dayInstrumentPaths, personalRangeGeometry } from './precision-material';
it('omits a marker and band when prior reference evidence is unavailable', () => {
  const g = personalRangeGeometry(61, null, null);
  expect(g.band).toBeNull(); expect(g.marker).toBeNull();
  expect(g.track).toContain('A54,54');
});
it('retains the reference band while omitting a missing current observation', () => {
  const g = personalRangeGeometry(null, 48, 62);
  expect(g.band).not.toBeNull(); expect(g.marker).toBeNull();
});
it('draws a full day as two arcs and rejects fabricated or invalid intervals', () => {
  const paths = dayInstrumentPaths([{start:0,end:1},{start:-.1,end:.5},{start:.4,end:.2},{start:NaN,end:.8}]);
  expect(paths).toHaveLength(1);
  expect(paths[0].match(/A110,110/g)).toHaveLength(2);
});

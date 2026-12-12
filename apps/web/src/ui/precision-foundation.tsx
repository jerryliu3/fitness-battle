"use client";

import { useState, type ReactNode } from 'react';
import { dayInstrumentPaths, personalRangeGeometry, precisionMaterial, type DayInterval } from '@fitness-battle/shared';
import { useAppearanceMode } from '@/theme/appearance-provider';
import { AppText } from './section';
import './precision-foundation.css';

export function PrecisionCanvas({ children }: { children: ReactNode }) {
  const m = precisionMaterial(useAppearanceMode());
  const background = `radial-gradient(85% 38% at 50% 2%, color-mix(in srgb, ${m.gold} ${m.goldOpacity * 100}%, transparent), transparent 70%), radial-gradient(70% 40% at 105% 40%, color-mix(in srgb, ${m.reflectedGold} ${m.reflectedOpacity * 100}%, transparent), transparent 70%), radial-gradient(60% 30% at -10% 75%, color-mix(in srgb, ${m.silver} ${m.silverOpacity * 100}%, transparent), transparent 70%), linear-gradient(180deg, ${m.top}, var(--app-surface-canvas) 50%)`;
  return <div className="precision-canvas" style={{ background }}>{children}</div>;
}
export function PrecisionSurface({ children }: { children: ReactNode }) {
  return <div className="precision-surface">{children}</div>;
}
export function PersonalRangeGauge({ label, value, unit, current, low, high }: { label: string; value: string; unit: string; current: number | null; low: number | null; high: number | null }) {
  const geometry = personalRangeGeometry(current, low, high);
  return <div role="img" aria-label={`${label}, ${current == null ? 'not available' : `${value} ${unit}`}. ${geometry.domain ? `Historical range ${low} to ${high} ${unit}.` : 'Historical range unavailable.'}`}>
    <AppText role="row">{label}</AppText><div className="precision-gauge">
      <svg viewBox="0 0 144 144" aria-hidden="true"><path d={geometry.track} fill="none" stroke="var(--app-border-subtle)" strokeWidth="7" strokeLinecap="round"/>{geometry.band && <path d={geometry.band} fill="none" stroke="var(--app-chart-comparison)" strokeWidth="9" strokeLinecap="round"/>}{geometry.marker && <circle cx={geometry.marker.x} cy={geometry.marker.y} r="6" fill="var(--app-action-primary)" stroke="var(--app-text-primary)" strokeWidth="1.5"/>}</svg>
      <div><AppText role="metric">{current == null ? '—' : value}</AppText><br/><AppText role="caption" secondary>{unit}</AppText></div>
    </div><AppText role="caption" secondary>{geometry.domain ? `${low}–${high} · historical range` : 'Historical range unavailable'}</AppText>
  </div>;
}
export function DayInstrument({ intervals, reading, context }: { intervals: readonly DayInterval[]; reading: string; context: string }) {
  return <div className="precision-day" role="img" aria-label={`${reading}. ${context}`}><svg viewBox="0 0 260 260" aria-hidden="true"><circle cx="130" cy="130" r="110" fill="none" stroke="var(--app-border-subtle)" strokeWidth="10"/>{dayInstrumentPaths(intervals).map((d, key) => <path key={key} d={d} fill="none" stroke="var(--app-chart-series)" strokeWidth="10" strokeLinecap="round"/>)}</svg><div><AppText role="hero">{reading}</AppText><br/><AppText role="support" secondary>{context}</AppText></div></div>;
}
export function DimensionalButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const material = precisionMaterial(useAppearanceMode());
  return <button type="button" style={{ backgroundColor: material.buttonBase }} className="precision-raised" disabled={disabled} onClick={onPress}><span><AppText role="label" style={{color:'var(--app-text-on-action)'}}>{label}</AppText></span></button>;
}
export function PrecisionGallery() {
  const [count, setCount] = useState(0);
  return <PrecisionCanvas><PrecisionSurface><DayInstrument intervals={[{start:7.7/24,end:8.55/24}]} reading="50m" context="Moving today"/><div className="precision-gauges"><PersonalRangeGauge label="HRV" value="61" unit="ms" current={61} low={48} high={62}/><PersonalRangeGauge label="Resting HR" value="52" unit="bpm" current={52} low={51} high={57}/><PersonalRangeGauge label="Sleep" value="—" unit="minutes" current={null} low={400} high={470}/><PersonalRangeGauge label="HRV" value="61" unit="ms" current={61} low={null} high={null}/></div><DimensionalButton label="Press to feel the depth" onPress={() => setCount(c => c+1)}/><AppText role="support" as="span" aria-live="polite">{count} presses</AppText><DimensionalButton label="Unavailable action" disabled onPress={() => {}}/></PrecisionSurface></PrecisionCanvas>;
}

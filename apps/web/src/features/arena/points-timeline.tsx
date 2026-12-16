"use client";
import { useEffect, useRef, useState } from "react";
import { buildCompeteTimeSeriesModel, buildSleepTimeSeriesModel, competeNow, competitionTrack, COMPETITION_REPLAY_SPEEDS, REPLAY_MINUTES_PER_REAL_SECOND_1X, type CompeteEvent, type CompeteState } from "@fitness-battle/shared";
import { colors } from "@/theme/app-colors";
import { AppText } from "@/ui/section";

export function PointsTimeline({ state, event, fraction, onChange }: { state: CompeteState; event: CompeteEvent; fraction: number | null; onChange(value: number | null): void }) {
  const now = competeNow(state);
  const model = event === "sleep" ? buildSleepTimeSeriesModel(state, now, { scrubFraction: fraction }) : buildCompeteTimeSeriesModel(state, event, competitionTrack(event), now, { scrubFraction: fraction });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);

  const fractionRef = useRef(fraction); fractionRef.current = fraction;
  const nowFractionRef = useRef(model.nowFraction); nowFractionRef.current = model.nowFraction;
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;

  useEffect(() => {
    if (!playing || model.nowFraction <= 0) return;
    let raf = 0;
    const start = Date.now();
    const startFraction = fractionRef.current ?? 0;
    const spanMinutes = Math.max(1, (model.spanMs || (7 * 24 * 60 * 60 * 1000)) / 60_000);
    const fractionPerMs = (REPLAY_MINUTES_PER_REAL_SECOND_1X * speed) / (spanMinutes * 1000);
    let lastPaint = -Infinity;

    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = startFraction + elapsed * fractionPerMs;
      const nowMs = Date.now();
      if (nowMs - lastPaint >= 60 || progress >= nowFractionRef.current) {
        lastPaint = nowMs;
        if (progress >= nowFractionRef.current) {
          onChangeRef.current(null);
          setPlaying(false);
          return;
        }
        onChangeRef.current(progress);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, model.nowFraction, model.spanMs]);

  if (!model.historyAvailable) return <AppText role="caption" secondary>Race history is not available yet.</AppText>;

  const toggle = () => {
    if (!playing && (fraction === null || (model.nowFraction > 0 && model.cursorFraction >= model.nowFraction - 1e-4))) {
      onChange(0);
    }
    setPlaying(p => !p);
  };

  return <div style={{ display: "grid", gap: 8 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <button type="button" onClick={toggle} disabled={!model.nowFraction} aria-label={playing ? "Pause replay" : "Play replay"} style={{ minHeight: 32, padding: "4px 12px", borderRadius: 999, border: `1px solid ${colors.line}`, background: colors.actionPrimary, cursor: "pointer" }}>
        <AppText role="label" style={{ color: colors.textOnAction }}>{playing ? "Pause" : "Play"}</AppText>
      </button>
      <div style={{ flex: 1, display: "grid", gap: 4 }}>
        <input type="range" aria-label="Competition timeline" aria-valuetext={model.cursorTimeLabel} min={0} max={model.nowFraction} step="any" value={model.cursorFraction} disabled={!model.nowFraction} onChange={e => { const value = Number(e.target.value); setPlaying(false); onChange(value >= model.nowFraction ? null : value); }} style={{ width: "100%", accentColor: colors.chartSeries }} />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <AppText role="caption" secondary>{model.cursorTimeLabel}</AppText>
          <AppText role="caption" secondary>Now</AppText>
        </div>
      </div>
      <label style={{ minHeight: 32, display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 999, border: `1px solid ${colors.line}`, background: colors.card }}>
        <AppText role="caption" secondary>{speed}×</AppText>
        <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))} style={{ border: 0, background: "transparent", color: "inherit", font: "inherit" }}>
          {COMPETITION_REPLAY_SPEEDS.map(option => <option key={option} value={option}>{option}×</option>)}
        </select>
      </label>
    </div>
  </div>;
}

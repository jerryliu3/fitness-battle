"use client";
import type { FieldTimelineState } from "./use-field-timeline";

export function FieldTimeline({ timeline: t, floating = false }: { timeline: FieldTimelineState; floating?: boolean }) {
  return <div className={floating ? "field-timeline field-timeline-floating" : "field-timeline"} aria-label="Competition time controls">
    <div className="field-timeline-heading"><span>{t.error || (!t.ready ? "Loading timeline…" : t.label)}</span>
      {t.error ? <button type="button" onClick={t.retry}>Retry</button> : <>
        <button type="button" className="field-timeline-play" disabled={!t.ready || !t.count} onClick={t.toggle} aria-label={t.playing ? "Pause replay" : "Replay competition"}>{t.playing ? "Pause" : "Replay"}</button>
        <button type="button" onClick={t.changeSpeed} aria-label={`Playback speed ${t.speed} times`}>{t.speed}×</button>
      </>}
      <button type="button" onClick={t.live} disabled={!t.frame || t.cursor >= t.count}>Latest</button>
    </div>
    <div className="field-timeline-scrub" style={{ position: "relative" }}>
      <input type="range" min={0} max={Math.max(1, t.count)} step="any" value={t.cursor} disabled={!t.ready || !t.count} onChange={event => t.seek(Number(event.target.value))} aria-label="Competition timeline" aria-valuetext={`${Math.ceil(t.cursor)} of ${t.count} events. ${t.label}`} />
      {t.ready && t.scrubberMarkers.map((marker, index) => (
        <span
          key={`${marker.fraction}:${index}`}
          className={`ovt-scrubber-dot${marker.kind === "loss" ? " is-overtaken" : ""}`}
          style={{ position: "absolute", left: `${marker.fraction * 100}%`, top: "50%", transform: "translate(-50%, -50%)", pointerEvents: "none" }}
          aria-hidden
        />
      ))}
    </div>
    {t.ready && <small>{t.count ? "Latest: Now" : "No counted activity yet"}</small>}
  </div>;
}

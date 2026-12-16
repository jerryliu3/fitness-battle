"use client";
import { competitionReplayScrubberSeekCursor } from "@fitness-battle/shared";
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
    <div className="field-timeline-scrub">
      {t.ready && t.scrubberMarkers.length > 0 ? (
        <div className="field-timeline-scrub-ticks" aria-hidden>
          {t.scrubberMarkers.map((marker, index) => {
            const playhead = t.count > 0 ? t.cursor / t.count : 0;
            const timeAligned = Math.abs(playhead - marker.fraction) < 0.01;
            const eventAligned = Math.abs((t.eventCursor ?? t.cursor) - marker.cursor) < 0.25;
            const active = t.index?.replay.sport === "walking" ? timeAligned : eventAligned;
            return (
            <button
              key={`${marker.fraction}:${index}`}
              type="button"
              tabIndex={-1}
              className={`field-scrubber-dot${marker.kind === "loss" ? " is-overtaken" : ""}${active ? " is-active" : ""}`}
              style={{ left: `${marker.fraction * 100}%` }}
              onClick={() => t.seek(competitionReplayScrubberSeekCursor(marker.cursor))}
              aria-label={marker.kind === "loss" ? "Jump to position loss" : "Jump to overtake"}
            />
            );
          })}
        </div>
      ) : null}
      <input type="range" min={0} max={Math.max(1, t.count)} step="any" value={t.cursor} disabled={!t.ready || !t.count} onChange={event => t.seek(Number(event.target.value))} aria-label="Competition timeline" aria-valuetext={`${Math.ceil(t.cursor)} of ${t.count} events. ${t.label}`} />
    </div>
    {t.ready && <small>{t.count ? "Latest: Now" : "No counted activity yet"}</small>}
  </div>;
}

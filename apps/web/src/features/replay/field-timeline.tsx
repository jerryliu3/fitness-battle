"use client";
import { useRef } from "react";
import type { FieldTimelineState } from "./use-field-timeline";

export function FieldTimeline({ timeline: t, floating = false }: { timeline: FieldTimelineState; floating?: boolean }) {
  const pointerDownRef = useRef(false);
  const playhead = t.duration > 0 ? t.elapsedMinutes / t.duration : 0;
  const releaseScrub = () => {
    if (!pointerDownRef.current && !t.scrubbing) return;
    pointerDownRef.current = false;
    if (t.scrubbing) t.seekTime(t.elapsedMinutes, false);
  };
  return <div className={floating ? "field-timeline field-timeline-floating" : "field-timeline"} aria-label="Competition time controls">
    <div className="field-timeline-heading"><span>{t.error || (!t.ready ? "Loading timeline…" : t.label)}</span>
      {t.error ? <button type="button" onClick={t.retry}>Retry</button> : <>
        <button type="button" className="field-timeline-play" disabled={!t.ready || !t.count} onClick={t.toggle} aria-label={t.playing ? "Pause replay" : "Replay competition"}>{t.playing ? "Pause" : "Replay"}</button>
        <button type="button" onClick={t.changeSpeed} aria-label={`Playback speed ${t.speed} times`}>{t.speed}×</button>
      </>}
      <button type="button" onClick={t.live} disabled={!t.frame || Boolean(t.error)}>Latest</button>
    </div>
    <div className="field-timeline-scrub">
      {t.ready && (t.scrubberMarkers.length > 0 || t.seamFractions.length > 0) ? (
        <div className="field-timeline-scrub-ticks" aria-hidden>
          {t.seamFractions.map((fraction, index) => (
            <span
              key={`seam:${fraction}:${index}`}
              style={{
                position: "absolute",
                left: `${Math.max(0, Math.min(1, fraction)) * 100}%`,
                top: "50%",
                transform: "translate(-50%, -50%)",
                width: 2,
                height: 8,
                borderRadius: 1,
                background: "var(--surface-canvas, #ffffff)",
                opacity: 0.85,
                pointerEvents: "none",
              }}
            />
          ))}
          {t.scrubberMarkers.map((marker, index) => {
            const active = Math.abs(playhead - marker.fraction) < 0.01;
            return (
            <button
              key={`${marker.fraction}:${index}`}
              type="button"
              tabIndex={-1}
              className={`field-scrubber-dot${marker.kind === "loss" ? " is-overtaken" : ""}${active ? " is-active" : ""}`}
              style={{ left: `${marker.fraction * 100}%` }}
              onClick={() => t.seekEventCursor(marker.cursor, marker.fraction)}
              aria-label={marker.kind === "loss" ? "Jump to position loss" : "Jump to overtake"}
            />
            );
          })}
        </div>
      ) : null}
      <input
        type="range"
        min={0}
        max={t.duration > 0 ? t.duration : 1}
        step="any"
        value={t.ready ? t.elapsedMinutes : 0}
        disabled={!t.ready || !t.count}
        onPointerDown={() => { pointerDownRef.current = true; }}
        onChange={event => t.seekTime(Number(event.target.value), pointerDownRef.current)}
        onPointerUp={releaseScrub}
        onPointerCancel={releaseScrub}
        onBlur={releaseScrub}
        aria-label="Competition timeline"
        aria-valuetext={t.label}
      />
    </div>
    {t.ready && <small>{t.count ? "Latest: Now" : "No counted activity yet"}</small>}
  </div>;
}

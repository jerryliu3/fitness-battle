"use client";

import { useRef, useState } from "react";
import {
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
} from "@fitness-battle/shared";
import { AppText } from "@/ui/section";

/** Vertical course relative-position rail with uniform unselected silver ticks and a wider selected gold tick. */
export function CoursePositionRail({
  value,
  maximum,
  unit,
  onChange,
  height = 148,
  markers = [],
  selectedId,
}: {
  value: number;
  maximum: number;
  unit: string;
  onChange(value: number): void;
  height?: number;
  markers?: readonly { id?: string; value: number; you?: boolean }[];
  selectedId?: string | null;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const bounded = Math.max(0, Math.min(maximum, value));

  function seekAtClientY(clientY: number) {
    const node = trackRef.current;
    if (!node || maximum <= 0) return;
    const rect = node.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    onChange(ratio * maximum);
  }

  return (
    <div className="focus-position-rail" onClick={(event) => event.stopPropagation()}>
      <AppText role="caption" className="focus-position-rail-label">Leader</AppText>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Course position"
        aria-valuemin={0}
        aria-valuemax={maximum}
        aria-valuenow={bounded}
        aria-valuetext={`${bounded.toFixed(1)} ${unit} along the course`}
        className="focus-position-rail-track"
        style={{ height }}
        onKeyDown={(event) => {
          if (maximum <= 0) return;
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const delta = (event.key === "ArrowUp" ? 1 : -1) * (maximum / 20);
            onChange(Math.max(0, Math.min(maximum, bounded + delta)));
          }
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || maximum <= 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          seekAtClientY(event.clientY);
        }}
        onPointerMove={(event) => {
          if (dragging) seekAtClientY(event.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
      >
        <i className="focus-position-rail-line" aria-hidden="true" />
        {markers.map((marker, index) => {
          const isSelected = Boolean(selectedId && marker.id === selectedId);
          const ratio = maximum > 0 ? Math.max(0, Math.min(1, marker.value / maximum)) : 0;
          return (
            <i
              key={marker.id ?? index}
              aria-hidden="true"
              className={isSelected ? "focus-position-rail-tick is-selected" : "focus-position-rail-tick"}
              style={{
                top: `${(1 - ratio) * 100}%`,
                backgroundColor: isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER,
              }}
            />
          );
        })}
        <i
          aria-hidden="true"
          className="focus-position-rail-cursor"
          style={{ top: `${(1 - (maximum > 0 ? bounded / maximum : 0)) * 100}%` }}
        />
      </div>
      <AppText role="caption" className="focus-position-rail-label">Start</AppText>
    </div>
  );
}

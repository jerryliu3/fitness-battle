"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import mapboxgl from "mapbox-gl";
import {
  COURSE_GOAL_PIN_VIEW_H,
  COURSE_GOAL_PIN_VIEW_W,
  MEDAL_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  courseGoalPinLayout,
  type LngLat,
} from "@fitness-battle/shared";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { colors as appearanceColors } from "@/theme/app-colors";
import styles from "./course-goal-pin.module.css";

const PIN_BODY =
  "M12 1.5c-4.8 0-8.7 3.9-8.7 8.8 0 7.6 8.7 27.2 8.7 27.2s8.7-19.6 8.7-27.2C20.7 5.4 16.8 1.5 12 1.5z";

export function CourseGoalPin({
  map,
  coordinate,
  zoom,
  label = "Goal",
  reached = false,
}: {
  map: mapboxgl.Map;
  coordinate: LngLat;
  zoom: number;
  label?: string;
  reached?: boolean;
}) {
  const mode = useAppearanceMode();
  const ink = mode === "dark" ? appearanceColors.textPrimary : appearanceColors.ink;
  const layout = courseGoalPinLayout(zoom);
  const elementRef = useRef<HTMLDivElement | null>(null);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);

  useEffect(() => {
    const node = document.createElement("div");
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", "Race goal");
    node.className = styles.pin;
    node.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
    elementRef.current = node;
    setElement(node);
    const marker = new mapboxgl.Marker({
      element: node,
      anchor: "bottom",
      pitchAlignment: "viewport",
      rotationAlignment: "viewport",
      occludedOpacity: 1,
    })
      .setLngLat(coordinate)
      .addTo(map);
    markerRef.current = marker;
    return () => {
      marker.remove();
      markerRef.current = null;
      elementRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    const node = elementRef.current;
    if (!node) return;
    node.style.minWidth = `${layout.width}px`;
    node.style.minHeight = `${layout.height}px`;
  }, [layout.width, layout.height]);

  useEffect(() => {
    markerRef.current?.setLngLat(coordinate);
  }, [coordinate[0], coordinate[1]]);

  if (!element) return null;

  const accent = reached ? MEDAL_GOLD.srgb : PARTICIPANT_UNSELECTED_SILVER;

  return createPortal(
    <>
      <span className={styles.goalLabel} style={{ color: accent, marginBottom: layout.labelGap }}>
        {reached ? `✓ ${label}` : label}
      </span>
      <svg
        className={styles.pinSvg}
        width={layout.pinWidth}
        height={layout.pinHeight}
        viewBox={`0 0 ${COURSE_GOAL_PIN_VIEW_W} ${COURSE_GOAL_PIN_VIEW_H}`}
        aria-hidden
      >
        <path d={PIN_BODY} fill={accent} stroke={ink} strokeWidth={1.35} />
        <circle cx={12} cy={10.2} r={3.4} fill="#ffffff" stroke={ink} strokeWidth={0.9} />
      </svg>
    </>,
    element,
  );
}

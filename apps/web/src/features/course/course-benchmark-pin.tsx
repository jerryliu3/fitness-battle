"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import mapboxgl from "mapbox-gl";
import {
  COURSE_BENCHMARK_PIN_BASE_PX,
  MEDAL_GOLD,
  courseBenchmarkPinScale,
  type LngLat,
} from "@fitness-battle/shared";
import { colors as appearanceColors } from "@/theme/app-colors";

const VIEW_W = 48;
const VIEW_H = 72;
const POLE_X = 22;

function BenchmarkSvg({ kind, scale }: { kind: "start" | "finish"; scale: number }) {
  const width = COURSE_BENCHMARK_PIN_BASE_PX * scale;
  const height = (COURSE_BENCHMARK_PIN_BASE_PX * VIEW_H) / VIEW_W * scale;
  const ink = appearanceColors.ink;
  const label = kind === "start" ? "Start" : "Goal";
  const labelY = kind === "finish" ? 58 : 54;
  const checkerCells = [];
  if (kind === "finish") {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        checkerCells.push(
          <rect
            key={`${row}-${col}`}
            x={POLE_X + 2 + col * 3.75}
            y={18 + row * 3.75}
            width={3.75}
            height={3.75}
            fill={(row + col) % 2 === 0 ? "#ffffff" : "#111418"}
          />,
        );
      }
    }
  }
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      aria-hidden
      style={{ display: "block", pointerEvents: "none", overflow: "visible" }}
    >
      {kind === "start" ? (
        <>
          <line x1={POLE_X} y1={14} x2={POLE_X} y2={66} stroke={ink} strokeWidth={3} strokeLinecap="round" />
          <path d={`M${POLE_X} 18 L38 28 L${POLE_X} 38 Z`} fill={ink} />
        </>
      ) : (
        <>
          <line x1={POLE_X} y1={10} x2={POLE_X} y2={66} stroke="#111418" strokeWidth={3} strokeLinecap="round" />
          <path d={`M${POLE_X} 14 L38 27 L${POLE_X} 40 Z`} fill="#ffffff" stroke="#111418" strokeWidth={1} />
          {checkerCells}
        </>
      )}
      <text
        x={POLE_X}
        y={labelY}
        textAnchor="middle"
        fill={kind === "finish" ? MEDAL_GOLD.srgb : ink}
        fontSize={11}
        fontWeight={700}
        fontFamily="var(--font-ui, system-ui, sans-serif)"
      >
        {label}
      </text>
    </svg>
  );
}

export function CourseBenchmarkPin({
  map,
  coordinate,
  kind,
  zoom,
}: {
  map: mapboxgl.Map;
  coordinate: LngLat;
  kind: "start" | "finish";
  zoom: number;
}) {
  const scale = courseBenchmarkPinScale(zoom);
  const width = COURSE_BENCHMARK_PIN_BASE_PX * scale;
  const height = (COURSE_BENCHMARK_PIN_BASE_PX * VIEW_H) / VIEW_W * scale;
  const [element] = useState(() => {
    const node = document.createElement("div");
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", kind === "start" ? "Race start" : "Race goal");
    node.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;pointer-events:none;`;
    return node;
  });
  const [marker, setMarker] = useState<mapboxgl.Marker | null>(null);

  useEffect(() => {
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    const next = new mapboxgl.Marker({
      element,
      anchor: "bottom",
      offset: [0, 0],
      pitchAlignment: "viewport",
      rotationAlignment: "viewport",
      occludedOpacity: 1,
    })
      .setLngLat(coordinate)
      .addTo(map);
    setMarker(next);
    return () => {
      next.remove();
    };
  }, [map, element, width, height]);

  useEffect(() => {
    marker?.setLngLat(coordinate);
  }, [marker, coordinate[0], coordinate[1]]);

  return createPortal(<BenchmarkSvg kind={kind} scale={scale} />, element);
}
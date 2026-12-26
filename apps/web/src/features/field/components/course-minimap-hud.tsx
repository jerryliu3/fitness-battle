"use client";

import {
  MEDAL_GOLD,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  buildCourseMinimap,
  courseMinimapPointAtMetres,
  courseMinimapProgressPath,
  projectCourseMinimapPoint,
  raceEffortMetres,
  raceMetresToEffort,
  type ArenaSceneLane,
  type RaceCourse,
} from "@fitness-battle/shared";
import { useMemo, useRef, useState } from "react";

const MAP_WIDTH = 128;
const MAP_HEIGHT = 96;
const MAP_PADDING = 16;
const TAP_SLOP = 8;
const ROUTE_HIT_RADIUS = 20;
const DISMISS_LOCK_DX = -10;
const DISMISS_SWIPE_DX = -36;

type GestureMode = "pending" | "scrub" | "dismiss";

/** Compact route-outline minimap HUD (web parity with mobile `CourseMinimapHud`). */
export function CourseMinimapHud({
  course,
  lanes,
  unit,
  value,
  selectedId,
  finishRouteMetres,
  collapsed,
  onCollapsedChange,
  onChange,
  width = MAP_WIDTH,
  height = MAP_HEIGHT,
}: {
  course: RaceCourse;
  lanes: readonly Pick<ArenaSceneLane, "id" | "value" | "you" | "ghost">[];
  unit: string;
  value: number;
  selectedId?: string | null;
  finishRouteMetres?: number | null;
  collapsed: boolean;
  onCollapsedChange(collapsed: boolean): void;
  onChange(value: number): void;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragX, setDragX] = useState(0);
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    localX: number;
    localY: number;
    nearRoute: boolean;
    mode: GestureMode;
  } | null>(null);

  const model = useMemo(
    () =>
      buildCourseMinimap(course, lanes, unit, {
        width,
        height,
        padding: MAP_PADDING,
        selectedId,
        finishRouteMetres,
      }),
    [course, lanes, unit, width, height, selectedId, finishRouteMetres],
  );

  const cursorMetres = Math.max(0, Math.min(model.maxMetres, raceEffortMetres(value, unit) ?? 0));
  const boundedValue = Math.max(0, Math.min(model.maxValue, value));
  const cursorPoint = useMemo(() => courseMinimapPointAtMetres(model, cursorMetres), [model, cursorMetres]);
  const progressPath = useMemo(() => courseMinimapProgressPath(model, cursorMetres), [model, cursorMetres]);
  const unselectedAthletes = model.athletes.filter((a) => !a.selected);
  const selectedAthletes = model.athletes.filter((a) => a.selected);

  function seekAt(localX: number, localY: number) {
    const hit = projectCourseMinimapPoint(model, localX, localY);
    const effort = raceMetresToEffort(hit.metres, unit);
    if (effort !== null) onChange(effort);
  }

  if (collapsed) {
    return (
      <button
        type="button"
        className="focus-minimap-grip"
        aria-label="Expand course map"
        aria-expanded={false}
        onClick={(event) => {
          event.stopPropagation();
          onCollapsedChange(false);
        }}
      >
        <span aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Course position"
      aria-valuemin={0}
      aria-valuemax={model.maxValue}
      aria-valuenow={boundedValue}
      aria-valuetext={`${boundedValue.toFixed(1)} ${unit} along the course`}
      className="focus-minimap-hud"
      style={{
        width,
        height,
        transform: dragX ? `translateX(${dragX}px)` : undefined,
      }}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (model.maxValue <= 0) return;
        if (event.key === "ArrowUp" || event.key === "ArrowRight") {
          event.preventDefault();
          onChange(Math.min(model.maxValue, boundedValue + model.maxValue / 20));
        } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
          event.preventDefault();
          onChange(Math.max(0, boundedValue - model.maxValue / 20));
        }
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const localX = event.clientX - rect.left;
        const localY = event.clientY - rect.top;
        const nearRoute = projectCourseMinimapPoint(model, localX, localY).distance <= ROUTE_HIT_RADIUS;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          localX,
          localY,
          nearRoute,
          mode: "pending",
        };
      }}
      onPointerMove={(event) => {
        const g = gesture.current;
        if (!g || g.pointerId !== event.pointerId) return;
        const dx = event.clientX - g.startX;
        const dy = event.clientY - g.startY;
        if (g.mode === "pending") {
          if (Math.hypot(dx, dy) < TAP_SLOP) return;
          const leftward = dx < DISMISS_LOCK_DX && Math.abs(dx) > Math.abs(dy) * 1.2;
          g.mode = leftward && !g.nearRoute ? "dismiss" : "scrub";
        }
        if (g.mode === "dismiss") {
          setDragX(Math.min(0, dx));
          return;
        }
        seekAt(g.localX + dx, g.localY + dy);
      }}
      onPointerUp={(event) => {
        const g = gesture.current;
        gesture.current = null;
        if (!g || g.pointerId !== event.pointerId) return;
        const dx = event.clientX - g.startX;
        setDragX(0);
        if (g.mode === "pending") {
          seekAt(g.localX, g.localY);
        } else if (g.mode === "dismiss" && dx <= DISMISS_SWIPE_DX) {
          onCollapsedChange(true);
        }
      }}
      onPointerCancel={() => {
        gesture.current = null;
        setDragX(0);
      }}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {model.routePath ? (
          <path
            d={model.routePath}
            fill="none"
            className="focus-minimap-route"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {progressPath ? (
          <path
            d={progressPath}
            fill="none"
            stroke={MEDAL_GOLD.srgb}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        <circle
          cx={model.start.x}
          cy={model.start.y}
          r={3.2}
          className="focus-minimap-start"
          strokeWidth={1.3}
        />
        {model.finish ? (
          <g transform={`translate(${model.finish.x}, ${model.finish.y})`}>
            <circle
              cx={0}
              cy={0}
              r={2.4}
              fill={MEDAL_GOLD.srgb}
              className="focus-minimap-finish"
              strokeWidth={0.9}
            />
            <line x1={0} y1={0} x2={0} y2={-11} className="focus-minimap-flagpole" strokeWidth={1.4} strokeLinecap="round" />
            <g transform={`translate(${model.finish.x > width - 16 ? -8 : 0}, -11)`}>
              <rect x={0} y={0} width={8} height={6} fill="#ffffff" className="focus-minimap-flagborder" strokeWidth={0.7} />
              <rect x={0} y={0} width={4} height={3} fill="#111418" />
              <rect x={4} y={3} width={4} height={3} fill="#111418" />
            </g>
          </g>
        ) : null}
        {unselectedAthletes.map((athlete) => (
          <circle
            key={athlete.id}
            cx={athlete.x}
            cy={athlete.y}
            r={2.8}
            fill={PARTICIPANT_UNSELECTED_SILVER}
            className="focus-minimap-athlete"
            strokeWidth={0.8}
          />
        ))}
        {selectedAthletes.map((athlete) => (
          <circle
            key={athlete.id}
            cx={athlete.x}
            cy={athlete.y}
            r={4.2}
            fill={PARTICIPANT_SELECTED_GOLD}
            className="focus-minimap-selected"
            strokeWidth={1.2}
          />
        ))}
        <circle
          cx={cursorPoint.x}
          cy={cursorPoint.y}
          r={5.6}
          fill="none"
          className="focus-minimap-cursor"
          strokeWidth={1.2}
        />
      </svg>
    </div>
  );
}

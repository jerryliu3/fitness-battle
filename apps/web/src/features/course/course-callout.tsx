"use client";
import { colors as appearanceColors } from "@/theme/app-colors";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import mapboxgl from "mapbox-gl";
import {
  COURSE_MARKER_SELECTED_SCALE,
  courseCalloutLayout,
  courseMarkerCenterOffsetY,
  coursePortraitRadius,
  type ArenaSceneLane,
  type LngLat,
} from "@fitness-battle/shared";
import { AthleteNode } from "../field/components/athlete-node";
import { AthletePennant } from "../field/components/athlete-pennant";

/** The SDK positions a screen-sized DOM marker; React never projects camera frames. */
export function CourseCallout({
  passStrength = 0,
  map,
  lane,
  coordinate,
  detail,
  subdetail,
  selected,
  gold = false,
  profileNodes = false,
  spherical = false,
  anchorMode = "center",
  hideCard = false,
  zoom,
  onSelect,
  onDismiss,
  layout,
}: {
  passStrength?: number;
  map: mapboxgl.Map;
  lane: ArenaSceneLane;
  coordinate: LngLat;
  detail: string;
  subdetail?: string;
  selected?: boolean;
  gold?: boolean;
  /** Shared lane uses profile circles; overlay lane keeps pennant cards over map dots. */
  profileNodes?: boolean;
  spherical?: boolean;
  anchorMode?: "center" | "shadow";
  hideCard?: boolean;
  zoom?: number;
  onSelect(id: string): void;
  onDismiss?: () => void;
  layout?: ReturnType<typeof courseCalloutLayout>;
}) {
  const prefix = useId();
  const isExpanded = selected ?? true;
  const shadowAnchored = profileNodes && anchorMode === "shadow";
  const nodeRadius = coursePortraitRadius(zoom, Boolean(selected));
  const displayScale = lane.mystery ? 0.8 : isExpanded ? COURSE_MARKER_SELECTED_SCALE : 1;
  const touchRadius = Math.max(26, Math.ceil((nodeRadius + 4) * (isExpanded ? COURSE_MARKER_SELECTED_SCALE : 1)));
  const placement = layout ?? courseCalloutLayout(lane.you ? 0 : 1);
  const boxWidth = shadowAnchored ? 120 : 170;
  const boxHeight = shadowAnchored ? Math.max(96, Math.ceil(nodeRadius * 2 * COURSE_MARKER_SELECTED_SCALE + 32)) : placement.height;
  const originX = shadowAnchored ? boxWidth / 2 : placement.originX;
  const originY = shadowAnchored ? boxHeight - 16 : placement.originY;
  const avatarCenterY = originY + (shadowAnchored ? courseMarkerCenterOffsetY(nodeRadius, displayScale) : 0);
  const cardX = placement.originX + (placement.left ? -140 : 12);
  const [element] = useState(() => {
    const node = document.createElement("div");
    node.className = "course-athlete-callout";
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", "Athlete card");
    node.style.cssText = "position:absolute;left:0;top:0;width:170px;height:120px;pointer-events:none;";
    return node;
  });
  const [marker, setMarker] = useState<mapboxgl.Marker | null>(null);
  useEffect(() => {
    element.style.width = `${boxWidth}px`;
    element.style.height = `${boxHeight}px`;
    const next = new mapboxgl.Marker({
      element,
      anchor: shadowAnchored ? "center" : placement.left ? "bottom-right" : "bottom-left",
      offset: shadowAnchored ? [0, boxHeight / 2 - originY] : [0, placement.height - placement.originY],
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
  }, [map, element, placement.left, placement.height, placement.originY, shadowAnchored, boxWidth, boxHeight, originY]);
  useEffect(() => {
    element.style.zIndex = selected ? "2" : "1";
  }, [element, selected]);
  useEffect(() => {
    marker?.setLngLat(coordinate);
  }, [marker, coordinate[0], coordinate[1]]);
  return createPortal(
  <>
      {passStrength > 0 && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            left: originX,
            top: originY,
            width: 32 + 64 * (1 - passStrength),
            height: 32 + 64 * (1 - passStrength),
            transform: "translate(-50%, -50%)",
            borderRadius: "50%",
            border: `4px solid ${appearanceColors.actionPrimary}`,
            background: appearanceColors.actionHighlight,
            opacity: passStrength,
            pointerEvents: "none",
          }}
        />
      )}
      <svg
        width={boxWidth}
        height={boxHeight}
        viewBox={`0 0 ${boxWidth} ${boxHeight}`}
        aria-hidden="true"
        style={{
          display: "block",
          pointerEvents: "none",
          overflow: profileNodes ? "visible" : undefined,
        }}
      >
        <g transform={`translate(${originX} ${originY})`}>
          {profileNodes ? (
            <AthleteNode
              spherical={spherical}
              anchorMode={shadowAnchored ? "shadow" : "center"}
              hideCard={hideCard}
              nodeRadius={nodeRadius}
              mapOverlay
              lane={lane}
              x={placement.left ? -140 : 12}
              y={placement.y}
              detail={detail}
              subdetail={subdetail}
              expanded={isExpanded}
              selected={Boolean(selected)}
              gold={gold}
              prefix={prefix}
            />
          ) : (
            <AthletePennant
              lane={lane}
              x={placement.left ? -158 : 12}
              y={placement.y}
              detail={detail}
              prefix={prefix}
            />
          )}
        </g>
      </svg>
      {profileNodes ? (
        <>
          {!lane.mystery && !hideCard && isExpanded && (
            <button
              type="button"
              className="course-callout-target"
              aria-label={`Focus ${lane.name}, ${detail}`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(lane.id);
              }}
              style={{
                position: "absolute",
                left: cardX,
                top: placement.cardTop,
                width: 128,
                height: subdetail ? 44 : 30,
                padding: 0,
                border: 0,
                background: "transparent",
                cursor: "pointer",
                pointerEvents: "auto",
              }}
            />
          )}
          {!lane.mystery && (
            <button
              type="button"
              className="course-callout-target"
              aria-label={`Focus ${lane.name}, ${detail}`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(lane.id);
              }}
              style={{
                position: "absolute",
                left: originX - touchRadius,
                top: avatarCenterY - touchRadius,
                width: touchRadius * 2,
                height: touchRadius * 2,
                borderRadius: "50%",
                padding: 0,
                border: 0,
                background: "transparent",
                cursor: "pointer",
                pointerEvents: "auto",
              }}
            />
          )}
          {onDismiss && !hideCard && !lane.mystery && (
            <button
              type="button"
              aria-label={`Close ${lane.name} card`}
              onClick={(event) => {
                event.stopPropagation();
                onDismiss();
              }}
              style={{
                position: "absolute",
                left: cardX + 128 - 24,
                top: placement.cardTop + 2,
                width: 22,
                height: 22,
                display: "grid",
                placeItems: "center",
                padding: 0,
                border: 0,
                background: "transparent",
                color: appearanceColors.textSecondary,
                cursor: "pointer",
                pointerEvents: "auto",
              }}
            >
              ×
            </button>
          )}
        </>
      ) : (
        <>
          {!lane.mystery && (
            <button
              type="button"
              className="course-callout-target"
              aria-label={`Focus ${lane.name}, ${detail}`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(lane.id);
              }}
              style={{
                position: "absolute",
                left: 12,
                top: placement.cardTop,
                width: 146,
                height: 46,
                padding: 0,
                border: 0,
                background: "transparent",
                cursor: "pointer",
                pointerEvents: "auto",
              }}
            />
          )}
          {onDismiss && !lane.mystery && (
            <button
              type="button"
              aria-label={`Hide ${lane.name} card`}
              onClick={(event) => {
                event.stopPropagation();
                onDismiss();
              }}
              style={{
                position: "absolute",
                right: -4,
                top: placement.cardTop - 16,
                width: 44,
                height: 44,
                display: "grid",
                placeItems: "center",
                padding: 0,
                border: 0,
                background: "transparent",
                cursor: "pointer",
                pointerEvents: "auto",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 28,
                  height: 28,
                  display: "grid",
                  placeItems: "center",
                  borderRadius: "50%",
                  background: "white",
                  color: "#142b3b",
                }}
              >
                −
              </span>
            </button>
          )}
        </>
      )}
    </>,
    element,
  );
}
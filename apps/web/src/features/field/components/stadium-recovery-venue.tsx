"use client";

import { useId, useMemo, useRef, useState } from "react";
import {
  COURSE_MARKER_GROUND_CLEARANCE,
  DEFAULT_VENUE_CAMERA,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  STADIUM_LIGHTNING_PATH,
  assignVenueStations,
  clampVenueCamera,
  computeRecoveryFillFraction,
  computeSharedStrengthScale,
  computeStrengthPlateStack,
  formatImmersiveScore,
  projectVenuePoint,
  venueOvalPolygonPoints,
  venuePointsAttr,
  type VenueAthleteInput,
  type VenueCameraState,
  type VenueKind,
} from "@fitness-battle/shared";
import { colors as c } from "@/theme/app-colors";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { typographyStyle } from "@/ui/section";

/** Interactive 3D projected venue for non-GPS Strength (Stadium) and Sleep (Battery-Only Recovery Hall). */
export function StadiumRecoveryVenue({
  kind,
  athletes,
  unit,
  roundSeed,
  selectedId,
  onSelectAthlete,
  controlsBottom = 140,
}: {
  kind: VenueKind;
  athletes: readonly VenueAthleteInput[];
  unit: string;
  roundSeed: string;
  selectedId: string | null;
  onSelectAthlete(id: string): void;
  controlsBottom?: number;
}) {
  const clipPrefix = useId();
  const dark = useAppearanceMode() === "dark";
  const viewport = { width: 390, height: 640 };
  const [camera, setCamera] = useState<VenueCameraState>(DEFAULT_VENUE_CAMERA);
  const [interactionMode, setInteractionMode] = useState<"orbit" | "pan">("orbit");
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    captured: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    captured: false,
  });

  const stations = useMemo(
    () => assignVenueStations(athletes.map((a) => a.id), roundSeed),
    [athletes, roundSeed],
  );
  const stationById = useMemo(
    () => new Map(stations.map((s) => [s.id, s])),
    [stations],
  );
  const strengthScale = useMemo(
    () => computeSharedStrengthScale(athletes.map((a) => a.value), 1),
    [athletes],
  );
  const recoveryCeiling = useMemo(() => {
    const vals = athletes
      .map((a) => a.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    return Math.max(100, vals.length ? Math.max(...vals) : 100);
  }, [athletes]);

  const sortedStations = useMemo(() => {
    return athletes
      .map((athlete) => {
        const station = stationById.get(athlete.id);
        if (!station) return null;
        const proj = projectVenuePoint(station.worldX, 0, station.worldZ, camera, viewport);
        return { athlete, station, proj };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.proj.depth - a.proj.depth);
  }, [athletes, stationById, camera]);

  const centerOnSelected = () => {
    const target = selectedId ? stationById.get(selectedId) : stations[0];
    if (!target) return;
    setCamera((prev) =>
      clampVenueCamera({
        ...prev,
        panX: target.worldX,
        panZ: target.worldZ,
        zoom: Math.max(prev.zoom, 1.35),
      }),
    );
  };

  return (
    <div
      className="focus-venue-scene"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 420,
        background: dark
          ? "linear-gradient(180deg, #141D22 0%, #1D282D 100%)"
          : "linear-gradient(180deg, #C5D7D7 0%, #E0E8E4 100%)",
        touchAction: "none",
        userSelect: "none",
        overflow: "hidden",
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        dragRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
          captured: false,
        };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || e.pointerId !== dragRef.current.pointerId) return;
        const dx = e.clientX - dragRef.current.lastX;
        const dy = e.clientY - dragRef.current.lastY;
        dragRef.current.lastX = e.clientX;
        dragRef.current.lastY = e.clientY;
        if (
          !dragRef.current.moved &&
          Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 3
        ) {
          dragRef.current.moved = true;
          if (!dragRef.current.captured && typeof e.currentTarget.setPointerCapture === "function") {
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current.captured = true;
            } catch {}
          }
        }
        if (!dragRef.current.moved) return;
        setCamera((prev) =>
          interactionMode === "pan"
            ? clampVenueCamera({
                ...prev,
                panX: prev.panX - dx / (130 * prev.zoom),
                panZ: prev.panZ - dy / (110 * prev.zoom),
              })
            : clampVenueCamera({
                ...prev,
                yaw: prev.yaw + dx * 0.006,
                pitch: prev.pitch + dy * 0.005,
              }),
        );
      }}
      onPointerUp={(e) => {
        if (dragRef.current.captured && typeof e.currentTarget.releasePointerCapture === "function") {
          try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
        }
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
        dragRef.current.captured = false;
        setTimeout(() => { dragRef.current.moved = false; }, 0);
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
        dragRef.current.captured = false;
        setTimeout(() => { dragRef.current.moved = false; }, 0);
      }}
      onLostPointerCapture={() => {
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
        dragRef.current.captured = false;
        setTimeout(() => { dragRef.current.moved = false; }, 0);
      }}
    >
      <svg
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        preserveAspectRatio="xMidYMid slice"
        style={{ width: "100%", height: "100%", display: "block" }}
        aria-label={kind === "stadium" ? "Strength athletics stadium" : "Recovery hall venue"}
      >
        {kind === "stadium" ? (
          <g>
            <polygon points={venueOvalPolygonPoints(1.62, 1.32, -0.02, camera, viewport)} fill={dark ? "#353A36" : "#DDD6C5"} />
            <polygon
              points={venuePointsAttr([
                projectVenuePoint(-1.25, 0, -1.16, camera, viewport),
                projectVenuePoint(1.25, 0, -1.16, camera, viewport),
                projectVenuePoint(1.12, 0.36, -1.04, camera, viewport),
                projectVenuePoint(-1.12, 0.36, -1.04, camera, viewport),
              ])}
              fill={dark ? "#2E3538" : "#C7C2B4"}
              stroke={dark ? "#465056" : "#B2AC9E"}
              strokeWidth={1}
            />
            <polygon
              points={venuePointsAttr([
                projectVenuePoint(-1.18, 0.38, -1.06, camera, viewport),
                projectVenuePoint(1.18, 0.38, -1.06, camera, viewport),
                projectVenuePoint(1.14, 0.44, -0.9, camera, viewport),
                projectVenuePoint(-1.14, 0.44, -0.9, camera, viewport),
              ])}
              fill={dark ? "#465055" : "#E8E4D9"}
            />
            <polygon
              points={venueOvalPolygonPoints(1.38, 1.06, -0.01, camera, viewport)}
              fill={dark ? "#8E4B39" : "#BA6C52"}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={1.2}
            />
            <polygon points={venueOvalPolygonPoints(1.28, 0.98, -0.008, camera, viewport)} fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth={0.9} />
            <polygon points={venueOvalPolygonPoints(1.19, 0.9, -0.006, camera, viewport)} fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth={0.9} />
            <polygon
              points={venueOvalPolygonPoints(1.1, 0.82, 0, camera, viewport)}
              fill={dark ? "#425B41" : "#7B976E"}
              stroke="rgba(255,255,255,0.55)"
              strokeWidth={1.5}
            />
          </g>
        ) : (
          <g>
            <polygon
              points={venuePointsAttr([
                projectVenuePoint(-1.26, 0, -0.96, camera, viewport),
                projectVenuePoint(1.26, 0, -0.96, camera, viewport),
                projectVenuePoint(1.26, 1.35, -0.96, camera, viewport),
                projectVenuePoint(-1.26, 1.35, -0.96, camera, viewport),
              ])}
              fill={dark ? "#282622" : "#DCD5C3"}
              stroke={dark ? "#3D3A34" : "#C5BDA9"}
              strokeWidth={1}
            />
            {[-0.86, -0.28, 0.28, 0.86].map((wx, idx) => (
              <polygon
                key={idx}
                points={venuePointsAttr([
                  projectVenuePoint(wx - 0.2, 0.88, -0.955, camera, viewport),
                  projectVenuePoint(wx + 0.2, 0.88, -0.955, camera, viewport),
                  projectVenuePoint(wx + 0.2, 1.18, -0.955, camera, viewport),
                  projectVenuePoint(wx - 0.2, 1.18, -0.955, camera, viewport),
                ])}
                fill={dark ? "#3F545B" : "#9BB4BA"}
                opacity={0.72}
              />
            ))}
            <polygon
              points={venuePointsAttr([
                projectVenuePoint(-1.26, 0, -0.96, camera, viewport),
                projectVenuePoint(1.26, 0, -0.96, camera, viewport),
                projectVenuePoint(1.26, 0, 0.96, camera, viewport),
                projectVenuePoint(-1.26, 0, 0.96, camera, viewport),
              ])}
              fill={dark ? "#33302A" : "#E5DFC9"}
              stroke={dark ? "#49453D" : "#C8BFA8"}
              strokeWidth={1.2}
            />
            {[-0.64, -0.32, 0, 0.32, 0.64].map((pz, idx) => {
              const p1 = projectVenuePoint(-1.24, 0.002, pz, camera, viewport);
              const p2 = projectVenuePoint(1.24, 0.002, pz, camera, viewport);
              return <line key={idx} x1={p1.sx} y1={p1.sy} x2={p2.sx} y2={p2.sy} stroke={dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"} strokeWidth={1} />;
            })}
          </g>
        )}

        {sortedStations.map(({ athlete, station, proj }) => {
          const isSelected = Boolean(selectedId && athlete.id === selectedId);
          const s = Math.max(0.55, Math.min(1.65, proj.scale));
          const platRx = 26 * s;
          const platRy = 10 * s;
          const fillMain = isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER;
          const fillDark = isSelected ? "#D99600" : "#7E858E";
          const fillTop = isSelected ? "#FFC933" : "#B5BDC6";
          const avatarR = (isSelected ? 15 : 12.5) * Math.min(1.25, Math.max(0.85, s));

          let topYWorld = 0.05;
          let scoreText = "—";
          let stackElement: React.ReactNode = null;

          if (kind === "stadium") {
            const stack = computeStrengthPlateStack(
              athlete.value,
              strengthScale.unitPerPlate,
              strengthScale.maxUnits,
            );
            scoreText = athlete.value === null || !Number.isFinite(athlete.value) ? "—" : formatImmersiveScore(athlete.value, unit);
            if (stack && (stack.fullPlates > 0 || stack.partialFraction > 0)) {
              const plateHWorld = Math.min(0.11, 0.85 / Math.max(3, strengthScale.maxUnits));
              const totalCount = stack.fullPlates + (stack.partialFraction > 0 ? 1 : 0);
              const items: React.ReactNode[] = [];
              for (let idx = 0; idx < totalCount; idx++) {
                const frac = idx < stack.fullPlates ? 1 : stack.partialFraction;
                const y0 = idx * plateHWorld;
                const y1 = y0 + plateHWorld * frac;
                const b = projectVenuePoint(station.worldX, y0, station.worldZ, camera, viewport);
                const t = projectVenuePoint(station.worldX, y1, station.worldZ, camera, viewport);
                const prx = 20 * s;
                const pry = 7.5 * s;
                const isHighest = idx === totalCount - 1;
                items.push(
                  <g key={idx}>
                    <path
                      d={`M ${(b.sx - prx).toFixed(1)} ${b.sy.toFixed(1)} L ${(t.sx - prx).toFixed(1)} ${t.sy.toFixed(1)} A ${prx.toFixed(1)} ${pry.toFixed(1)} 0 0 1 ${(t.sx + prx).toFixed(1)} ${t.sy.toFixed(1)} L ${(b.sx + prx).toFixed(1)} ${b.sy.toFixed(1)} A ${prx.toFixed(1)} ${pry.toFixed(1)} 0 0 1 ${(b.sx - prx).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                      fill={fillDark}
                    />
                    <ellipse cx={t.sx} cy={t.sy} rx={prx} ry={pry} fill={fillMain} stroke={fillDark} strokeWidth={0.8} />
                    {isHighest ? (
                      <g>
                        <ellipse cx={t.sx} cy={t.sy} rx={prx * 0.68} ry={pry * 0.68} fill="none" stroke={fillTop} strokeWidth={1} />
                        <ellipse cx={t.sx} cy={t.sy} rx={prx * 0.24} ry={pry * 0.24} fill="#252C33" />
                      </g>
                    ) : null}
                  </g>,
                );
              }
              topYWorld = (stack.fullPlates + stack.partialFraction) * plateHWorld;
              stackElement = <g>{items}</g>;
            }
          } else {
            const fillFraction = computeRecoveryFillFraction(athlete.value, recoveryCeiling);
            scoreText = athlete.value === null || !Number.isFinite(athlete.value) ? "—" : `${athlete.value.toFixed(1)}`;
            const vesselH = 0.72;
            const b = projectVenuePoint(station.worldX, 0.02, station.worldZ, camera, viewport);
            const t = projectVenuePoint(station.worldX, vesselH + 0.02, station.worldZ, camera, viewport);
            const rx = 20 * s;
            const ry = 7.2 * s;
            const filledTop =
              fillFraction !== null && fillFraction > 0
                ? projectVenuePoint(
                    station.worldX,
                    0.02 + vesselH * fillFraction,
                    station.worldZ,
                    camera,
                    viewport,
                  )
                : null;
            topYWorld = vesselH + 0.02;
            stackElement = (
              <g>
                <path
                  d={`M ${(b.sx - rx).toFixed(1)} ${b.sy.toFixed(1)} L ${(t.sx - rx).toFixed(1)} ${t.sy.toFixed(1)} L ${(t.sx + rx).toFixed(1)} ${t.sy.toFixed(1)} L ${(b.sx + rx).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                  fill="rgba(255,255,255,0.3)"
                />
                {filledTop ? (
                  <g>
                    <path
                      d={`M ${(b.sx - rx + 1.5).toFixed(1)} ${b.sy.toFixed(1)} L ${(filledTop.sx - rx + 1.5).toFixed(1)} ${filledTop.sy.toFixed(1)} L ${(filledTop.sx + rx - 1.5).toFixed(1)} ${filledTop.sy.toFixed(1)} L ${(b.sx + rx - 1.5).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                      fill={fillMain}
                      opacity={0.88}
                    />
                    <ellipse cx={filledTop.sx} cy={filledTop.sy} rx={rx - 1.5} ry={ry * 0.9} fill={fillTop} />
                  </g>
                ) : null}
                <ellipse cx={b.sx} cy={b.sy} rx={rx} ry={ry} fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <line x1={b.sx - rx} y1={b.sy} x2={t.sx - rx} y2={t.sy} stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <line x1={b.sx + rx} y1={b.sy} x2={t.sx + rx} y2={t.sy} stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <ellipse cx={t.sx} cy={t.sy} rx={rx} ry={ry} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={1.2} />
                <g transform={`translate(${((b.sx + t.sx) / 2).toFixed(1)} ${((b.sy + t.sy) / 2).toFixed(1)}) scale(${(s * 0.85).toFixed(2)})`}>
                  <path d={STADIUM_LIGHTNING_PATH} fill="#1E252B" opacity={0.72} />
                </g>
              </g>
            );
          }

          const topProj = projectVenuePoint(station.worldX, topYWorld, station.worldZ, camera, viewport);
          const avatarCenterY = topProj.sy - COURSE_MARKER_GROUND_CLEARANCE - avatarR;

          return (
            <g
              key={athlete.id}
              role="button"
              tabIndex={0}
              aria-label={`Select ${athlete.you ? "You" : athlete.name}, ${scoreText}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!dragRef.current.moved) onSelectAthlete(athlete.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectAthlete(athlete.id);
                }
              }}
              style={{ cursor: "pointer" }}
            >
              <ellipse cx={proj.sx} cy={proj.sy + 3} rx={platRx * 1.08} ry={platRy * 1.08} fill="#14181D" opacity={0.14} />
              <rect
                x={proj.sx - platRx}
                y={proj.sy - platRy}
                width={platRx * 2}
                height={platRy * 2}
                rx={6 * s}
                fill={dark ? "#545B62" : "#D6D8D4"}
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : dark ? "#687078" : "#B6BCB7"}
                strokeWidth={isSelected ? 1.8 : 1}
              />
              {stackElement}
              <ellipse cx={topProj.sx} cy={topProj.sy} rx={avatarR * 0.72} ry={avatarR * 0.24} fill="#14181D" opacity={0.26} />
              {isSelected ? (
                <circle cx={topProj.sx} cy={avatarCenterY} r={avatarR + 3.5} fill={PARTICIPANT_SELECTED_GOLD} opacity={0.28} />
              ) : null}
              <circle cx={topProj.sx} cy={avatarCenterY} r={avatarR} fill={c.card} />
              {!athlete.mystery && athlete.avatarUrl ? (
                <>
                  <defs>
                    <clipPath id={`${clipPrefix}-${athlete.id}`}>
                      <circle cx={topProj.sx} cy={avatarCenterY} r={avatarR} />
                    </clipPath>
                  </defs>
                  <image
                    href={athlete.avatarUrl}
                    x={topProj.sx - avatarR}
                    y={avatarCenterY - avatarR}
                    width={avatarR * 2}
                    height={avatarR * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#${clipPrefix}-${athlete.id})`}
                  />
                </>
              ) : (
                <text style={typographyStyle("caption")} x={topProj.sx} y={avatarCenterY + 4} textAnchor="middle" fill={c.ink}>
                  {athlete.mystery ? "?" : athlete.initials}
                </text>
              )}
              <circle
                cx={topProj.sx}
                cy={avatarCenterY}
                r={avatarR}
                fill="none"
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER}
                strokeWidth={isSelected ? 2.4 : 1.5}
              />
              <rect
                x={proj.sx - 34}
                y={proj.sy + platRy + 4}
                width={68}
                height={28}
                rx={8}
                fill={c.card}
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : c.line}
                strokeWidth={isSelected ? 1.5 : 1}
              />
              <text style={typographyStyle("caption")} x={proj.sx} y={proj.sy + platRy + 16} textAnchor="middle" fill={c.muted}>
                {athlete.you ? "You" : athlete.name.split(" ")[0]}
              </text>
              <text style={typographyStyle("caption")} x={proj.sx} y={proj.sy + platRy + 28} textAnchor="middle" fill={c.ink}>
                {scoreText}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Right-hand camera controls matching stadium_final_overview.png */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          right: 14,
          bottom: controlsBottom + 16,
          display: "grid",
          gap: 8,
        }}
      >
        {[
          { label: "Zoom in", text: "+", action: () => setCamera((p) => clampVenueCamera({ ...p, zoom: p.zoom * 1.25 })) },
          { label: "Zoom out", text: "−", action: () => setCamera((p) => clampVenueCamera({ ...p, zoom: p.zoom / 1.25 })) },
          { label: "Center on athlete", text: "◎", action: centerOnSelected },
          { label: "Overview all athletes", text: "⛶", action: () => setCamera(DEFAULT_VENUE_CAMERA) },
        ].map((btn) => (
          <button
            key={btn.label}
            type="button"
            className="map-hud-control"
            aria-label={btn.label}
            onClick={btn.action}
            style={{
              width: 40,
              height: 40,
              borderRadius: 999,
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
              ...typographyStyle("label"),
            }}
          >
            {btn.text}
          </button>
        ))}
      </div>

      {/* Orbit / Pan toggle pill */}
      <button
        type="button"
        className="map-hud-control"
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={`Camera mode: ${interactionMode === "orbit" ? "Orbit" : "Pan"}. Click to switch.`}
        onClick={() => setInteractionMode((m) => (m === "orbit" ? "pan" : "orbit"))}
        style={{
          position: "absolute",
          left: 14,
          bottom: controlsBottom + 16,
          minHeight: 34,
          padding: "0 12px",
          borderRadius: 999,
          cursor: "pointer",
          ...typographyStyle("caption"),
        }}
      >
        {interactionMode === "orbit" ? "Orbit · Drag" : "Pan · Drag"}
      </button>
    </div>
  );
}

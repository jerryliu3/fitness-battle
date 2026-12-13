import { useMapHud } from "./map-hud";
import { useThemeColors } from "../theme";
import { Circle, Ellipse, RadialGradient, Stop, Defs, ClipPath, Image as SvgImage, G, Path, Rect, Text as SvgText } from "react-native-svg";
import {
  COURSE_MARKER_SELECTED_SCALE,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  courseMarkerCenterOffsetY,
  participantAccentColor,
  resolveAthleteInitials,
  type ArenaSceneLane,
} from "@fitness-battle/shared";
import { chartTextProps } from "./section";

export interface AthleteNodeProps {
  mapOverlay?: boolean;
  spherical?: boolean;
  anchorMode?: "center" | "shadow";
  hideCard?: boolean;
  lane: Pick<ArenaSceneLane, "name" | "you" | "avatarUrl"> & {
    initials?: string;
    mystery?: boolean;
    ghost?: boolean;
  };
  x: number;
  y: number;
  detail: string;
  subdetail?: string;
  /** Sub-hour activity: show a live dot beside the recency line. */
  subdetailLive?: boolean;
  prefix: string;
  /** Whether the connected detail popup card + leader line is open. Defaults to false. */
  expanded?: boolean;
  /** Whether to render the circular profile node at (0, 0). Defaults to true. */
  showNode?: boolean;
  /** Whether the circular profile node at (0, 0) is selected/expanded. */
  selected?: boolean;
  /** Base radius of the circular profile node at (0, 0). Defaults to 20. */
  nodeRadius?: number;
  /** Scale multiplier for the circular profile node at (0, 0). Defaults to 1. */
  nodeScale?: number;
  /** Whether this athlete holds focus accent (gold outline) vs silver/secondary. */
  gold?: boolean;
}

const nodeScaleForState = (mystery: boolean | undefined, selected: boolean) => mystery ? 0.8 : selected ? COURSE_MARKER_SELECTED_SCALE : 1;
const SELECTED_HALO = 4;
const NODE_STROKE = 1.6;

export function athleteNodeDiameter(radius: number, mystery: boolean | undefined, selected: boolean) {
  const outsideRadius = radius + (selected ? SELECTED_HALO : NODE_STROKE / 2);
  return Math.ceil(2 * outsideRadius * nodeScaleForState(mystery, selected));
}

/** Pure circular athlete profile node at (0, 0) with optional leader-line detail popup in screen coordinates. */
export function AthleteNode({
  lane: l,
  x,
  y,
  detail,
  subdetail,
  subdetailLive = false,
  prefix,
  expanded = false,
  showNode = true,
  selected = false,
  nodeRadius = 20,
  nodeScale = 1,
  gold = false,
  mapOverlay = false,
  spherical = false,
  anchorMode = "center",
  hideCard = false,
}: AthleteNodeProps) {
  const c = useThemeColors();
  const hud = useMapHud();
  const mapSurface = mapOverlay ? hud.surface : undefined;
  const isActive = selected || (expanded && !hideCard);
  const r = nodeRadius;
  const effectiveScale = nodeScale * nodeScaleForState(l.mystery, isActive);
  const accent = anchorMode === "shadow"
    ? participantAccentColor(isActive || gold)
    : gold
      ? PARTICIPANT_SELECTED_GOLD
      : c.secondary;
  const unselectedStroke = anchorMode === "shadow" ? PARTICIPANT_UNSELECTED_SILVER : c.line;
  const avatarOffsetY = anchorMode === "shadow" ? courseMarkerCenterOffsetY(r, effectiveScale) : 0;
  const initials = resolveAthleteInitials(l.name, l.initials, l.mystery);
  const cleanSubdetail = subdetail?.trim();
  const subdetailText =
    cleanSubdetail && cleanSubdetail.length > 24 ? `${cleanSubdetail.slice(0, 23)}…` : cleanSubdetail;
  const liveDotX = x + 10;
  const cardW = 128;
  const cardH = cleanSubdetail ? 44 : 30;
  const attachX = x + cardW / 2;
  const attachY = y > 0 ? y : y + cardH;

  return (
    <G>
      {expanded && !hideCard && !l.mystery && (detail || cleanSubdetail) ? (
        <G>
          <Path
            d={`M0 0 L${attachX} ${attachY}`}
            fill="none"
            stroke={c.secondary}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
          <Circle cx={attachX} cy={attachY} r={2.6} fill={c.secondary} />
          <Rect x={x} y={y + 2} width={cardW} height={cardH} rx={12} fill={c.ink} opacity={0.14} />
          <Rect
            x={x}
            y={y}
            width={cardW}
            height={cardH}
            rx={12}
            fill={mapSurface?.backgroundColor ?? c.card}
            stroke={mapSurface?.borderColor ?? c.line}
            strokeWidth={1.1}
          />
          {detail ? (
            <SvgText
              {...chartTextProps()}
              x={x + cardW / 2}
              y={y + (cleanSubdetail ? 17 : 19)}
              textAnchor="middle"
              fill={c.ink}
            >
              {detail}
            </SvgText>
          ) : null}
          {subdetailText ? (
            <>
              {subdetailLive ? (
                <Circle cx={liveDotX} cy={y + 32} r={3.2} fill={c.tennis} opacity={0.95} />
              ) : null}
              <SvgText
                {...chartTextProps()}
                x={x + cardW / 2 + (subdetailLive ? 5 : 0)}
                y={y + 33}
                textAnchor="middle"
                fill={mapSurface ? hud.muted : c.fieldTeal}
              >
                {subdetailText}
              </SvgText>
            </>
          ) : null}
        </G>
      ) : null}
      {showNode ? (
        <G>
          {anchorMode === "shadow" ? (
            <G>
              <Ellipse cx={0} cy={0} rx={r * 1.02} ry={r * 0.34} fill="#14181D" opacity={0.14} />
              <Ellipse cx={0} cy={0} rx={r * 0.72} ry={r * 0.24} fill="#14181D" opacity={0.32} />
            </G>
          ) : null}
          <G transform={`translate(0 ${avatarOffsetY}) scale(${effectiveScale})`}>
            {isActive ? <Circle cx={0} cy={0} r={r + SELECTED_HALO} fill={accent} opacity={0.26} /> : null}
            {anchorMode !== "shadow" ? <Circle cx={0} cy={1.5} r={r} fill={c.ink} opacity={0.2} /> : null}
            <Circle cx={0} cy={0} r={r} fill={c.card} />
            {!l.mystery && l.avatarUrl ? (
              <>
                <Defs>
                  <ClipPath id={`${prefix}-node-portrait`}>
                    <Circle cx={0} cy={0} r={r} />
                  </ClipPath>
                </Defs>
                <SvgImage
                  href={{ uri: l.avatarUrl }}
                  x={-r}
                  y={-r}
                  width={r * 2}
                  height={r * 2}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${prefix}-node-portrait)`}
                />
              </>
            ) : r * effectiveScale < 13 && !l.mystery ? (
              <G fill={c.muted}>
                <Circle cx={0} cy={-r * 0.24} r={r * 0.28} />
                <Path
                  d={`M ${(-r * 0.48).toFixed(2)} ${(r * 0.52).toFixed(2)} C ${(-r * 0.42).toFixed(2)} ${(r * 0.14).toFixed(2)} ${(r * 0.42).toFixed(2)} ${(r * 0.14).toFixed(2)} ${(r * 0.48).toFixed(2)} ${(r * 0.52).toFixed(2)} Z`}
                />
              </G>
            ) : (
              <SvgText {...chartTextProps()} x={0} y={4} textAnchor="middle" fill={c.ink}>
                {initials}
              </SvgText>
            )}
            {spherical && (
              <>
                <Defs>
                  <RadialGradient id={`${prefix}-crest-light`} cx="32%" cy="24%" rx="82%" ry="82%">
                    <Stop offset="0%" stopColor="#fff" stopOpacity={l.avatarUrl ? 0.13 : 0.34} />
                    <Stop offset="34%" stopColor="#fff" stopOpacity={0.04} />
                    <Stop offset="58%" stopColor="#132220" stopOpacity={0.04} />
                    <Stop offset="100%" stopColor="#132220" stopOpacity={l.avatarUrl ? 0.2 : 0.33} />
                  </RadialGradient>
                </Defs>
                <Circle r={r} fill={`url(#${prefix}-crest-light)`} />
              </>
            )}
            <Circle
              cx={0}
              cy={0}
              r={r}
              fill="none"
              stroke={isActive ? accent : unselectedStroke}
              strokeWidth={isActive && r >= 14 ? 2.5 : NODE_STROKE}
              strokeDasharray={l.mystery || l.ghost ? "3 3" : undefined}
            />
          </G>
        </G>
      ) : null}
    </G>
  );
}

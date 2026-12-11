
import { colors as appearanceColors } from "@/theme/app-colors";
import {
  COURSE_MARKER_SELECTED_SCALE,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  courseMarkerCenterOffsetY,
  participantAccentColor,
  resolveAthleteInitials,
  type ArenaSceneLane,
} from "@fitness-battle/shared";
import { typographyStyle } from "@/ui/section";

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

/** Pure circular athlete profile node at (0, 0) with optional leader-line detail popup in screen coordinates. */
export function AthleteNode({
  lane: l,
  x,
  y,
  detail,
  subdetail,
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
  const isActive = selected || (expanded && !hideCard);
  const r = nodeRadius;
  const effectiveScale = nodeScale * (l.mystery ? 0.8 : isActive ? COURSE_MARKER_SELECTED_SCALE : 1);
  const accent = anchorMode === "shadow"
    ? participantAccentColor(isActive || gold)
    : gold
      ? PARTICIPANT_SELECTED_GOLD
      : appearanceColors.secondary;
  const unselectedStroke = anchorMode === "shadow" ? PARTICIPANT_UNSELECTED_SILVER : appearanceColors.line;
  const avatarOffsetY = anchorMode === "shadow" ? courseMarkerCenterOffsetY(r, effectiveScale) : 0;
  const initials = resolveAthleteInitials(l.name, l.initials, l.mystery);
  const cleanSubdetail = subdetail?.trim();
  const cardW = 128;
  const cardH = cleanSubdetail ? 44 : 30;
  const attachX = x + cardW / 2;
  const attachY = y > 0 ? y : y + cardH;

  return (
    <g>
      {expanded && !hideCard && !l.mystery && (detail || cleanSubdetail) ? (
        <g>
          <path
            d={`M0 0 L${attachX} ${attachY}`}
            fill="none"
            stroke={appearanceColors.secondary}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx={attachX} cy={attachY} r={2.6} fill={appearanceColors.secondary} />
          <rect x={x} y={y + 2} width={cardW} height={cardH} rx={12} fill={appearanceColors.textSecondary} opacity={0.14} />
          <rect
            x={x}
            y={y}
            width={cardW}
            height={cardH}
            rx={12}
            fill={mapOverlay ? `var(--map-hud-fill, ${appearanceColors.card})` : appearanceColors.card}
            stroke={mapOverlay ? `var(--map-hud-edge, ${appearanceColors.line})` : appearanceColors.line}
            strokeWidth={1.1}
          />
          {detail ? (
            <text
              style={typographyStyle("caption")}
              x={x + cardW / 2}
              y={y + (cleanSubdetail ? 17 : 19)}
              textAnchor="middle"
              fill={appearanceColors.ink}
            >
              {detail}
            </text>
          ) : null}
          {cleanSubdetail ? (
            <text
              style={typographyStyle("caption")}
              x={x + cardW / 2}
              y={y + 33}
              textAnchor="middle"
              fill={mapOverlay ? `var(--map-hud-muted, ${appearanceColors.fieldTeal})` : appearanceColors.fieldTeal}
            >
              {cleanSubdetail.length > 18 ? `${cleanSubdetail.slice(0, 17)}…` : cleanSubdetail}
            </text>
          ) : null}
        </g>
      ) : null}
      {showNode ? (
        <g>
          {anchorMode === "shadow" ? (
            <g>
              <ellipse cx={0} cy={0} rx={r * 1.02} ry={r * 0.34} fill="#14181D" opacity={0.14} />
              <ellipse cx={0} cy={0} rx={r * 0.72} ry={r * 0.24} fill="#14181D" opacity={0.32} />
            </g>
          ) : null}
          <g transform={`translate(0 ${avatarOffsetY}) scale(${effectiveScale})`}>
            {isActive ? <circle cx={0} cy={0} r={r + 4} fill={accent} opacity={0.26} /> : null}
            {anchorMode !== "shadow" ? <circle cx={0} cy={1.5} r={r} fill={appearanceColors.ink} opacity={0.2} /> : null}
            <circle cx={0} cy={0} r={r} fill={appearanceColors.card} />
            {!l.mystery && l.avatarUrl ? (
              <>
                <defs>
                  <clipPath id={`${prefix}-node-portrait`}>
                    <circle cx={0} cy={0} r={r} />
                  </clipPath>
                </defs>
                <image
                  href={l.avatarUrl}
                  x={-r}
                  y={-r}
                  width={r * 2}
                  height={r * 2}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${prefix}-node-portrait)`}
                />
              </>
            ) : (
              <text style={typographyStyle("caption")} x={0} y={4} textAnchor="middle" fill={appearanceColors.ink}>
                {initials}
              </text>
            )}
            {spherical && (
              <>
                <defs>
                  <radialGradient id={`${prefix}-crest-light`} cx="32%" cy="24%" r="82%">
                    <stop offset="0%" stopColor="#fff" stopOpacity={l.avatarUrl ? 0.13 : 0.34} />
                    <stop offset="34%" stopColor="#fff" stopOpacity={0.04} />
                    <stop offset="58%" stopColor="#132220" stopOpacity={0.04} />
                    <stop offset="100%" stopColor="#132220" stopOpacity={l.avatarUrl ? 0.2 : 0.33} />
                  </radialGradient>
                </defs>
                <circle r={r} fill={`url(#${prefix}-crest-light)`} />
              </>
            )}
            <circle
              cx={0}
              cy={0}
              r={r}
              fill="none"
              stroke={isActive ? accent : unselectedStroke}
              strokeWidth={isActive && r >= 14 ? 2.5 : 1.6}
              strokeDasharray={l.mystery || l.ghost ? "3 3" : undefined}
            />
          </g>
        </g>
      ) : null}
    </g>
  );
}

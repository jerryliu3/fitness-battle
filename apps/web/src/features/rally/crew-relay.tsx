"use client";
import { colors as appearanceColors } from "@/theme/app-colors";

import { useAppearanceMode } from "@/theme/appearance-provider";
import { UserAvatar } from "@/ui/user-avatar";
import { typographyStyle, AppText, AppParagraph } from "@/ui/section";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  buildCrewOvalScene,
  buildCrewRelayViewState,
  crewWeekRelay,
  OVAL_VIEWBOX_HEIGHT,
  OVAL_VIEWBOX_WIDTH,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  type CrewWeekRelayInput,
  type CrewRelayModel,
  type SportId,
  type UnitSystem,
} from "@fitness-battle/shared";

type Props = CrewWeekRelayInput & {
  model?: CrewRelayModel;
  units?: UnitSystem;
  userId?: string;
  compact?: boolean;
  collectiveGold?: boolean;
  selectedMemberId?: string | null;
  onSelectMember?: (id: string) => void;
};

export function CrewRelay(props: Props) {
  const { members, sport, units, userId, compact, collectiveGold = compact, selectedMemberId } = props;
  const dark = useAppearanceMode() === "dark";
  const [selected, setSelected] = useState("");
  const [width, setWidth] = useState(320);
  const host = useRef<HTMLDivElement>(null);
  const prefix = useId();
  const relay = crewWeekRelay(props);
  if (props.model) relay.model = props.model;
  const activeSelected = selectedMemberId !== undefined ? (selectedMemberId ?? "") : selected;
  const view = buildCrewRelayViewState(relay, {
    selected: activeSelected,
    userId,
    containerWidth: width,
    scenePrefix: prefix,
    sport: sport as SportId,
    units,
    compact,
    collectiveGold: Boolean(collectiveGold),
    dark,
  });

  useEffect(() => {
    if (
      selectedMemberId === undefined &&
      selected &&
      !view.model.segments.some((segment) => segment.id === selected)
    ) {
      setSelected("");
    }
  }, [view.segmentKey, selectedMemberId, selected, view.model.segments]);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const volume = view.volume;
  const oval = buildCrewOvalScene(view.model, view.target);
  const deckShadow = dark ? "#181c26" : "#d8d3c6";
  const deckSurface = dark ? "#232836" : "#efece4";
  const deckStroke = dark ? "rgba(255,255,255,0.1)" : "#dcd6c8";
  const laneStroke = dark ? "rgba(255,255,255,0.14)" : "#ffffff";
  const infieldFill = dark ? "#131722" : "#f8f7f3";
  const goldGradId = `${prefix}-oval-gold`;

  return (
    <div ref={host} className="crew-dimensional-relay">
      {!props.compact && <div className="crew-relay-context">
        <span>{view.label}</span>
        {view.target ? (
          <AppText role="value">{volume(view.target)}</AppText>
        ) : null}
      </div>}
      <div
        className="club-crew-oval-wrap"
        style={{ aspectRatio: `${OVAL_VIEWBOX_WIDTH} / ${OVAL_VIEWBOX_HEIGHT}` }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${OVAL_VIEWBOX_WIDTH} ${OVAL_VIEWBOX_HEIGHT}`}
          role="img"
          aria-label={`${volume(view.model.total)} together${view.target ? ` of ${volume(view.target)} target` : "; target unavailable"}`}
        >
          <defs>
            <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f8d873" />
              <stop offset="100%" stopColor={PARTICIPANT_SELECTED_GOLD} />
            </linearGradient>
          </defs>
          <path d={oval.outerDeckShadowPath} fill={deckShadow} />
          <path d={oval.outerDeckPath} fill={deckSurface} stroke={deckStroke} strokeWidth={1.2} />
          <path d={oval.innerCutoutPath} fill={infieldFill} stroke={deckStroke} strokeWidth={1} />
          <path d={oval.laneMidPath} fill="none" stroke={laneStroke} strokeWidth={1.25} strokeDasharray="6 5" />
          {oval.progressPath ? (
            <path d={oval.progressPath} fill="none" stroke={`url(#${goldGradId})`} strokeWidth={9} strokeLinecap="round" />
          ) : null}
          <line
            x1={oval.finishInner.x}
            y1={oval.finishInner.y}
            x2={oval.finishOuter.x}
            y2={oval.finishOuter.y}
            stroke={dark ? "#e2e8f0" : "#1f2937"}
            strokeWidth={4}
            strokeDasharray="3 3"
          />
          {!props.compact && view.target ? (
            <text
              style={typographyStyle("caption")}
              x={oval.finishOuter.x}
              y={Math.max(14, oval.finishOuter.y - 8)}
              textAnchor="middle"
              fill={appearanceColors.textSecondary}
            >
              FINISH · {volume(view.target)}
            </text>
          ) : null}
        </svg>
        {oval.pins.filter((p) => Boolean(props.compact) || p.value > 0).map((p) => {
          const m = view.model.segments.find((segment) => segment.id === p.id);
          if (!m) return null;
          const person = members.find((member) => member.user_id === p.id);
          const isSelected = collectiveGold ? activeSelected === p.id : view.member?.id === p.id;
          return (
            <button
              type="button"
              className={`club-crew-marker club-crew-oval-pin${props.compact ? " is-compact" : ""}`}
              key={p.id}
              style={{
                left: `${(p.x / OVAL_VIEWBOX_WIDTH) * 100}%`,
                top: `${(p.y / OVAL_VIEWBOX_HEIGHT) * 100}%`,
              }}
              aria-pressed={isSelected}
              aria-label={`${m.name}, ${volume(m.value)}`}
              onClick={() => { if (selectedMemberId === undefined) setSelected(p.id); props.onSelectMember?.(p.id); }}
            >
              <span
                className="crew-member-photo"
                style={{
                  border: `${props.compact ? 2 : 2.5}px solid ${
                    isSelected ? PARTICIPANT_SELECTED_GOLD : p.value > 0 ? "var(--card)" : PARTICIPANT_UNSELECTED_SILVER
                  }`,
                }}
              >
                <UserAvatar src={person?.avatar_url} name={m.name} size={props.compact ? 28 : 34} />
              </span>
            </button>
          );
        })}
      </div>
      {!props.compact && view.empty ? (
        <AppParagraph typographyRole="caption" className="fb-note">
          No one has logged activity this week yet.
        </AppParagraph>
      ) : !props.compact && view.member ? (
        <AppParagraph
          typographyRole="body"
          className="crew-member-receipt"
          aria-live="polite"
        >
          <AppText role="row">{view.member.name}</AppText>
          <span>
            {volume(view.member.value)} · {(view.member.share * 100).toFixed(1)}%
            of recorded crew activity · {view.member.sessions}{" "}
            {view.member.sessions === 1 ? "session" : "sessions"}
          </span>
        </AppParagraph>
      ) : null}
      {!props.compact && view.rosterFootnote ? (
        <AppParagraph typographyRole="caption" className="fb-note">
          {view.rosterFootnote}
        </AppParagraph>
      ) : null}
      {!props.compact && view.target ? (
        <AppParagraph typographyRole="caption" className="fb-note">
          {view.model.remaining
            ? `${volume(view.model.remaining)} ${view.kind === "baseline" ? "to match last week" : "to the target"}`
            : view.model.total > view.target
              ? `${volume(view.model.total - view.target)} beyond ${view.kind === "baseline" ? "last week" : "the target"}`
              : "Target reached together."}
        </AppParagraph>
      ) : null}
    </div>
  );
}

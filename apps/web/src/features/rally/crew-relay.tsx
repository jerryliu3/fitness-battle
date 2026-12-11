"use client";
import { colors as appearanceColors } from "@/theme/app-colors";

import { useAppearanceMode } from "@/theme/appearance-provider";
import { UserAvatar } from "@/ui/user-avatar";
import { typographyStyle, AppText, AppParagraph } from "@/ui/section";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  buildCrewRelayViewState,
  crewWeekRelay,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  type CrewWeekRelayInput,
  type CrewRelayModel,
  type SportId,
  type UnitSystem,
} from "@fitness-battle/shared";
import { drawFieldNode as drawFieldNodeDom } from "@/features/field/components/field-course";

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


  return (
    <div ref={host} className="crew-dimensional-relay">
      {!props.compact && <div className="crew-relay-context">
        <span>{view.label}</span>
        {view.target ? (
          <AppText role="value">{volume(view.target)}</AppText>
        ) : null}
      </div>}
      <div className="club-crew-track-scroll">
        <div
          className="club-crew-track"
          style={{ width: view.width, height: view.scene.height }}
        >
          <svg
            width={view.width}
            height={view.scene.height}
            viewBox={`0 0 ${view.width} ${view.scene.height}`}
            role="img"
            aria-label={`${volume(view.model.total)} together${view.target ? ` of ${volume(view.target)} target` : "; target unavailable"}`}
          >
            {view.scene.ground.map(drawFieldNodeDom)}
            {view.scene.segments.map((s) => (
              <g key={s.id}>{s.nodes.map(drawFieldNodeDom)}</g>
            ))}
            {view.scene.finish.map(drawFieldNodeDom)}
            {!props.compact && view.target ? (
              <text
                style={typographyStyle("caption")}
                x={Math.max(
                  64,
                  Math.min(
                    view.width - 64,
                    (view.scene.finishX ?? 0) + 12,
                  ),
                )}
                y={222}
                textAnchor="middle"
                fill={appearanceColors.textSecondary}
              >
                FINISH · {volume(view.target)}
              </text>
            ) : !props.compact ? (
              <text
                style={typographyStyle("caption")}
                x={view.width / 2}
                y={222}
                textAnchor="middle"
                fill={appearanceColors.textSecondary}
              >
                A shared target has not been set
              </text>
            ) : null}
          </svg>
          {view.scene.people.map((p) => {
            const m = view.model.segments.find((segment) => segment.id === p.id)!;
            const person = members.find((member) => member.user_id === p.id);
            const isSelected = collectiveGold ? activeSelected === p.id : view.member?.id === p.id;
            return (
              <button
                type="button"
                className={`club-crew-marker${props.compact ? " is-compact" : ""}`}
                key={p.id}
                style={{ left: p.x - (props.compact ? 22 : 28), top: p.y }}
                aria-pressed={isSelected}
                aria-label={`${m.name}, ${volume(m.value)}`}
                onClick={() => { if (selectedMemberId === undefined) setSelected(p.id); props.onSelectMember?.(p.id); }}
              >
                <span
                  className="crew-member-photo"
                  style={{
                    border: `${props.compact ? 2 : 3}px solid ${
                      collectiveGold
                        ? (isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER)
                        : isSelected ? appearanceColors.ink : p.color
                    }`,
                  }}
                >
                  <UserAvatar src={person?.avatar_url} name={m.name} size={props.compact ? 30 : 34} />
                </span>
                {!props.compact && <>
                  <b>{m.name.split(" ")[0]}</b>
                  <AppText as="small" role="caption" secondary>
                    {volume(m.value)}
                  </AppText>
                </>}
              </button>
            );
          })}
        </div>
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

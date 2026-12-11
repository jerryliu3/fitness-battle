"use client";

import type { ReactNode } from "react";
import {
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  formatImmersiveScore,
  rankSymbolForScore,
  standingsBar,
} from "@fitness-battle/shared";
import { PolishedRacer } from "@/features/brand/polished-racer";
import { RankAvatar } from "@/ui/rank-symbol";

export interface StandingsRowItem {
  id: string;
  name: string;
  avatarUrl?: string | null;
  you?: boolean;
  value: number;
}

/** Shared ranked athlete standings list used in both Compete and Overtake Replay. */
export function StandingsList<T extends StandingsRowItem>({
  ranked,
  unit,
  scores = {},
  selectedId,
  onSelectAthlete,
  onOpenProfile,
  footer,
}: {
  ranked: readonly T[];
  unit: string;
  scores?: Readonly<Record<string, number | undefined>>;
  selectedId?: string | null;
  onSelectAthlete?: (lane: T) => void;
  onOpenProfile?: (lane: T, rank: number) => void;
  footer?: ReactNode;
}) {
  const leaderValue = Math.max(ranked[0]?.value ?? 0, 0.0001);
  const placeOf = (value: number) => 1 + ranked.filter((lane) => lane.value > value).length;

  return (
    <div className="focus-standings-bars" role="list">
      {ranked.map((lane) => {
        const rank = placeOf(lane.value);
        const bar = standingsBar(lane.value, leaderValue, rank);
        const elo = scores[lane.id];
        const isSelected = Boolean(selectedId && lane.id === selectedId);
        return (
          <div
            key={lane.id}
            role="listitem"
            className={
              isSelected
                ? "focus-standing-bar-row is-selected"
                : "focus-standing-bar-row"
            }
            onClick={onSelectAthlete ? () => onSelectAthlete(lane) : undefined}
            tabIndex={onSelectAthlete ? 0 : undefined}
            onKeyDown={
              onSelectAthlete
                ? (event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      onSelectAthlete(lane);
                    }
                  }
                : undefined
            }
          >
            <span className="focus-standing-rank">{rank}</span>
            <button
              type="button"
              aria-label={`Open ${lane.name}'s profile`}
              onClick={
                onOpenProfile
                  ? (event) => {
                      event.stopPropagation();
                      onOpenProfile(lane, rank);
                    }
                  : undefined
              }
              disabled={!onOpenProfile}
              style={{
                border: 0,
                padding: 0,
                background: "transparent",
                cursor: onOpenProfile ? "pointer" : "default",
                overflow: "visible",
              }}
            >
              <RankAvatar
                rank={rankSymbolForScore(elo)}
                src={lane.avatarUrl}
                name={lane.name}
                size={36}
                fallback={
                  <svg
                    className="focus-standing-avatar"
                    width="24"
                    height="32"
                    viewBox="-40 -50 80 100"
                    aria-hidden="true"
                  >
                    <PolishedRacer
                      x={0}
                      y={0}
                      you={Boolean(lane.you)}
                      gold={isSelected}
                      showWake={false}
                    />
                  </svg>
                }
              />
            </button>
            <div className="focus-standing-bar-content">
              <div className="focus-standing-bar-top">
                <div className="focus-standing-identity">
                  <div className="focus-standing-name-row">
                    <strong className="focus-standing-name">
                      {lane.name}
                    </strong>
                    {lane.you ? <span className="focus-standing-you-tag">You</span> : null}
                  </div>
                  <small className="focus-standing-elo">{elo ?? "—"} Effort Score</small>
                </div>
                <div className="focus-standing-metrics">
                  <strong>{formatImmersiveScore(lane.value, unit)}</strong>
                </div>
              </div>
              <div className="focus-standing-bar-track" aria-hidden="true">
                <div
                  className={isSelected ? "focus-standing-bar-fill is-selected" : "focus-standing-bar-fill"}
                  style={{
                    width: `${bar.percent}%`,
                    background: isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER,
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
      {footer}
    </div>
  );
}

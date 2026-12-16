"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { CompeteState, CompetitionReplaySelection } from "@fitness-battle/shared";
import { useFieldTimeline, type FieldTimelineState } from "@/features/replay/use-field-timeline";
import { FieldTimeline } from "@/features/replay/field-timeline";
const Context = createContext<FieldTimelineState | undefined>(undefined);
export const useCompetitionTimeline = () => useContext(Context);

function CompetitionTimelineScope({
  state,
  selection,
  active,
  replay,
  children,
}: {
  state: CompeteState;
  selection: CompetitionReplaySelection;
  active: boolean;
  replay: boolean;
  children: ReactNode;
}) {
  const timeline = useFieldTimeline(state, selection, active, replay);
  return <Context.Provider value={timeline}>{children}</Context.Provider>;
}

export function CompetitionTimelineProvider({ state, selection, active, replay = false, children }: { state: CompeteState; selection: CompetitionReplaySelection; active: boolean; replay?: boolean; children: ReactNode }) {
  return (
    <CompetitionTimelineScope state={state} selection={selection} active={active} replay={replay}>
      {children}
    </CompetitionTimelineScope>
  );
}
export function CompetitionTimelineControls({ floating = false }: { floating?: boolean } = {}) {
  const timeline = useCompetitionTimeline();
  return timeline ? <FieldTimeline timeline={timeline} floating={floating} /> : null;
}
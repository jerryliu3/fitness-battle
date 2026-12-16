import { createContext, useContext, type ReactNode } from "react";
import type { CompeteState, CompetitionReplaySelection } from "@fitness-battle/shared";
import { useFieldTimeline, type FieldTimelineState } from "./use-field-timeline";
import { FieldTimeline } from "./field-timeline";
const Context = createContext<FieldTimelineState | undefined>(undefined);
export const useCompetitionTimeline = () => useContext(Context);

function CompetitionTimelineScope({
  state,
  selection,
  enabled,
  active,
  replay,
  children,
}: {
  state: CompeteState | undefined;
  selection: CompetitionReplaySelection;
  enabled: boolean;
  active: boolean;
  replay: boolean;
  children: ReactNode;
}) {
  const timeline = useFieldTimeline(enabled ? state : undefined, selection, enabled && active, replay);
  return <Context.Provider value={enabled ? timeline : undefined}>{children}</Context.Provider>;
}

export function CompetitionTimelineProvider({ state, selection, enabled, active, replay = false, children }: { state: CompeteState; selection: CompetitionReplaySelection; enabled: boolean; active: boolean; replay?: boolean; children: ReactNode }) {
  return (
    <CompetitionTimelineScope state={state} selection={selection} enabled={enabled} active={active} replay={replay}>
      {children}
    </CompetitionTimelineScope>
  );
}
export function CompetitionTimelineControls({ floating = false }: { floating?: boolean } = {}) {
  const timeline = useCompetitionTimeline();
  return timeline ? <FieldTimeline timeline={timeline} compact floating={floating} /> : null;
}
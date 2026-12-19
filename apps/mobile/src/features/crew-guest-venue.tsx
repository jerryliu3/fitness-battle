import { useState } from "react";
import { ClubhouseCover } from "../ui/clubhouse-cover";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { CrewVenue } from "./crew-venue";

const emptyGuestModel = (reduced: boolean) => ({
  type: "crew-scene" as const,
  lanes: false,
  profileAction: false,
  comparisonOpen: false,
  progress: 0,
  finish: null,
  selected: null,
  reducedMotion: reduced,
  members: [] as { id: string; name: string; label: string; fraction: number }[],
});

/** Crew entry preview with no members on the lane. */
export function CrewGuestVenue({ onParentScrollLock }: { onParentScrollLock?: (locked: boolean) => void } = {}) {
  const reduced = useReducedMotion();
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) {
    return <ClubhouseCover />;
  }
  return (
    <CrewVenue
      model={emptyGuestModel(reduced)}
      onSelect={() => {}}
      onViewProfile={() => {}}
      onToggleComparison={() => {}}
      onUnavailable={() => setUnavailable(true)}
      onParentScrollLock={onParentScrollLock}
    />
  );
}

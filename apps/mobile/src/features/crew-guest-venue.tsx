import { useState } from "react";
import { View } from "react-native";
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

/** Signed-out crew tab: clubhouse scene with no members on the lane. */
export function CrewGuestVenue() {
  const reduced = useReducedMotion();
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) {
    return <View style={{ height: 200 }} />;
  }
  return (
    <CrewVenue
      model={emptyGuestModel(reduced)}
      onSelect={() => {}}
      onViewProfile={() => {}}
      onToggleComparison={() => {}}
      onUnavailable={() => setUnavailable(true)}
    />
  );
}
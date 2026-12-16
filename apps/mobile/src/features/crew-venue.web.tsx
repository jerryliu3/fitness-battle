import { CrewScene } from "@fitness-battle/pursuit/crew-scene";
import { CrewVenueGestureShell } from "../ui/crew-venue-gesture-shell";
import type { CrewVenueProps } from "./crew-venue";

export function CrewVenue({
  model,
  onSelect,
  onViewProfile,
  onToggleComparison,
  onUnavailable,
}: CrewVenueProps) {
  return (
    <CrewVenueGestureShell style={{ height: 310 }}>
      <CrewScene
        model={model}
        onSelect={onSelect}
        onViewProfile={onViewProfile}
        onToggleComparison={onToggleComparison}
        onUnavailable={onUnavailable}
      />
    </CrewVenueGestureShell>
  );
}
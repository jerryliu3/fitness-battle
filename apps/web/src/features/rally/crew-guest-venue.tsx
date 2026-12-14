"use client";

import { CrewScene } from "@fitness-battle/pursuit/crew-scene";
import { useReducedMotion } from "motion/react";

export function CrewGuestVenue() {
  const reduced = useReducedMotion();
  return (
    <div className="focus-card" style={{ padding: 0, overflow: "hidden", marginBottom: 16 }}>
      <div style={{ height: 310 }}>
        <CrewScene
          model={{
            type: "crew-scene",
            lanes: false,
            profileAction: false,
            comparisonOpen: false,
            progress: 0,
            finish: null,
            selected: null,
            reducedMotion: Boolean(reduced),
            members: [],
          }}
          onSelect={() => {}}
          onViewProfile={() => {}}
          onToggleComparison={() => {}}
          onUnavailable={() => {}}
        />
      </div>
    </div>
  );
}
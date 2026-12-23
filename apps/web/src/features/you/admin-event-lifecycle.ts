import { specialEventPhase, type SpecialEventEdition } from "@fitness-battle/shared";

export const EVENT_PHASES = ["Active", "Registration", "Upcoming", "Registration locked", "Ended · awaiting settlement", "Draft", "Settled"] as const;
export type AdminEventPhase = typeof EVENT_PHASES[number];

export function adminEventPhase(edition: Pick<SpecialEventEdition, "published" | "settledAt" | "registrationOpensAt" | "registrationClosesAt" | "startsAt" | "endsAt">, now: Date): AdminEventPhase {
  if (edition.settledAt) return "Settled";
  if (!edition.published) return "Draft";
  if (now.getTime() >= Date.parse(edition.endsAt)) return "Ended · awaiting settlement";
  const phase = specialEventPhase(edition, now);
  if (phase === "active") return "Active";
  if (phase === "registering") return "Registration";
  if (phase === "locked") return "Registration locked";
  return "Upcoming";
}

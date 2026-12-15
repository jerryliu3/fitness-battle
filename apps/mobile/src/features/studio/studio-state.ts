import { countsForTraining, type CompeteState, type SportId } from "@fitness-battle/shared";

type Equipment = Exclude<SportId, "walking"> | "none";

export interface StudioVisualState {
  primary: Equipment;
  secondary: Equipment;
  active: boolean;
  reduced: boolean;
  focus: number | null;
}

export const studioPanels = ["Daily Rhythm", "Weekly training", "Recovery", "Latest activity", "Competition"] as const;

function equipment(sport?: SportId): Equipment {
  return sport && sport !== "walking" ? sport : "none";
}

export function studioTraining(state: CompeteState, now: Date) {
  return state.activities.filter(activity => {
    const start = Date.parse(activity.startedAt);
    return countsForTraining(activity) && activity.movingSec > 0 && start + activity.movingSec * 1000 <= now.getTime();
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export function studioEquipment(state: CompeteState, sessions: ReturnType<typeof studioTraining>, registeredSport?: SportId) {
  const optedIn = state.ratings.filter(rating => rating.optedIn);
  const featured = optedIn.find(rating => rating.sport === state.primary) ?? optedIn[0];
  const primary = equipment(registeredSport ?? featured?.sport ?? (state.onboardingCompleted ? state.primary : sessions[0]?.sport));
  const secondary = equipment(sessions[0]?.sport ?? (state.onboardingCompleted && state.primary === "running" ? "running" : undefined));
  return { featured, primary, secondary };
}

import { createRaceCourse } from "./race-course";
import type { CompetitionMoment, CompetitionReplayTuning } from "./competition-moments";
import { ONBOARDING_PORTRAITS } from "./onboarding-journey";
import type { SportId } from "./compete/sports";

export const ONBOARDING_REPLAY_TUNING = {
  durationMs: 8000, slowdownWeight: 6, zoomBoost: .6,
} as const satisfies CompetitionReplayTuning;

export function onboardingSampleWorkoutCopy(sport: SportId = "running") {
  switch (sport) {
    case "cycling":
      return {
        activity: "5 km ride · 10:15",
        resultHeadline: "You passed Alex · 2nd → 1st",
        resultDetail: "Sample 5 km ride moved you into 1st place.",
      };
    case "walking":
      return {
        activity: "5,000 steps today",
        resultHeadline: "You passed Alex · 2nd → 1st",
        resultDetail: "Sample 5,000 steps moved you into 1st place.",
      };
    case "strength":
      return {
        activity: "60 min workout",
        resultHeadline: "You passed Alex · 2nd → 1st",
        resultDetail: "Sample 60 min workout moved you into 1st place.",
      };
    default:
      return {
        activity: "5 km run · 24:58",
        resultHeadline: "You passed Alex · 2nd → 1st",
        resultDetail: "Sample 5 km run moved you into 1st place.",
      };
  }
}

/** An illustrative public course and two fictional racers; never applied to account state. */
export const onboardingOvertakeCourse = createRaceCourse("First overtake", [[-73.974,40.764],[-73.970,40.770],[-73.965,40.773]]);

const ONBOARDING_TRAILING_RIVALS = [
  { id: "maya", name: "Maya", initials: "M", avatarUrl: ONBOARDING_PORTRAITS.maya, value: 0.9 },
  { id: "leo", name: "Leo", initials: "L", avatarUrl: ONBOARDING_PORTRAITS.leo, value: 0.8 },
  { id: "priya", name: "Priya", initials: "P", avatarUrl: ONBOARDING_PORTRAITS.priya, value: 0.7 },
  { id: "noah", name: "Noah", initials: "N", avatarUrl: ONBOARDING_PORTRAITS.noah, value: 0.6 },
  { id: "hana", name: "Hana", initials: "H", avatarUrl: ONBOARDING_PORTRAITS.hana, value: 0.5 },
  { id: "owen", name: "Owen", initials: "O", avatarUrl: ONBOARDING_PORTRAITS.owen, value: 0.4 },
  { id: "sofia", name: "Sofia", initials: "S", avatarUrl: ONBOARDING_PORTRAITS.sofia, value: 0.2 },
  { id: "jonah", name: "Jonah", initials: "J", avatarUrl: ONBOARDING_PORTRAITS.jonah, value: 0.1 },
] as const;

export function createOnboardingOvertakeMoment(name = "Athlete", sport: SportId = "running", avatarUrl?: string): CompetitionMoment {
  const athleteName = name.trim() || "Athlete";
  const unit = sport === "walking" ? "steps" : sport === "strength" ? "hrs" : "km";
  const base = sport === "walking" ? 1000 : 1;
  const delta = sport === "walking" ? 5000 : sport === "strength" ? 1 : 5;
  const youBefore = base;
  const youAfter = youBefore + delta;
  const alexValue = youBefore + delta / 2;
  const wave = [
    { id: "alex", name: "Alex", initials: "A", avatarUrl: ONBOARDING_PORTRAITS.alex, value: alexValue, overtaken: true },
    ...ONBOARDING_TRAILING_RIVALS.map((rival) => ({ ...rival, value: rival.value * base, overtaken: false })),
  ];
  return {
    id: `onboarding-overtake:${sport}`, sport, unit,
    lanes: [
      { id: "you", name: athleteName, initials: athleteName.slice(0, 2).toUpperCase(), you: true, avatarUrl, value: youAfter },
      ...wave.map(({ id, name, initials, avatarUrl, value }) => ({ id, name, initials, avatarUrl, value })),
    ],
    plan: {
      youId: "you", youBefore, youAfter, rankBefore: 2, rankAfter: 1,
      hasOvertake: true, anyRivalMoved: false, overtakenIds: ["alex"], rivalSlideEnd: 0, durationMs: 6000,
      rivals: Object.fromEntries(wave.map(({ id, name, value, overtaken }) => [
        id, { id, name, startValue: value, endValue: value, moved: false, overtaken },
      ])),
    },
  };
}


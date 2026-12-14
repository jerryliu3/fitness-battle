import type { EffortHistoryRange, ScoreTrack, SportId, TrainingRange } from "@fitness-battle/shared";
import { trainingSportSingleChoiceOptions } from "@fitness-battle/shared";

export const TRAINING_SPORT_CHOICES = trainingSportSingleChoiceOptions();

export const SCORE_TRACK_CHOICES: readonly { value: ScoreTrack; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "verified", label: "GPS tracked" },
];

export const EFFORT_RANGE_CHOICES: readonly { value: EffortHistoryRange; label: string }[] = [
  { value: "fourWeeks", label: "1 month" },
  { value: "twelveWeeks", label: "3 months" },
  { value: "twentyFourWeeks", label: "6 months" },
  { value: "year", label: "1 year" },
];

export const VOLUME_RANGE_CHOICES: readonly { value: TrainingRange; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

export const JOURNEY_HORIZON_CHOICES: readonly {
  value: "week" | "month" | "year";
  label: string;
}[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

export type TrainingSportChoice = SportId | "all";
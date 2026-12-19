import { OPEN_LINE_RANGES, type EffortHistoryRange, type OpenLineRange, type TrainingRange } from "@fitness-battle/shared";
import { FocusSegments } from "../ui/focus";
import { EFFORT_RANGE_CHOICES, VOLUME_RANGE_CHOICES } from "./progress-filters";

export function OpenLineRangeToggle({ value, onChange, includeYear = true, calendar = false }: { value: OpenLineRange; onChange: (range: OpenLineRange) => void; includeYear?: boolean; calendar?: boolean }) {
  const options = OPEN_LINE_RANGES
    .filter((option) => includeYear || option.value !== "year")
    .map((option) => ({
      value: option.value,
      label: calendar && option.value === "fourWeeks" ? "1M" : option.label,
      accessibilityLabel: calendar && option.value === "fourWeeks" ? "One month" : option.ariaLabel,
    }));
  return <FocusSegments compact label="Chart range" value={value} options={options} onChange={onChange} />;
}

export function ChartRangeToggle({ value, onChange }: { value: TrainingRange; onChange: (range: TrainingRange) => void }) {
  return <OpenLineRangeToggle calendar value={value === "month" ? "fourWeeks" : value} onChange={next => onChange(next === "fourWeeks" ? "month" : next)} />;
}

export function EffortHistoryRangeToggle({
  value,
  onChange,
}: {
  value: EffortHistoryRange;
  onChange: (range: EffortHistoryRange) => void;
}) {
  const options = EFFORT_RANGE_CHOICES.map((choice) => ({
    value: choice.value,
    label: choice.value === "fourWeeks" ? "1M" : choice.value === "twelveWeeks" ? "3M" : choice.value === "twentyFourWeeks" ? "6M" : "1Y",
    accessibilityLabel: choice.label,
  }));
  return <FocusSegments compact label="Effort time range" value={value} options={options} onChange={onChange} />;
}

export function TrainingVolumeRangeToggle({
  value,
  onChange,
}: {
  value: TrainingRange;
  onChange: (range: TrainingRange) => void;
}) {
  const options = VOLUME_RANGE_CHOICES.map((choice) => ({
    value: choice.value,
    label: choice.value === "week" ? "Week" : choice.value === "month" ? "Month" : "Year",
    accessibilityLabel: choice.label,
  }));
  return <FocusSegments compact label="Volume time range" value={value} options={options} onChange={onChange} />;
}

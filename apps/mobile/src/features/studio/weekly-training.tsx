import { accountTimeZone, dayKey, shiftZonedDay, weeklyPeriodBounds, type Activity, type CompeteState } from "@fitness-battle/shared";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path, Polygon, Polyline, Rect } from "react-native-svg";
import { useThemeColors } from "../../theme";
import { AppText, TextAction } from "../../ui/section";

const hours = (seconds: number) => (seconds / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 });

export function WeeklyTraining({ state, now, sessions, onProgress }: {
  state: CompeteState; now: Date; sessions: Activity[]; onProgress: () => void;
}) {
  const c = useThemeColors();
  const [blocks, setBlocks] = useState(false);
  const [selected, setSelected] = useState<number>();
  const zone = accountTimeZone(state);
  const { startsAt } = weeklyPeriodBounds(now, zone);
  const byDay = new Map<string, number>();
  for (const session of sessions) {
    const day = dayKey(new Date(session.startedAt), zone);
    byDay.set(day, (byDay.get(day) ?? 0) + session.movingSec);
  }
  let current = 0;
  let prior = 0;
  const today = dayKey(now, zone);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftZonedDay(startsAt, index, zone);
    const key = dayKey(date, zone);
    const value = byDay.get(key) ?? 0;
    current += value;
    prior += byDay.get(dayKey(shiftZonedDay(date, -7, zone), zone)) ?? 0;
    return { date, value, current, prior, elapsed: key <= today, x: 22 + index * 44 };
  });
  const max = Math.max(current, prior, 3600);
  const y = (value: number) => 104 - value / max * 91;
  const currentDays = days.filter(day => day.elapsed);
  const focus = selected === undefined ? currentDays.at(-1) : days[selected];
  const comparison = days[currentDays.length - 1]?.prior ?? 0;

  return <View style={{ gap: 6 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
      <AppText role="value">{hours(current)} hrs</AppText>
      <TextAction label={blocks ? "Show line" : "Show blocks"} accessibilityLabel={blocks ? "Show line" : "Show blocks"} onPress={() => setBlocks(!blocks)} />
    </View>
    <AppText role="caption" secondary>{hours(comparison)} hrs through the same weekday last week</AppText>
    <Svg width="100%" height={100} viewBox="0 0 308 119" aria-hidden>
      <Path d="M0 104H308" stroke={c.line} />
      <Polyline points={days.map(day => `${day.x},${y(day.prior)}`).join(" ")} fill="none" stroke={c.muted} strokeWidth={1.5} strokeDasharray="4 4" />
      {blocks ? currentDays.map(day => {
        const top = y(day.current);
        const x = day.x - 10;
        return <TrainingBlock key={day.x} x={x} top={top} fill={day === focus ? c.podiumGold : c.muted} edge={c.ink} />;
      }) : <>
        <Polyline points={currentDays.map(day => `${day.x},${y(day.current)}`).join(" ")} fill="none" stroke={c.ink} strokeWidth={2.5} />
        {currentDays.map(day => <Circle key={day.x} cx={day.x} cy={y(day.current)} r={day === focus ? 5 : 2.5} fill={day === focus ? c.podiumGold : c.ink} />)}
      </>}
    </Svg>
    <View style={{ flexDirection: "row" }}>
      {days.map((day, index) => {
        const label = day.date.toLocaleDateString(undefined, { weekday: "long", timeZone: zone });
        return <Pressable key={day.x} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ selected: day === focus }} onPress={() => setSelected(index)}
          style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 44, backgroundColor: day === focus ? c.soft : "transparent", borderRadius: 8 }}>
          <AppText role="caption">{label.slice(0, 2)}</AppText>
        </Pressable>;
      })}
    </View>
    {focus && <AppText role="caption" secondary accessibilityLiveRegion="polite">
      {focus.elapsed ? `${hours(focus.value)} hrs that day · ${hours(focus.current)} hrs cumulative` : "Upcoming day"}
    </AppText>}
    <TextAction label="View progress" accessibilityLabel="View progress" onPress={onProgress} />
  </View>;
}

function TrainingBlock({ x, top, fill, edge }: { x: number; top: number; fill: string; edge: string }) {
  return <>
    <Rect x={x} y={top} width={20} height={104 - top} fill={fill} />
    <Polygon points={`${x},${top} ${x + 5},${top - 5} ${x + 25},${top - 5} ${x + 20},${top}`} fill={fill} opacity={0.65} />
    <Polygon points={`${x + 20},${top} ${x + 25},${top - 5} ${x + 25},99 ${x + 20},104`} fill={edge} opacity={0.55} />
  </>;
}

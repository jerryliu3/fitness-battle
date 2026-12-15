import { clubDuration, sportById, type Activity } from "@fitness-battle/shared";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { useThemeColors } from "../../theme";
import { AppText, TextAction, chartTextProps } from "../../ui/section";

const size = 216;
const center = size / 2;
const radius = 78;
const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
function arc(start: number, end: number) {
  const [x, y] = point(start);
  const [ex, ey] = point(end);
  return `M${x} ${y} A${radius} ${radius} 0 ${end - start > 720 ? 1 : 0} 1 ${ex} ${ey}`;
}
function point(minute: number, r = radius) {
  const angle = minute * Math.PI / 720;
  return [center + Math.sin(angle) * r, center - Math.cos(angle) * r] as const;
}

export function DailyRhythm({ now, sessions, onOpen }: { now: Date; sessions: Activity[]; onOpen: (activity: Activity) => void }) {
  const c = useThemeColors();
  const [inspection, setInspection] = useState<{ day: string; minute: number; id?: string }>();
  const day = now.toDateString();
  const minutes = minuteOf(now);
  const moments = sessions.filter(activity => new Date(activity.startedAt).toDateString() === day);
  const readings = useMemo(() => sessions.flatMap(activity => {
    const samples = activity.routeReplay;
    if (!samples?.length) return [];
    const start = Date.parse(activity.startedAt);
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    if (start + (samples.at(-1)?.elapsedSec ?? 0) * 1000 < midnight) return [];
    return samples.flatMap(sample => {
      if (sample.heartRate == null || !Number.isFinite(sample.heartRate) || sample.heartRate < 20 || sample.heartRate > 260) return [];
      const at = new Date(start + sample.elapsedSec * 1000);
      if (at.toDateString() !== day || at > now) return [];
      return [{ minute: minuteOf(at) + at.getSeconds() / 60, bpm: sample.heartRate, at, activityId: activity.id }];
    });
  }).sort((a, b) => a.at.getTime() - b.at.getTime()), [sessions, day, now]);
  const inspect = inspection?.day === day ? inspection : undefined;
  const event = moments.find(activity => activity.id === inspect?.id);
  const selected = inspect?.minute ?? minutes;
  const reading = inspect && !event ? readings.reduce<typeof readings[number] | undefined>((nearest, sample) => {
    const distance = Math.abs(sample.minute - selected);
    return distance <= 0.75 && (!nearest || distance < Math.abs(nearest.minute - selected)) ? sample : nearest;
  }, undefined) : undefined;
  // Join adjacent recorded samples only. Gaps between sessions and missing readings remain neutral.
  const bands = readings.reduce<{ start: number; end: number; color: string }[]>((acc, sample, index) => {
    const next = readings[index + 1];
    const consecutive = next?.activityId === sample.activityId && next.minute > sample.minute && next.minute - sample.minute <= .5;
    const end = consecutive ? next.minute : Math.min(sample.minute + .55, 1439.99);
    const color = sample.bpm >= 155 ? "#bf7250" : sample.bpm >= 115 ? "#746b9d" : "#498980";
    const last = acc.at(-1);
    if (last && last.color === color && last.end === sample.minute) last.end = end;
    else acc.push({ start: sample.minute, end, color });
    return acc;
  }, []);
  const [handX, handY] = point(selected, 64);
  const display = new Date(now);
  display.setHours(Math.floor(selected / 60), selected % 60, 0, 0);
  function select(minute: number, id?: string) {
    setInspection({ day, minute, id });
  }

  return <View style={{ gap: 5 }}>
    <View style={{ width: size, height: size, alignSelf: "center" }}>
      <Pressable
        accessibilityLabel="Inspect the daily clock"
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 0, max: minutes, now: selected }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => select(Math.max(0, Math.min(minutes, selected + (event.nativeEvent.actionName === "increment" ? 5 : -5))))}
        onPress={({ nativeEvent: { locationX, locationY } }) => {
          const angle = Math.atan2(locationX - center, center - locationY);
          select(Math.min(minutes, Math.round((angle * 720 / Math.PI + 1440) % 1440) % 1440));
        }}
      >
        <View pointerEvents="none">
          <Svg width={size} height={size} aria-hidden>
            <Circle cx={center} cy={center} r={radius} fill="none" stroke={c.line} strokeWidth={14} />
            {[0, 360, 720, 1080].map(minute => {
              const [x, y] = point(minute, 96);
              return <SvgText key={minute} {...chartTextProps("caption")} x={x} y={y + 4} textAnchor="middle" fill={c.muted}>{String(minute / 60).padStart(2, "0")}</SvgText>;
            })}
            {bands.map((band, index) => <Path key={index} d={arc(band.start, band.end)} fill="none" stroke={band.color} strokeWidth={14} />)}
            {moments.map(activity => {
              const start = minuteOf(new Date(activity.startedAt));
              const end = Math.min(start + Math.max(2, activity.movingSec / 60), 1439.99);
              return <Path key={activity.id} d={arc(start, end)}
                stroke={c.podiumGold} strokeWidth={5} fill="none" strokeLinecap="round" />;
            })}
            <Line x1={center} y1={center} x2={handX} y2={handY} stroke={c.ink} strokeWidth={2} />
            <Circle cx={center} cy={center} r={4} fill={c.ink} />
            <SvgText {...chartTextProps("caption")} x={center} y={center - 23} textAnchor="middle" fill={c.muted}>
              {now.toLocaleDateString(undefined, { weekday: "long" }).toUpperCase()}
            </SvgText>
          </Svg>
        </View>
      </Pressable>
      {moments.map(activity => {
        const start = minuteOf(new Date(activity.startedAt));
        const [x, y] = point(start);
        return <Pressable key={activity.id} accessibilityRole="button"
          accessibilityLabel={`Inspect ${sportById(activity.sport).name} at ${new Date(activity.startedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`}
          accessibilityState={{ selected: event?.id === activity.id }}
          onPress={() => select(start, activity.id)}
          style={{ position: "absolute", left: x - 22, top: y - 22, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: event?.id === activity.id ? c.podiumGold : c.ink, borderColor: c.paper, borderWidth: 2 }} />
        </Pressable>;
      })}
    </View>
    <AppText role="label">{display.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}{inspect ? "" : " · Now"}</AppText>
    <AppText role="body" secondary accessibilityLiveRegion="polite">
      {event ? `${sportById(event.sport).name} · ${clubDuration(event.movingSec)}${event.avgHr != null ? ` · ${event.avgHr} bpm session average` : ""}` :
        reading ? `${reading.bpm} bpm · recorded at ${reading.at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })}` :
        inspect ? "No recorded heart rate near this time." :
        moments.length ? "Select a session to inspect it." : "No recorded sessions today."}
    </AppText>
    <View style={{ flexDirection: "row", gap: 16 }}>
      {inspect && <TextAction label="Return to now" accessibilityLabel="Return to now" onPress={() => setInspection(undefined)} />}
      {event && <TextAction label="View activity" accessibilityLabel="View activity" onPress={() => onOpen(event)} />}
    </View>
  </View>;
}

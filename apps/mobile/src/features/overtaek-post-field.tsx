import { useMemo, useRef, useEffect, useState } from "react";
import { Animated, PanResponder, Pressable, View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import { ordinalPlace, POST_TYPOGRAPHY } from "@fitness-battle/shared";
import { playCue } from "../lib/haptics";
import { svgPath, type Point, type postField, type postSleep, type Story } from "./overtaek-post-data";
import { PostButton, PostRule, PostText, postStyles, usePostPalette } from "./overtaek-post-ui";

type Field = ReturnType<typeof postField>;
type Row = Field["final"][number];
export type Inspection = { story?: Story; day?: number; athlete?: string };

function placeLabel(place: number) {
  return `${ordinalPlace(place)} place`;
}

function StepAmount({ label }: { label: string }) {
  const number = label.slice(0, label.lastIndexOf(" "));
  return <PostText kind="value">{number} <PostText kind="label">steps</PostText></PostText>;
}

export function PostScoreline({ field, story, pending }: { field: Field; story: Story; pending: boolean }) {
  const c = usePostPalette();
  const hidePersonal = story === "Finish Spread" && field.final.some(row => row.you)
    || story === "Podium" && field.podium.some(row => row.you);
  const count = field.final.length;
  const active = `${count} active ${count === 1 ? "athlete" : "athletes"}`;
  return <>
    <PostRule />
    <View style={{ flexDirection: "row", alignItems: "stretch", minHeight: 61, paddingVertical: 6 }}>
      {!hidePersonal && <View style={{ flex: 1, gap: 1, paddingRight: 8 }}>
        <PostText kind="tag">You</PostText>
        {field.unit === "steps" && !pending && field.personalValue !== null
          ? <StepAmount label={field.format(field.personalValue)} />
          : <PostText kind="value">{pending ? "Pending" : field.personalValue === null ? "No result" : field.format(field.personalValue)}</PostText>}
        {field.place != null && <PostText kind="detail" style={{ color: c.muted }}>{placeLabel(field.place)}</PostText>}
      </View>}
      <View style={{ flex: 1, gap: 1, paddingLeft: hidePersonal ? 0 : 10, borderLeftWidth: hidePersonal ? 0 : 1, borderColor: c.rule }}>
        <PostText kind="tag">Together</PostText>
        <View style={hidePersonal ? [postStyles.row, { flexWrap: "wrap" }] : undefined}>
          {field.unit === "steps" && field.fieldAvailable
            ? <StepAmount label={field.format(field.fieldTotal)} />
            : <PostText kind={field.fieldAvailable || field.fieldSize != null ? "value" : "label"}>
              {field.fieldAvailable ? field.format(field.fieldTotal)
                : field.fieldSize != null ? `${field.fieldSize.toLocaleString()} in field` : "Field totals unavailable"}
            </PostText>}
          {field.fieldAvailable && <PostText kind="detail" style={{ color: c.muted }}>{active}</PostText>}
        </View>
      </View>
    </View>
    <PostRule />
  </>;
}

function DayLabels({ field, focus, setDay, ranks }: { field: Field; focus?: number; setDay(day: number): void; ranks?: boolean }) {
  const c = usePostPalette();
  return <View style={{ flexDirection: "row" }}>
    {field.days.map((day, i) => {
      const row = field.history[i]?.find(row => row.you);
      const total = [...field.contributions[i]!.values()].reduce((sum, value) => sum + value, 0);
      return <Pressable key={day.date} accessibilityRole="button" accessibilityState={{ selected: focus === i }}
        accessibilityLabel={`${day.label}, ${ranks ? row ? placeLabel(row.place) : "no recorded result" : field.format(total)}`}
        onPress={() => setDay(i)} style={[postStyles.touch, { flex: 1, minWidth: 0, backgroundColor: focus === i ? c.wash : undefined }]}>
        <PostText kind="detail" style={{ textAlign: "center", color: focus === i ? c.accent : c.ink }}>{day.short}</PostText>
      </Pressable>;
    })}
  </View>;
}

function Together({ field, focus, setDay, height }: { field: Field; focus?: number; setDay(day: number): void; height: number }) {
  const c = usePostPalette();
  const totals = field.contributions.map(day => [...day.values()].reduce((sum, value) => sum + value, 0));
  const max = Math.max(0, ...totals);
  if (!max) return <View style={{ minHeight: height, justifyContent: "center", alignItems: "center", gap: 10 }}>
    <PostText kind="heading" style={postStyles.center}>
      {field.fieldAvailable ? "A quiet field" : "Field report unavailable"}
    </PostText>
    {field.fieldAvailable && <PostText style={{ textAlign: "center", color: c.muted }}>No activity recorded for this event.</PostText>}
  </View>;
  const peak = focus ?? totals.indexOf(max);
  const named = field.final.filter(row => row.you).concat(field.final.filter(row => !row.you)).slice(0, 5);
  const keys = named.map(row => row.id).concat(field.final.length > named.length ? ["other"] : []);
  const barWidth = 356 / field.days.length;
  return <View>
    <View style={postStyles.row}>
      <PostText kind="value">{field.format(totals[peak]!)}</PostText>
      <PostText kind="aside" style={{ color: c.muted }}>
        {focus === undefined ? `Peak day · ${field.days[peak]?.short}` : field.days[peak]?.label}
      </PostText>
    </View>
    <Svg width="100%" height={height} viewBox={`0 0 356 ${height}`} preserveAspectRatio="none" accessible={false}>
      {field.contributions.map((entries, dayIndex) => {
        let y = height - 3;
        const other = totals[dayIndex]! - named.reduce((sum, row) => sum + (entries.get(row.id) ?? 0), 0);
        return <G key={dayIndex} opacity={focus === undefined || focus === dayIndex ? 1 : 0.36}
          onPress={() => setDay(dayIndex)}>
          <Rect x={dayIndex * barWidth} width={barWidth} height={height} fill="transparent" />
          {keys.map((key, i) => {
            const value = key === "other" ? other : entries.get(key) ?? 0;
            const h = value / max * (height - 12);
            y -= h;
            return h > 0 && <Rect key={key} x={dayIndex * barWidth + barWidth * 0.23} y={y} width={barWidth * 0.54}
              height={h} fill={c.foil[i]!} stroke={c.paper} strokeWidth={0.35} />;
          })}
        </G>;
      })}
    </Svg>
    <DayLabels field={field} focus={focus} setDay={setDay} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7, justifyContent: "center" }}>
      {keys.map((id, i) => <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.foil[i]! }} />
        <PostText kind="detail">{id === "other" ? "Other" : named[i]!.you ? "You" : named[i]!.name}</PostText>
      </View>)}
    </View>
  </View>;
}

function Chronicle({ field, focus, setDay, height }: { field: Field; focus?: number; setDay(day: number): void; height: number }) {
  const c = usePostPalette();
  const largest = Math.max(2, ...field.history.map(rows => rows.at(-1)?.place ?? 0));
  const lines = Array.from({ length: Math.min(8, largest) }, (_, i) => i);
  const x = (day: number) => 20 + 336 * (day + 0.5) / field.days.length;
  const y = (rank: number) => 10 + (rank - 1) * (height - 20) / (largest - 1);
  const viewed = focus === undefined ? null : field.history[focus]?.find(row => row.you);
  const participants = field.final.filter(row => !row.you).slice(0, 8).concat(field.final.filter(row => row.you));
  return <View>
    <Svg width="100%" height={height} viewBox={`0 0 356 ${height}`} preserveAspectRatio="none" accessible={false}>
      {lines.map((_, i) => {
        const rank = Math.round(1 + i / (lines.length - 1) * (largest - 1));
        const at = y(rank);
        return <G key={rank}>
          <SvgText x={3} y={at + 3} fill={c.muted} {...POST_TYPOGRAPHY.axis}>{rank}</SvgText>
          <Path d={`M20 ${at}H350`} stroke={c.rule} strokeWidth={0.6} />
        </G>;
      })}
      {focus !== undefined && <Path d={`M${x(focus)} 2V${height}`} stroke={c.accent} strokeWidth={1} />}
      {participants.map(row => {
        const points = field.history.flatMap((rows, day) => {
          const athlete = rows.find(entry => entry.id === row.id);
          return athlete ? [[x(day), y(athlete.place)] as Point] : [];
        });
        const color = row.you ? c.gold : c.rule;
        return <G key={row.id} opacity={row.you ? 1 : 0.6}>
          <Path d={svgPath(points)} fill="none" stroke={color} strokeWidth={row.you ? 3 : 1.2} />
          {(row.you || points.length === 1) && points.map(([cx, cy], i) =>
            <Circle key={i} cx={cx} cy={cy} r={row.you ? 3.3 : 1.8} fill={color} stroke={c.paper} strokeWidth={1} />)}
        </G>;
      })}
      {field.days.map((entry, i) => <Rect key={entry.date} x={356 * i / field.days.length} y={0}
        width={356 / field.days.length} height={height} fill="transparent" onPress={() => setDay(i)} />)}
    </Svg>
    <DayLabels field={field} focus={focus} setDay={setDay} ranks />
    <PostText kind="strong" style={{ textAlign: "center", color: c.accent }}>
      {focus !== undefined ? viewed ? `${field.format(viewed.value)} · ${placeLabel(viewed.place)}` : "No personal result that day"
        : field.gain === 0 ? "Position throughout the week" : `${Math.abs(field.gain)} ${Math.abs(field.gain) === 1 ? "place" : "places"} ${field.gain > 0 ? "gained" : "lost"}`}
    </PostText>
  </View>;
}

function FinishSpread({ field, active, select }: { field: Field; active?: string; select(id: string): void }) {
  const c = usePostPalette();
  const user = field.final.find(row => row.you);
  const rows = field.final.length > 8 && user && !field.final.slice(0, 7).includes(user)
    ? [...field.final.slice(0, 7), user] : field.final.slice(0, 8);
  const selected = field.final.find(row => row.id === active);
  const max = field.final[0]?.value || 1;
  return <View>
    {rows.map(row => <Pressable key={row.id} accessibilityRole="button" accessibilityState={{ selected: row.id === active }}
      accessibilityLabel={`${row.you ? "You" : row.name}, ${placeLabel(row.place)}, ${field.format(row.value)}`}
      onPress={() => select(row.id)} style={{ minHeight: 48, paddingVertical: 4, paddingHorizontal: 3, gap: 3,
        justifyContent: "center", backgroundColor: row.you || row.id === active ? c.wash : undefined }}>
      <View style={postStyles.row}>
        <PostText kind={row.you ? "strong" : "body"} style={{ flex: 1 }}>{row.place}  {row.you ? "You" : row.name}</PostText>
        <PostText style={{ fontVariant: ["tabular-nums"], textAlign: "right", flexShrink: 1 }}>{field.format(row.value)}</PostText>
      </View>
      <View style={{ height: 7, backgroundColor: c.wash }}>
        <View style={{ height: "100%", width: `${100 * row.value / max}%`, backgroundColor: row.you ? c.gold : c.foil[1] }} />
      </View>
    </Pressable>)}
    {selected && user && !selected.you && <PostText style={{ textAlign: "center", color: c.accent, paddingTop: 8 }}>
      {user.value === selected.value ? `Tied with ${selected.name}` :
        `${field.format(Math.abs(user.value - selected.value))} ${user.value > selected.value ? "ahead of" : "behind"} ${selected.name}`}
    </PostText>}
  </View>;
}

function Podium({ field, height }: { field: Field; height: number }) {
  const c = usePostPalette();
  const groups = [2, 1, 3].map(place => field.podium.filter(row => row.place === place)).filter(group => group.length);
  const metal = c.dark ? ["#dfaa48", "#a7c1bf", "#c58b71"] : ["#ae781d", "#527775", "#9b5535"];
  return <View style={{ minHeight: height + 34, flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
    {groups.map((rows: Row[]) => {
      const place = rows[0]!.place, color = metal[place - 1]!;
      return <View key={place} style={{ flex: 1, gap: 4 }}>
        {rows.map(row => <View key={row.id} style={{ alignItems: "center", gap: 1 }}>
          <PostText kind="label" style={{ color: row.you ? c.accent : c.ink, textAlign: "center" }}>
            {row.you ? "You" : row.name}
          </PostText>
          <PostText kind="detail" style={{ textAlign: "center", color: c.muted }}>{field.format(row.value)}</PostText>
        </View>)}
        <View style={{ height: height * (1 - place * 0.17), alignItems: "center", paddingTop: 9 }}>
          <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" accessible={false}>
              <Defs><LinearGradient id={`medal${place}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0" stopColor={color} stopOpacity={0.38} /><Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient></Defs>
              <Rect width={100} height={100} fill={`url(#medal${place})`} />
              <Path d="M0 1H100" stroke={color} strokeWidth={1.8} />
              <Path d={Array.from({ length: 16 }, (_, i) => `M${i * 7} 2V96`).join("")} stroke={c.paper} opacity={0.18} />
            </Svg>
          </View>
          <View accessible accessibilityLabel={placeLabel(place)} style={{ borderWidth: 1, borderColor: color, borderRadius: 18,
            minWidth: 32, minHeight: 32, paddingHorizontal: 4, justifyContent: "center" }}>
            <PostText style={{ textAlign: "center", color }}>{["I", "II", "III"][place - 1]}</PostText>
          </View>
        </View>
      </View>;
    })}
  </View>;
}

export function PostReport({ field, story, inspection, setInspection, tall, reduced }: {
  field: Field; story: Story; inspection: Inspection; setInspection(next: Inspection): void; tall: boolean; reduced: boolean;
}) {
  const c = usePostPalette();
  const animate = useRef(new Animated.Value(0)).current;
  const index = field.stories.indexOf(story);
  const switchStory = (direction: number) => {
    const next = field.stories[(index + direction + field.stories.length) % field.stories.length]!;
    if (next === story) return;
    void playCue("selection");
    if (!reduced) animate.setValue(direction * 24);
    setInspection({ story: next });
  };
  const returnToCenter = () => Animated.timing(animate, { toValue: 0, duration: 190, useNativeDriver: true }).start();
  const gesture = useRef({ switchStory, reduced });
  gesture.current = { switchStory, reduced };
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5,
    onPanResponderMove: (_, { dx }) => {
      if (!gesture.current.reduced) animate.setValue(Math.max(-54, Math.min(54, dx * 0.48)));
    },
    onPanResponderRelease: (_, { dx, vx }) => {
      if (Math.abs(dx) >= 36 || Math.abs(vx) > 0.5) gesture.current.switchStory(dx < 0 ? 1 : -1);
      else returnToCenter();
    },
    onPanResponderTerminate: returnToCenter,
  }), [animate]);
  useEffect(() => {
    if (reduced) { animate.setValue(0); return; }
    const transition = Animated.timing(animate, { toValue: 0, duration: 230, useNativeDriver: true });
    transition.start();
    return () => transition.stop();
  }, [animate, story, reduced]);
  const setDay = (day: number) => {
    void playCue("selection");
    setInspection({ story, day: day === inspection.day ? undefined : day });
  };
  const height = tall ? 144 : 99;
  const heading = { Together: field.fieldAvailable ? "The field, day by day" : "Recorded activity",
    "Field Chronicle": "The race for position", "Finish Spread": "Finishing field", Podium: "On the podium" }[story];
  return <View {...(field.stories.length > 1 ? swipe.panHandlers : {})} style={{ overflow: "hidden", gap: 3 }}>
    <Animated.View style={{ gap: 7, transform: [{ translateX: animate }] }}>
      <PostText accessibilityRole="header" kind="tag">{heading}</PostText>
      {story === "Together" && <Together field={field} focus={inspection.day} setDay={setDay} height={height} />}
      {story === "Field Chronicle" && <Chronicle field={field} focus={inspection.day} setDay={setDay} height={height} />}
      {story === "Finish Spread" && <FinishSpread field={field} active={inspection.athlete} select={athlete => {
        void playCue("selection");
        setInspection({ story, athlete: athlete === inspection.athlete ? undefined : athlete });
      }} />}
      {story === "Podium" && <Podium field={field} height={height + 14} />}
    </Animated.View>
    {field.stories.length > 1 && <View style={postStyles.row}>
      <PostButton label={`Previous field story: ${field.stories[(index - 1 + field.stories.length) % field.stories.length]}`}
        onPress={() => switchStory(-1)}><PostText kind="glyph" style={{ color: c.accent }}>‹</PostText></PostButton>
      <View accessible accessibilityLabel={`${story}, story ${index + 1} of ${field.stories.length}`}
        style={{ flexDirection: "row", gap: 8 }}>
        {field.stories.map(value => <View key={value} style={{ width: 6, height: 6, borderRadius: 3,
          backgroundColor: value === story ? c.accent : c.rule }} />)}
      </View>
      <PostButton label={`Next field story: ${field.stories[(index + 1) % field.stories.length]}`}
        onPress={() => switchStory(1)}><PostText kind="glyph" style={{ color: c.accent }}>›</PostText></PostButton>
    </View>}
  </View>;
}

export function SleepReport({ data }: { data: ReturnType<typeof postSleep> }) {
  const c = usePostPalette();
  const [focus, setFocus] = useState<number | null>(null);
  const selected = focus === null ? null : data.days[focus];
  const recorded = data.days.some(day => day.score !== null);
  return <View style={{ flex: 1, gap: 9 }}>
    <PostRule />
    <View style={postStyles.row}>
      <View style={{ flex: 1 }}>
        <PostText kind="tag">You</PostText>
        <PostText kind="value">{data.score === null ? "No result" : `${data.score.toLocaleString()} pts`}</PostText>
        {data.place != null && <PostText style={{ color: c.muted }}>{placeLabel(data.place)}</PostText>}
      </View>
      <View style={{ flex: 1, borderLeftWidth: 1, borderColor: c.rule, paddingLeft: 10 }}>
        <PostText kind="tag">Together</PostText>
        <PostText kind="value">{data.fieldSize.toLocaleString()} in field</PostText>
      </View>
    </View>
    <PostRule />
    <View style={{ flex: 1, justifyContent: "center", minHeight: 200, gap: 8 }}>
      <PostText accessibilityRole="header" kind="tag">Sleep by night</PostText>
      {recorded ? <>
        {selected && <PostText kind="value">{selected.label} · {selected.score === null ? "No score" : `${selected.score} pts`}</PostText>}
        <View style={{ flexDirection: "row" }}>
          {data.days.map((day, i) => <Pressable key={day.date} accessibilityRole="button"
            accessibilityLabel={`${day.label}, ${day.score ?? "no score"}`} accessibilityState={{ selected: focus === i }}
            onPress={() => { void playCue("selection"); setFocus(focus === i ? null : i); }}
            style={{ flex: 1, minHeight: 48, alignItems: "center", gap: 6 }}>
            <View style={{ height: 132, width: "54%", justifyContent: "flex-end", backgroundColor: c.wash }}>
              <View style={{ height: 132 * (day.score ?? 0) / 100, backgroundColor: c.gold, opacity: focus === null || focus === i ? 1 : 0.46 }} />
            </View>
            <PostText kind="detail">{day.short}</PostText>
          </Pressable>)}
        </View>
      </> : <PostText kind="heading" style={postStyles.center}>{data.score === null ? "No nights recorded" : "Nightly history unavailable"}</PostText>}
    </View>
  </View>;
}

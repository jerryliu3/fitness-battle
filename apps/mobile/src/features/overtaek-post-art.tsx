import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, AppState, Easing, PanResponder, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { irisPairs, linePosition, type coverPaths, type postTraining } from "./overtaek-post-data";
import { PostButton, PostRule, PostText, postStyles, usePostPalette } from "./overtaek-post-ui";
import { playCue } from "../lib/haptics";

const TAU = Math.PI * 2;
const ease = (value: number) => value * value * (3 - 2 * value);

export function usePostForeground() {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => subscription.remove();
  }, []);
  return active;
}

export function useArtFrames(active: boolean, draw: (elapsed: number, delta: number) => boolean | void, resetKey?: number | string) {
  const callback = useRef(draw);
  callback.current = draw;
  useEffect(() => {
    if (!active) return;
    let frame = 0, first: number | undefined, previous: number | undefined;
    const tick = (time: number) => {
      first ??= time;
      if (previous === undefined || time - previous >= 28) {
        const done = callback.current(time - first, previous === undefined ? 0 : Math.min(50, time - previous));
        previous = time;
        if (done === true) return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, resetKey]);
}

type Paths = ReturnType<typeof coverPaths>;

const Foil = memo(function Foil({ paths }: { paths: Paths }) {
  const c = usePostPalette();
  return <>
    <Defs>
      {c.foil.map((color, i) => <LinearGradient key={color} id={`foil${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <Stop offset="0" stopColor={color} /><Stop offset="0.34" stopColor={c.dark ? "#fff0bb" : "#f6dfae"} />
        <Stop offset="0.68" stopColor={color} /><Stop offset="1" stopColor={color} />
      </LinearGradient>)}
    </Defs>
    {paths.map(({ path, points }, i) => {
      const id = i % c.foil.length;
      const color = c.foil[id]!;
      return <G key={i} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d={path} stroke={c.paper} strokeWidth={11.5} />
        <Path d={path} stroke={color} strokeWidth={9} />
        <Path d={path} stroke={`url(#foil${id})`} strokeWidth={6.3} />
        {[points[0]!, points.at(-1)!].map(([x, y], end) => x === 150 && y === 150 ? null :
          <Circle key={end} cx={x} cy={y} r={end ? 1.8 : 4}
            fill={end ? color : c.paper} stroke={end ? c.paper : color} strokeWidth={1} />)}
      </G>;
    })}
  </>;
});

function FoilMarkers({ paths, motion }: { paths: Paths; motion: boolean }) {
  const c = usePostPalette();
  const [time, setTime] = useState(0);
  const clock = useRef(0);
  useArtFrames(motion, (_, delta) => {
    clock.current += delta;
    setTime(clock.current);
  });
  return <>{paths.map(({ points, distances }, i) => {
    const length = distances.at(-1)!;
    if (length <= 0) return null;
    const distance = (time * 0.05) % (2 * length);
    const phase = Math.min(distance, 2 * length - distance) / length;
    const { position: [x, y] } = linePosition(points, distances, phase);
    return <Circle key={i} cx={x} cy={y} r={4.5} fill={c.foil[i % c.foil.length]} stroke={c.paper} strokeWidth={2} />;
  })}</>;
}

export function GoldFoil({ paths, motion, size }: { paths: Paths; motion: boolean; size: number }) {
  const c = usePostPalette();
  const rotation = useRef(new Animated.Value(0)).current;
  const angle = useRef(0), velocity = useRef(0), lastX = useRef(0), dragging = useRef(false);
  const rotate = (delta: number) => {
    angle.current = (angle.current + delta) % 360;
    rotation.setValue(angle.current);
  };
  useArtFrames(motion && paths.length > 0, (_, dt) => {
    if (dragging.current) return;
    rotate((2.75 + velocity.current) * dt / 1000);
    velocity.current *= Math.exp(-dt / 240);
  });
  const gesture = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy),
    onPanResponderGrant: () => { dragging.current = true; lastX.current = 0; velocity.current = 0; },
    onPanResponderMove: (_, { dx }) => { rotate((dx - lastX.current) * 0.72); lastX.current = dx; },
    onPanResponderRelease: (_, { vx }) => { dragging.current = false; velocity.current = Math.max(-110, Math.min(110, vx * 75)); },
    onPanResponderTerminate: () => { dragging.current = false; velocity.current = 0; },
  }), [rotation]);
  if (!paths.length) return <View style={{ height: size, justifyContent: "center", alignItems: "center" }}>
    <View style={{ width: size * 0.44, aspectRatio: 1, borderRadius: size, borderWidth: StyleSheet.hairlineWidth, borderColor: c.rule, justifyContent: "center", alignItems: "center" }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.gold }} />
    </View>
  </View>;
  const gps = paths.some(path => path.gps), abstract = paths.some(path => !path.gps);
  return <View style={{ alignSelf: "center", width: size, height: size }} {...gesture.panHandlers}
    accessible accessibilityRole="adjustable" accessibilityLabel={gps && abstract ? "GPS and activity art" : gps ? "GPS routes" : "Activity art"}
    accessibilityActions={[{ name: "increment", label: "Rotate right" }, { name: "decrement", label: "Rotate left" }]}
    onAccessibilityAction={event => rotate(event.nativeEvent.actionName === "increment" ? 22 : -22)}>
    <Animated.View pointerEvents="none" style={{ flex: 1, transform: [{ rotate: rotation.interpolate({
      inputRange: [-360, 360], outputRange: ["-360deg", "360deg"],
    }) }] }}>
      <Svg width="100%" height="100%" viewBox="-10 -10 320 320" accessible={false}>
        <Foil paths={paths} />
        <FoilMarkers paths={paths} motion={motion} />
        <Circle cx={150} cy={150} r={5} fill={c.ink} />
        <Circle cx={150} cy={150} r={2.5} fill={c.paper} />
      </Svg>
    </Animated.View>
  </View>;
}

function irisGeometry(pairs: readonly number[], sessionStarts: ReadonlySet<number>, openness: number) {
  const total = pairs.reduce((sum, count) => sum + count, 0);
  const step = TAU / (total + sessionStarts.size * 0.32);
  let index = 0, gaps = 0;
  return pairs.map(count => {
    const strokes = ["", ""];
    for (let i = 0; i < count; i++, index++) {
      if (sessionStarts.has(index)) gaps += 0.32;
      const a = (index + gaps) * step - Math.PI / 2;
      const petal = Math.sin(3 * a + 0.45);
      const outer = 133 + 14 * petal + 7 * Math.cos(5 * a);
      const inner = 41 + openness * 40 + 5 * Math.sin(3 * a + 1);
      for (let j = 0; j <= 1; j++) {
        const angle = a + (j - 0.5) * step * 0.45;
        const point = (radius: number, y: number) =>
          `${(150 + radius * Math.cos(angle) - y * Math.sin(angle)).toFixed(1)} ${(150 + radius * Math.sin(angle) + y * Math.cos(angle)).toFixed(1)}`;
        strokes[j] += `M${point(inner, 0)}Q${point((outer + inner) / 2, -25 + 16 * openness)} ${point(outer, -23 + 19 * openness)}`;
      }
    }
    return strokes;
  });
}

export type IrisPosition = { open: boolean; day: number | null };

export function GoldenIris({ training, size, active, reduced, position, onChange }: {
  training: ReturnType<typeof postTraining>; size: number; active: boolean; reduced: boolean;
  position: IrisPosition; onChange(next: IrisPosition): void;
}) {
  const c = usePostPalette();
  const { open, day } = position;
  const [legend, setLegend] = useState(false);
  const [progress, setProgress] = useState(open ? 1 : 0);
  const target = open ? 1 : 0;
  const transition = useRef({ from: 0, time: 0 });
  const motion = active && !reduced;
  const animating = motion && progress !== target;
  useArtFrames(animating, (_, delta) => {
    transition.current.time += delta;
    const t = Math.min(1, transition.current.time / 500);
    const start = transition.current.from;
    setProgress(start + (target - start) * ease(t));
    return t === 1;
  }, target);
  useEffect(() => {
    if (reduced) setProgress(target);
  }, [reduced, target]);
  const pairs = useMemo(() => irisPairs(training.days.map(value => value.minutes)), [training]);
  const frames = useMemo(() => {
    const starts = new Set<number>();
    let offset = 0;
    training.days.forEach((entry, i) => {
      let minutes = 0;
      for (const group of entry.groups) {
        starts.add(offset + Math.floor(pairs[i]! * minutes / entry.minutes));
        minutes += group;
      }
      offset += pairs[i]!;
    });
    return Array.from({ length: 17 }, (_, index) => irisGeometry(pairs, starts, index / 16));
  }, [pairs, training.days]);
  const expansion = reduced ? target : progress;
  const paths = frames[Math.round(expansion * 16)]!;
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion || !training.seconds) { breathe.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 3600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [motion, training.seconds, breathe]);
  const reveal = (next: boolean, focusDay: number | null = null) => {
    transition.current = { from: progress, time: 0 };
    if (reduced) setProgress(next ? 1 : 0);
    onChange({ open: next, day: focusDay });
  };
  const focus = (next: number | null) => {
    void playCue("selection");
    const focusDay = day === next ? null : next;
    if (open) onChange({ open: true, day: focusDay });
    else reveal(true, focusDay);
  };
  const selected = day === null ? null : training.days[day];
  const duration = selected?.minutes ?? training.minutes;
  const seconds = selected?.seconds ?? training.seconds;
  const short = seconds > 0 && seconds < 60;
  const amount = short ? seconds / 60 : duration;
  const [count, setCount] = useState(0);
  const countTime = useRef(0);
  const held = useRef(false);
  useEffect(() => {
    countTime.current = 0;
    setCount(reduced ? amount : 0);
  }, [open, day, amount, reduced]);
  const countDuration = short && seconds < 30 ? 1500 : 5000;
  useArtFrames(motion && open && amount > 0, (_, delta) => {
    countTime.current += delta;
    const t = Math.min(1, countTime.current / countDuration);
    setCount(amount * ease(t));
    return t === 1;
  }, `${day}:${amount}`);
  const displayed = reduced ? amount : count;
  const max = Math.max(1, ...training.days.map(value => value.minutes));
  const totalPairs = pairs.reduce((sum, value) => sum + value, 0);
  const numbered = training.seconds > 0;
  return <View style={{ gap: 6 }}>
    <PostText kind="title">Your week in review</PostText>
    <View style={{ width: size, height: size, alignSelf: "center", justifyContent: "center" }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: breathe.interpolate({
        inputRange: [0, 1], outputRange: ["-8deg", "8deg"],
      }) }, { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.025] }) }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 300 300" accessible={false}>
          <Defs><LinearGradient id="irisGold" x1="0%" y1="18%" x2="100%" y2="85%">
            <Stop offset="0" stopColor={c.dark ? "#c78b36" : "#ab681c"} />
            <Stop offset="0.48" stopColor={c.dark ? "#ffd176" : "#b77824"} />
            <Stop offset="1" stopColor={c.dark ? "#cf9443" : "#e3ac53"} />
          </LinearGradient></Defs>
          {totalPairs ? paths.map(([first, second], i) => <G key={i} opacity={day === null || day === i ? 0.94 : 0.46}>
            <Path d={first} fill="none" stroke="url(#irisGold)" strokeWidth={1.15} />
            <Path d={second} fill="none" stroke="url(#irisGold)" strokeWidth={0.78} />
          </G>) : <>
            <Circle cx={150} cy={150} r={111} fill="none" stroke={c.gold} strokeWidth={0.75} opacity={0.7} />
            <Circle cx={150} cy={150} r={116} fill="none" stroke={c.gold} strokeWidth={0.65} opacity={0.58} />
          </>}
        </Svg>
      </Animated.View>
      {numbered ? <Pressable accessibilityRole="button" accessibilityLabel={open
        ? `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} minutes, ${selected?.label ?? "total"}. ${selected ? "Show full week" : "Close iris"}` : "Reveal training minutes"}
        onLongPress={() => { if (!open) { held.current = true; void playCue("selection"); reveal(true); } }}
        onPressOut={() => {
          if (!held.current) return;
          held.current = false;
          if (!reduced && amount > 0 && countTime.current < countDuration) reveal(false);
        }}
        onPress={() => { if (selected) focus(null); else { void playCue("selection"); reveal(!open); } }}
        style={{ alignSelf: "center", width: "70%", minHeight: 48, alignItems: "center", justifyContent: "center" }}>
        {open ? <View style={{ width: "100%", opacity: Math.max(0, Math.min(1, (expansion - 0.25) / 0.55)) }}>
          <PostText kind="hero" measure={size} numberOfLines={1} adjustsFontSizeToFit style={postStyles.center}>{displayed.toLocaleString(undefined, { useGrouping: false, maximumFractionDigits: short ? 2 : 0 })}</PostText>
          <PostText kind="tag" style={postStyles.center}>{selected ? `${selected.label} · min` : "Total minutes"}</PostText>
        </View> : <PostText kind="strong" style={postStyles.center}>Hold to{"\n"}reveal</PostText>}
      </Pressable> : <PostText kind="heading" style={{ alignSelf: "center", textAlign: "center" }}>
        {training.sessionCount ? "Less than one minute" : "No training\nrecorded"}
      </PostText>}
    </View>
    {totalPairs > 0 && <View style={{ ...postStyles.row, justifyContent: "flex-end", marginTop: -18 }}>
      {legend && <PostText kind="aside" style={{ flexShrink: 1 }}>
        {totalPairs === training.minutes ? "Two lines = one training minute" : `${totalPairs} pairs represent ${training.minutes.toLocaleString()} minutes, scaled by day.`}
      </PostText>}
      <PostButton label="About the iris minute marks" selected={legend} onPress={() => setLegend(!legend)}>
        <PostText kind="aside" style={{ borderColor: c.rule, borderWidth: 1, borderRadius: 11, width: 21, textAlign: "center", paddingVertical: 2 }}>i</PostText>
      </PostButton>
    </View>}
    {(numbered || training.sessionCount > 0) && <>
      <PostRule />
      <View style={[postStyles.row, { minHeight: 48 }]}>
        <PostText kind="tag">Training by day</PostText>
        {selected && <PostButton label="Show full week" onPress={() => focus(null)} />}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {training.days.map((entry, i) => <Pressable key={entry.date} accessibilityRole="button"
          accessibilityLabel={`${entry.label}, ${entry.minutes} minutes`} accessibilityState={{ selected: i === day }}
          onPress={() => { if (numbered) focus(i); }} disabled={!numbered}
          style={[postStyles.touch, { flex: 1, paddingVertical: 5, gap: 6, backgroundColor: day === i ? c.wash : undefined }]}>
          <View style={{ width: "51%", height: 38, justifyContent: "flex-end", backgroundColor: c.wash }}>
            <View style={{ height: 38 * entry.minutes / max, backgroundColor: c.gold }} />
          </View>
          <PostText kind="detail" style={postStyles.center}>{entry.short}</PostText>
        </Pressable>)}
      </View>
      <PostRule />
      <View style={{ flexDirection: "row", paddingVertical: 6 }}>
        {[
          ["Sessions", training.sessionCount.toLocaleString()],
          ["Active days", training.activeDays.toLocaleString()],
          ["Longest", training.longest ? `${training.longest.toLocaleString()} min` : "<1 min"],
        ].map(([label, value], i) => <View key={label} style={{
          flex: 1, paddingHorizontal: i ? 8 : 0, borderLeftWidth: i ? 1 : 0, borderColor: c.rule, gap: 3,
        }}>
          <PostText kind="tag">{label}</PostText><PostText kind="value">{value}</PostText>
        </View>)}
      </View>
    </>}
  </View>;
}

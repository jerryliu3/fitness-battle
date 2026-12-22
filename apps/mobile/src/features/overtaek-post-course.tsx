import { memo, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { raceCourseProgress, type RaceCourse } from "@fitness-battle/shared";
import { fitLine, linePosition, svgPath, type Point } from "./overtaek-post-data";
import { useArtFrames } from "./overtaek-post-art";
import { PostButton, PostText, usePostPalette } from "./overtaek-post-ui";

const width = 356, height = 178;

const Landscape = memo(function Landscape() {
  const { dark } = usePostPalette();
  const sky = dark ? ["#18213a", "#635675", "#d49a86"] : ["#83bdc8", "#f5d6a0", "#f3cc95"];
  const hills = dark ? ["#6b5c78", "#514f6d", "#364964", "#203853"] : ["#bd9d79", "#899c8c", "#48787a", "#245563"];
  return <>
    <Defs><LinearGradient id="courseSky" x1="0%" y1="0%" x2="0%" y2="100%">
      {sky.map((color, i) => <Stop key={color} offset={i / 2} stopColor={color} />)}
    </LinearGradient></Defs>
    <Rect width={width} height={height} fill="url(#courseSky)" />
    <Circle cx={268} cy={51} r={31} fill={dark ? "#fff4ce" : "#ff903e"} />
    {dark && Array.from({ length: 19 }, (_, i) => <Circle key={i} cx={(i * 67 + 39) % width}
      cy={(i * 17 + 12) % 64} r={i % 3 ? 0.6 : 1} fill="#fff4ce" opacity={0.75} />)}
    <Path d="M74 37h48m-32 3h22m136 12h48m-55 4h24M28 59h56" stroke="#fff4ce" strokeWidth="1.6" opacity={0.65} />
    {hills.map((fill, i) => {
      const points: Point[] = Array.from({ length: 61 }, (_, j) => {
        const x = width * j / 60;
        return [x, 76 + i * 15 + 13 * Math.sin(x * 0.017 + i * 2) + 5 * Math.sin(x * 0.042 + i)];
      });
      return <Path key={fill} d={`${svgPath(points)}V${height}H0Z`} fill={fill} />;
    })}
  </>;
});

function Athlete({ x, y, angle, cycling, phase, returning }: { x: number; y: number; angle: number; cycling: boolean; phase: number; returning: boolean }) {
  const stride = Math.sin(phase) * 6;
  return <G transform={`translate(${x},${y}) rotate(${angle}) scale(${returning ? -1 : 1},1)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
    {cycling ? <>
      {[-9, 10].map(cx => <G key={cx} transform={`translate(${cx},-7) rotate(${phase * 80})`}>
        <Circle r={6.5} stroke="#ffe4a7" strokeWidth={1.25} />
        <Path d="M-6 0H6M0-6V6M-4-4L4 4M4-4L-4 4" stroke="#ccdcd8" strokeWidth={0.5} />
      </G>)}
      <Path d="M-9-7l6-9 4 9h-10m6-9h10l-6 9m6-9l3 9" stroke="#ffd176" strokeWidth={1.4} />
      <Path d={`M-4-18L${1 + stride * 0.36} -12 1 -7`} stroke="#b0d2d2" strokeWidth={3} />
      <Path d="M-4-18l6-6 5 6 4 1" stroke="#ff9663" strokeWidth={3.5} />
      <Circle cx={5} cy={-27} r={3} fill="#ffe19e" />
    </> : <>
      <Path d={`M0 -13 L${-2 - stride} -7 ${-5 - stride} -1`} stroke="#779eae" strokeWidth={3.2} />
      <Path d={`M0 -13 L${3 + stride} -7 ${5 + stride} -1`} stroke="#bbd4d8" strokeWidth={3.2} />
      <Path d="M0-13l2-10 5 5 4-2" stroke="#f99558" strokeWidth={3.8} />
      <Circle cx={4} cy={-27} r={3.4} fill="#ffda78" />
    </>}
  </G>;
}

function Elevation({ course, distance, cycling, animated, reduced, onSettled, settled }: {
  course: RaceCourse; distance: number; cycling: boolean; animated: boolean; reduced: boolean; onSettled(): void; settled: boolean;
}) {
  const [phase, setPhase] = useState(settled ? 1 : 0);
  const time = useRef(0);
  const final = Math.min(1, raceCourseProgress(course, distance).metres / course.length);
  const profile = useMemo(() => {
    const samples = course.elevation!;
    const highest = Math.max(...samples.map(s => s.elevationM)), lowest = Math.min(...samples.map(s => s.elevationM));
    const extent = Math.max(20, highest - lowest);
    const lengths = samples.map((sample, i) => i === samples.length - 1 ? course.length : sample.distanceM);
    const points = samples.map(({ elevationM }, i): Point => [19 + 318 * lengths[i]! / course.length, 148 - 65 * (elevationM - lowest) / extent]);
    // Keep extremes in each horizontal bucket. Dense surveyed courses stay
    // recognizable without rebuilding thousands of trace vertices per frame.
    const indices = [0];
    let left = 1;
    while (left < points.length - 1) {
      let right = left + 1, low = left, high = left;
      while (right < points.length - 1 && Math.floor(points[right]![0]) === Math.floor(points[left]![0])) {
        if (points[right]![1] < points[low]![1]) low = right;
        if (points[right]![1] > points[high]![1]) high = right;
        right++;
      }
      indices.push(Math.min(low, high));
      if (low !== high) indices.push(Math.max(low, high));
      left = right;
    }
    indices.push(points.length - 1);
    const display = indices.map(i => points[i]!);
    return { points, lengths, display, path: svgPath(display) };
  }, [course]);
  useEffect(() => {
    if (reduced && !settled) { setPhase(1); onSettled(); }
  }, [reduced, settled, onSettled]);
  useArtFrames(animated && !reduced && !settled && final > 0, (_, delta) => {
    time.current += delta;
    const next = Math.min(1, time.current / 2300);
    setPhase(next);
    if (next === 1) { onSettled(); return true; }
  });
  const progress = settled || reduced ? 1 : phase;
  const { metres: effective, routeMetres, returning } =
    raceCourseProgress(course, distance * progress * progress * (3 - 2 * progress));
  const { position, slope } = linePosition(profile.points, profile.lengths, routeMetres / course.length);
  const trace = effective >= course.length ? profile.path
    : svgPath([...profile.display.filter(point => point[0] < position[0]), position]);
  return <Svg width="100%" height="100%" viewBox="0 0 356 178" accessible={false}>
    <Landscape />
    <Path d={`${profile.path}L356 ${profile.points.at(-1)![1]}V178H0V${profile.points[0]![1]}Z`} fill="#102d3b" />
    <Path d={profile.path} fill="none" stroke="#b9cac4" strokeWidth={1.8} strokeLinejoin="round" />
    {effective > 0 && <Path d={trace} fill="none"
      stroke="#ffc444" strokeWidth={3.7} strokeLinecap="round" strokeLinejoin="round" />}
    {final > 0 && <Athlete x={position[0]} y={position[1]} angle={slope * 22} cycling={cycling} returning={returning}
      phase={progress === 1 ? 0 : progress * Math.PI * 22 * Math.max(0.24, final)} />}
  </Svg>;
}

function CourseMap({ course, distance }: { course: RaceCourse; distance: number }) {
  const c = usePostPalette();
  const geometry = useMemo(() => {
    const route = fitLine(course.coordinates, 262, 116);
    const translated = route.map(([x, y]): Point => [x + 178, y + 90]);
    const { metres, routeMetres } = raceCourseProgress(course, distance);
    const { position: endpoint, segment } = linePosition(translated, course.metres, routeMetres / course.length);
    return { path: svgPath(translated), trace: svgPath(metres >= course.length ? translated : [...translated.slice(0, segment + 1), endpoint]),
      begin: translated[0]!, end: translated.at(-1)!, endpoint };
  }, [course, distance]);
  const blue = c.dark ? "#9bd2e3" : "#276780";
  return <Svg width="100%" height="100%" viewBox="0 0 356 178" accessible={false}>
    <Rect width={width} height={height} fill={c.wash} />
    <Path d={Array.from({ length: 19 }, (_, i) => `M${i * 20} 0V178`).join("") +
      Array.from({ length: 10 }, (_, i) => `M0 ${i * 20}H356`).join("")}
      stroke={blue} opacity={0.16} strokeWidth={0.6} />
    <Path d={geometry.path} fill="none" stroke={blue} opacity={0.58} strokeWidth={3} strokeLinejoin="round" />
    {distance > 0 && <Path d={geometry.trace} fill="none" stroke={blue} strokeWidth={4} strokeLinejoin="round" />}
    <Circle cx={geometry.begin[0]} cy={geometry.begin[1]} r={4.5} fill={c.paper} stroke={blue} strokeWidth={2} />
    <G transform={`translate(${geometry.end[0]},${geometry.end[1]})`} fill={c.ink}>
      <Path d="M0 0V-15h12v8H0" fill="none" stroke={c.ink} strokeWidth="1.2" />
      <Path d="M0-15h4v4H0zm8 0h4v4H8zM4-11h4v4H4z" />
    </G>
    {distance > 0 && <Circle cx={geometry.endpoint[0]} cy={geometry.endpoint[1]} r={5.6} fill={c.gold} stroke={c.paper} strokeWidth={2} />}
  </Svg>;
}

export function PostCourse({ course, cycling, distance, animated, reduced, map, settled, lengthLabel, onSettled, onToggle, onReplay }: {
  course: RaceCourse; cycling: boolean; distance: number; animated: boolean; reduced: boolean; map: boolean; settled: boolean;
  lengthLabel: string; onSettled(): void; onToggle(): void; onReplay?: () => void;
}) {
  const c = usePostPalette();
  const elevation = Boolean(course.elevation?.length) && !map;
  const title = elevation ? "Course elevation" : "Course map";
  const badge = { backgroundColor: c.paper, paddingHorizontal: 5, paddingVertical: 3 };
  return <View style={{ aspectRatio: 2, width: "100%", backgroundColor: c.wash }}>
    {elevation ? <Elevation course={course} distance={distance} cycling={cycling} animated={animated} reduced={reduced}
      onSettled={onSettled} settled={settled} /> : <CourseMap course={course} distance={distance} />}
    <PostText kind="tag" style={[badge, { position: "absolute", top: 7, left: 7 }]}>{title}</PostText>
    <PostText kind="tag" style={[badge, { position: "absolute", top: 7, right: 7 }]}>{lengthLabel}</PostText>
    <View style={{ position: "absolute", bottom: 0, left: 7 }}>
      {course.elevation?.length ? <PostButton label={elevation ? "Course map" : "Elevation"} onPress={onToggle}>
        <PostText kind="tag" style={badge}>{elevation ? "Course map" : "Elevation"} ↔</PostText>
      </PostButton> : <PostText kind="tag" style={[badge, { marginBottom: 7 }]}>Start</PostText>}
    </View>
    {onReplay && <View style={{ position: "absolute", bottom: 0, right: 7 }}>
      <PostButton label="Replay race" onPress={onReplay}><PostText kind="tag" style={badge}>Replay race ↗︎</PostText></PostButton>
    </View>}
  </View>;
}

import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { View } from "react-native";
import {
  COURSE_BENCHMARK_PIN_BASE_PX,
  MEDAL_GOLD,
  courseBenchmarkPinScale,
} from "@fitness-battle/shared";
import { useAppTheme } from "../theme";
import { chartTextProps } from "./section";

const VIEW_W = 48;
const VIEW_H = 72;
const POLE_X = 22;

function StartPennant({ ink }: { ink: string }) {
  return (
  <>
      <Line x1={POLE_X} y1={14} x2={POLE_X} y2={66} stroke={ink} strokeWidth={3} strokeLinecap="round" />
      <Path d={`M${POLE_X} 18 L38 28 L${POLE_X} 38 Z`} fill={ink} />
  </>
  );
}

function FinishPennant() {
  const cells: { x: number; y: number; light: boolean }[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      cells.push({ x: POLE_X + 2 + col * 3.75, y: 18 + row * 3.75, light: (row + col) % 2 === 0 });
    }
  }
  return (
  <>
      <Line x1={POLE_X} y1={10} x2={POLE_X} y2={66} stroke="#111418" strokeWidth={3} strokeLinecap="round" />
      <Path d={`M${POLE_X} 14 L38 27 L${POLE_X} 40 Z`} fill="#ffffff" stroke="#111418" strokeWidth={1} />
      {cells.map((cell, index) => (
        <Rect
          key={index}
          x={cell.x}
          y={cell.y}
          width={3.75}
          height={3.75}
          fill={cell.light ? "#ffffff" : "#111418"}
        />
      ))}
  </>
  );
}

export function CourseBenchmarkPin({
  kind,
  zoom,
}: {
  kind: "start" | "finish";
  zoom: number;
}) {
  const { colors } = useAppTheme();
  const scale = courseBenchmarkPinScale(zoom);
  const width = COURSE_BENCHMARK_PIN_BASE_PX * scale;
  const height = (COURSE_BENCHMARK_PIN_BASE_PX * VIEW_H) / VIEW_W * scale;
  const label = kind === "start" ? "Start" : "Goal";
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={kind === "start" ? "Race start" : "Race goal"}
      collapsable={false}
      style={{ width, height }}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        <G>
          {kind === "start" ? <StartPennant ink={colors.ink} /> : <FinishPennant />}
          <SvgText
            {...chartTextProps("label")}
            x={POLE_X}
            y={kind === "finish" ? 58 : 54}
            textAnchor="middle"
            fill={kind === "finish" ? MEDAL_GOLD.srgb : colors.ink}
          >
            {label}
          </SvgText>
        </G>
      </Svg>
    </View>
  );
}
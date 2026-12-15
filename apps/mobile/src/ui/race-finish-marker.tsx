import { memo } from "react";
import { View } from "react-native";
import Svg, { G, Rect, Text as SvgText } from "react-native-svg";
import { raceFinishMarkerScale } from "@fitness-battle/shared";
import { chartTextProps } from "./section";

const CHECK_LIGHT = "#f3f5ed";
const CHECK_DARK = "#1e3430";

function CheckeredGate({ width, height }: { width: number; height: number }) {
  const cols = 4;
  const rows = 6;
  const cellW = width / cols;
  const cellH = height / rows;
  const cells: { key: string; x: number; y: number; fill: string }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        key: `${row}-${col}`,
        x: col * cellW,
        y: row * cellH,
        fill: (row + col) % 2 === 0 ? CHECK_LIGHT : CHECK_DARK,
      });
    }
  }
  return (
    <>
      {cells.map((cell) => (
        <Rect key={cell.key} x={cell.x} y={cell.y} width={cellW + 0.5} height={cellH + 0.5} fill={cell.fill} />
      ))}
    </>
  );
}

/** Checkered goal line that stays readable when the geographic course is zoomed out. */
export const RaceFinishMarker = memo(function RaceFinishMarker({
  heading,
  zoom,
  ink,
  paper,
}: {
  heading: number;
  zoom: number;
  ink: string;
  paper: string;
}) {
  const scale = raceFinishMarkerScale(zoom);
  const gateW = 34 * scale;
  const gateH = 44 * scale;
  const postW = 3 * scale;
  const labelSize = 8.5 * scale;
  const totalW = gateW + postW * 2 + 10 * scale;
  const totalH = gateH + labelSize + 12 * scale;
  const gateX = postW + 5 * scale;

  return (
    <View
      pointerEvents="none"
      style={{
        width: totalW,
        height: totalH,
        alignItems: "center",
        justifyContent: "flex-end",
        transform: [{ rotate: `${heading}deg` }],
      }}
    >
      <Svg width={totalW} height={totalH}>
        <Rect x={gateX - postW - 2} y={labelSize + 4} width={postW} height={gateH + 2} rx={postW / 2} fill={ink} />
        <Rect x={gateX + gateW + 2} y={labelSize + 4} width={postW} height={gateH + 2} rx={postW / 2} fill={ink} />
        <Rect x={gateX - 1} y={labelSize + 3} width={gateW + 2} height={gateH + 2} rx={2} fill={paper} stroke={ink} strokeWidth={1.2} />
        <CheckeredGate width={gateW} height={gateH} />
        <G transform={`translate(${totalW / 2} ${labelSize + 1}) scale(${Math.max(0.85, Math.min(1.25, scale))})`}>
          <SvgText {...chartTextProps("label")} x={0} y={0} fill={ink} textAnchor="middle">
            FINISH
          </SvgText>
        </G>
      </Svg>
    </View>
  );
});
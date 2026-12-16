import { raceFinishMarkerBandWidth, SHELL_TYPOGRAPHY } from "@fitness-battle/shared";
import { memo } from "react";
import { Text, View } from "react-native";
import Svg, { G, Rect } from "react-native-svg";
import { useThemeColors } from "../theme";
import { textStyle } from "./section";

const CHECK_LIGHT = "#f5f6f0";
const CHECK_DARK = "#1a2f2c";

function CheckeredBand({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const cols = 8;
  const rows = 2;
  const cellW = width / cols;
  const cellH = height / rows;
  const cells: { key: string; cx: number; cy: number; fill: string }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        key: `${row}-${col}`,
        cx: x + col * cellW,
        cy: y + row * cellH,
        fill: (row + col) % 2 === 0 ? CHECK_LIGHT : CHECK_DARK,
      });
    }
  }
  return (
    <>
      {cells.map((cell) => (
        <Rect key={cell.key} x={cell.cx} y={cell.cy} width={cellW + 0.35} height={cellH + 0.35} fill={cell.fill} />
      ))}
    </>
  );
}

/** Checkered band across the course — perpendicular to travel, anchored on the route. */
export const RaceFinishMarker = memo(function RaceFinishMarker({
  heading,
  zoom,
  ink,
  paper,
  pathLineWidthPx,
  flat = false,
}: {
  heading: number;
  zoom: number;
  ink: string;
  paper: string;
  /** Map line width the earned course path uses — finish band is ~4× this. */
  pathLineWidthPx: number;
  flat?: boolean;
}) {
  const c = useThemeColors();
  const bandW = raceFinishMarkerBandWidth(pathLineWidthPx, zoom);
  const bandH = Math.max(6, bandW / 7);
  const padX = Math.max(4, pathLineWidthPx * 0.45);
  const headingToken = SHELL_TYPOGRAPHY.heading;
  const labelScale = Math.max(0.9, Math.min(1.2, bandW / 52));
  const labelGap = 0;
  const labelSlotW = Math.max(bandW, headingToken.size * 3.6 * labelScale);
  const w = Math.max(bandW + padX * 2, labelSlotW + 6);
  const labelBlockH = headingToken.lineHeight * labelScale + labelGap;
  const h = bandH + labelBlockH + padX;
  const bandX = (w - bandW) / 2;
  // Wide band is drawn on the SVG X-axis; rotate by along-track bearing so it spans the roadway.
  const crossBearing = heading;

  if (flat) {
    return (
      <View
        pointerEvents="none"
        style={{
          alignItems: "center",
          justifyContent: "center",
          transform: [{ rotate: `${crossBearing}deg` }],
        }}
      >
        <View style={{ width: labelSlotW, alignItems: "center" }}>
          <Text
            numberOfLines={1}
            style={[
              textStyle("heading"),
              {
                color: c.actionPrimary,
                textAlign: "center",
                includeFontPadding: false,
                transform: [{ scale: labelScale }],
                textShadowColor: paper,
                textShadowOffset: { width: 0, height: 0 },
                textShadowRadius: 3,
              },
            ]}
          >
            Goal
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      pointerEvents="none"
      style={{
        width: w,
        height: h,
        alignItems: "center",
        justifyContent: "flex-end",
        overflow: "visible",
        transform: [{ rotate: `${crossBearing}deg` }],
      }}
    >
      <View style={{ width: labelSlotW, alignItems: "center", marginBottom: labelGap }}>
        <Text
          numberOfLines={1}
          style={[
            textStyle("heading"),
            {
              color: c.actionPrimary,
              textAlign: "center",
              includeFontPadding: false,
              transform: [{ scale: labelScale }],
            },
          ]}
        >
          Goal
        </Text>
      </View>
      <Svg width={w} height={bandH + 2} viewBox={`0 0 ${w} ${bandH + 2}`}>
        <G transform={`translate(0 ${1})`}>
          <Rect
            x={bandX - 1}
            y={0}
            width={bandW + 2}
            height={bandH + 2}
            rx={1.5}
            fill={paper}
            stroke={ink}
            strokeWidth={1}
            opacity={0.92}
          />
          <CheckeredBand x={bandX} y={1} width={bandW} height={bandH} />
        </G>
      </Svg>
    </View>
  );
});
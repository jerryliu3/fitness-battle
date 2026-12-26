import {
  HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES,
  HOME_RHYTHM_SYNC_MIN_GAP_MINUTES,
} from "@fitness-battle/shared";
import { memo, useMemo } from "react";
import { Circle, G, Path } from "react-native-svg";
import { RHYTHM_LAYOUT, rhythmDialPoint } from "./daily-rhythm-model";
import { useAuroraSweepFrame } from "./use-aurora-sweep-frame";

const { radius: R, strokeWidth: SW } = RHYTHM_LAYOUT;

function arcPath(aDeg: number, bDeg: number, r = R): string {
  if (bDeg - aDeg < 0.01) return "";
  const [x1, y1] = rhythmDialPoint(aDeg, r);
  const [x2, y2] = rhythmDialPoint(bDeg, r);
  const large = bDeg - aDeg > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function RhythmAuroraSweepInner({
  active,
  anchorMinute,
  targetMinute,
  colorAtMinute,
}: {
  active: boolean;
  anchorMinute: number;
  targetMinute: number;
  /** Same resolver as the production dial end cap (`endColor`). */
  colorAtMinute: (minute: number) => string;
}) {
  const auroraFrame = useAuroraSweepFrame(active);

  const sweep = useMemo(() => {
    if (!active) return null;
    const span = targetMinute - anchorMinute;
    if (span < HOME_RHYTHM_SYNC_MIN_GAP_MINUTES) return null;
    const travel = span * auroraFrame.u;
    if (!auroraFrame.active || travel < HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES) return null;
    const tipMinute = anchorMinute + travel;
    const aDeg = (anchorMinute / 1440) * 360;
    const bDeg = (tipMinute / 1440) * 360 + 0.25;
    const [tcx, tcy] = rhythmDialPoint(bDeg);
    const shimmer = 0.85 + 0.15 * Math.sin(auroraFrame.u * Math.PI);
    const opacity = auroraFrame.opacity * shimmer;
    const tipColor = colorAtMinute(Math.max(0, tipMinute - 0.1));
    return { d: arcPath(aDeg, bDeg), tipX: tcx, tipY: tcy, opacity, tipColor };
  }, [active, anchorMinute, targetMinute, auroraFrame, colorAtMinute]);

  if (!sweep) return null;

  return (
    <G>
      <Path
        d={sweep.d}
        fill="none"
        stroke="url(#rd-aurora-a)"
        strokeWidth={SW}
        strokeLinecap="butt"
        opacity={sweep.opacity * 0.92}
      />
      <Path
        d={sweep.d}
        fill="none"
        stroke="url(#rd-aurora-b)"
        strokeWidth={SW}
        strokeLinecap="butt"
        opacity={sweep.opacity * 0.58}
      />
      <Circle cx={sweep.tipX} cy={sweep.tipY} r={SW / 2} fill={sweep.tipColor} opacity={sweep.opacity} />
    </G>
  );
}

export const RhythmAuroraSweep = memo(RhythmAuroraSweepInner);
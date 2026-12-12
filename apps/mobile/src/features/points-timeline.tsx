import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  evaluateCompeteTimeSeriesModel,
  prepareCompeteTimeSeriesBase,
  prepareSleepTimeSeriesBase,
  competeNow,
  competitionTrack,
  nextCompetitionReplaySpeed,
  REPLAY_MINUTES_PER_REAL_SECOND_1X,
  type CompeteEvent,
  type CompeteState,
} from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useThemeColors } from "../theme";
import { IconButton } from "../ui/icon-button";
import { AppText, textStyle } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { ReplayTimeline } from "./replay-timeline";

export function PointsTimeline({
  state,
  event,
  fraction,
  onChange,
}: {
  state: CompeteState;
  event: CompeteEvent;
  fraction: number | null;
  onChange(value: number | null): void;
}) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const now = useMemo(() => competeNow(state), [state]);
  const { blocks } = useAthleteBlocks();
  const base = useMemo(() => {
    const hiddenIds = blocks.map((block) => block.id);
    return event === "sleep"
      ? prepareSleepTimeSeriesBase(state, now, { hiddenIds })
      : prepareCompeteTimeSeriesBase(state, event, competitionTrack(event), now, { hiddenIds });
  }, [state, event, now, blocks]);
  const model = evaluateCompeteTimeSeriesModel(base, { scrubFraction: fraction });

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const count = model.nowFraction > 0 ? 1000 : 0;
  const cursor =
    model.nowFraction > 0
      ? (model.cursorFraction / model.nowFraction) * count
      : 0;

  const fractionRef = useRef(fraction);
  fractionRef.current = fraction;
  const replayAvailable = model.historyAvailable && model.nowFraction > 0;
  const nowFractionRef = useRef(model.nowFraction);
  nowFractionRef.current = model.nowFraction;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!playing || !replayAvailable) return;
    let raf = 0;
    let start: number | undefined;
    const startFraction = fractionRef.current ?? 0;
    const spanMinutes = Math.max(1, (model.spanMs || (7 * 24 * 60 * 60 * 1000)) / 60_000);
    const fractionPerMs = (REPLAY_MINUTES_PER_REAL_SECOND_1X * speed) / (spanMinutes * 1000);
    const tick = (now: number) => {
      start ??= now;
      const elapsed = now - start;
      const progress = startFraction + elapsed * fractionPerMs;
      if (progress >= nowFractionRef.current) {
        onChangeRef.current(null);
        setPlaying(false);
        return;
      }
      const next = reduced && event !== "walking" ? Math.min(Math.round(progress * 100) / 100, nowFractionRef.current) : progress;
      fractionRef.current = next;
      onChangeRef.current(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, reduced, event, replayAvailable, model.spanMs]);

  const toggle = () => {
    if (!count) return;
    if (!playing && (fraction === null || (model.nowFraction > 0 && model.cursorFraction >= model.nowFraction - 1e-4))) {
      onChange(0);
    }
    setPlaying((p) => !p);
  };

  const seek = (val: number) => {
    setPlaying(false);
    onChange(val >= count ? null : (Math.max(0, val) / count) * model.nowFraction);
  };

  const changeSpeed = () => {
    setSpeed(nextCompetitionReplaySpeed);
  };

  if (!model.historyAvailable) {
    return <AppText role="caption" secondary>Race history is not available yet.</AppText>;
  }

  return (
    <View onTouchStart={(e) => e.stopPropagation()} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton
          icon={playing ? "pause" : "play"}
          label={playing ? "Pause replay" : "Play replay"}
          disabled={!count}
          onPress={toggle}
          primary
          haptic={false}
        />
        <View style={{ flex: 1 }}>
          <ReplayTimeline
            timeBased
            label="Competition timeline"
            caption={model.cursorTimeLabel}
            count={count}
            cursor={cursor}
            onSeek={seek}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${speed} times`}
          onPress={changeSpeed}
          style={{
            width: 48,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Text
            style={{
              ...textStyle("label"),
              color: c.ink,
              fontVariant: ["tabular-nums"],
            }}
          >
            {speed}×
          </Text>
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingLeft: 62,
          paddingRight: 66,
        }}
      >
        <AppText role="caption" secondary numberOfLines={1} style={{ flexShrink: 1 }}>
          {model.startTimeLabel}
        </AppText>
        <AppText role="caption" secondary numberOfLines={1} style={{ flexShrink: 0, textAlign: "right" }}>
          {model.isScrubbing ? model.cursorTimeLabel : "Now"}
        </AppText>
      </View>
    </View>
  );
}

import { MedalGoldFill } from "../ui/medal-gold-fill";
import { IconButton } from "../ui/icon-button";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialPanel } from "../ui/material-panel";
import { textStyle } from "../ui/section";
import { useThemeColors } from "../theme";
import { ReplayTimeline } from "./replay-timeline";
import { ReplaySpeedControl } from "./replay-speed-control";
import type { FieldTimelineState } from "./use-field-timeline";

export function FieldTimeline({ timeline: t, compact = false, floating = false }: { timeline: FieldTimelineState; compact?: boolean; floating?: boolean }) {
  const c = useThemeColors();
  const hud = useMapHud();
  const foreground = floating ? hud.ink : c.ink;
  const action = (label: string, onPress: () => void, disabled = false, accessibilityLabel = label, fixedWidth = false, primary = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: 10, borderRadius: 999,
        ...(fixedWidth ? { width: 48, paddingHorizontal: 0, flexShrink: 0 } : {}),
        justifyContent: "center", alignItems: "center",
        backgroundColor: primary ? undefined : floating && !hud.light ? "#ffffff24" : c.soft,
        opacity: disabled ? .4 : pressed ? .78 : 1,
      })}
    >
      {primary && <MedalGoldFill radius={999} />}
      <Text style={{ ...textStyle("label"), color: primary ? c.textOnAction : foreground, fontVariant: ["tabular-nums"] }}>{label}</Text>
    </Pressable>
  );
  const material = floating && hud.light ? <MapHudBackdrop radius={22} /> : floating ? (
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
        <MaterialPanel style={StyleSheet.absoluteFill} fallbackColor={c.surfaceInverse} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20, 20, 19, 0.76)", borderRadius: 22, borderColor: "rgba(255, 255, 255, 0.16)", borderWidth: 1 }]} />
      </View>
  ) : null;
  if (compact) return <View onTouchStart={event => event.stopPropagation()} style={floating ? { borderRadius: 22, overflow: "hidden", padding: 8, ...hud.chrome } : undefined}>
    {material}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <IconButton icon={t.playing ? "pause" : "play"} label={t.playing ? "Pause replay" : "Play replay"} disabled={!t.ready || !t.count || (t.playbackBlocked && !t.playing)} onPress={t.toggle} primary haptic={false} />
      <View style={{ flex: 1 }}><ReplayTimeline timeBased label="Competition timeline" count={t.ready ? t.duration : 0} cursor={t.elapsedMinutes} caption={t.label} onSeek={t.seekTime} onSeekMarker={t.seekEventCursor} floating={floating} markers={t.scrubberMarkers} markerCursor={t.eventCursor} /></View>
      <ReplaySpeedControl speed={t.speed} onSelect={t.setSpeed} floating={floating} fixedWidth />
    </View>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingLeft: 56, paddingRight: 58 }}>
      <Text numberOfLines={1} style={{ ...textStyle("caption"), color: floating ? hud.ink : c.muted, flexShrink: 1 }}>
        {t.error || (!t.ready ? "Loading…" : t.startLabel)}
      </Text>
      {t.ready && (
        <Text numberOfLines={1} style={{ ...textStyle("caption"), color: floating ? hud.ink : c.muted, flexShrink: 0, textAlign: "right" }}>
          {!t.frame ? "Now" : t.label}
        </Text>
      )}
    </View>
  </View>;
  return <View onTouchStart={event => event.stopPropagation()} style={{ backgroundColor: floating ? "transparent" : c.paper, borderRadius: floating ? 22 : 12, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 4, ...(floating ? hud.chrome : undefined) }}>
    {material}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ ...textStyle("caption"), color: foreground, flex: 1 }}>{t.error || (!t.ready ? "Loading…" : t.label)}</Text>
      {!t.error ? <>{action(t.playing ? "Pause replay" : "Replay", t.toggle, !t.ready || !t.count || (t.playbackBlocked && !t.playing), undefined, false, true)}<ReplaySpeedControl speed={t.speed} onSelect={t.setSpeed} floating={floating} fixedWidth /></> : null}{action("Latest", t.live, !t.frame || Boolean(t.error))}
    </View>
    <ReplayTimeline timeBased label="Competition timeline" count={t.ready ? t.duration : 0} cursor={t.elapsedMinutes} caption={t.label} onSeek={t.seekTime} onSeekMarker={t.seekEventCursor} floating={floating} markers={t.scrubberMarkers} markerCursor={t.eventCursor} />
  </View>;
}

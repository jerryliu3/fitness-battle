import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { useStandingsSheetMaterial } from "../ui/standings-sheet-material";
import { WaveCountdown } from "../ui/wave-countdown";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { competitionQueue, type CompeteState, type SportId } from "@fitness-battle/shared";
import { AppText } from "../ui/section";
import { FocusButton } from "../ui/focus";

export function QueuedField({ state, event, now, onCancel, overlay = false }: { state: CompeteState; event: SportId | "sleep"; now: Date; onCancel: () => void; overlay?: boolean }) {
  const hud = useMapHud();
  const material = useStandingsSheetMaterial();
  const [expanded, setExpanded] = useState(true);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const queue = competitionQueue(state, event, now);
  if (!queue) return null;
  if (overlay && !expanded) return <View style={{ position: "absolute", bottom: 16, left: 12, right: 12 }}><FocusButton secondary label={`Wave details · ${queue.startsLabel}`} onPress={() => setExpanded(true)} /></View>;
  return <View style={[{ gap: 12 }, overlay ? { position: "absolute", bottom: 16, left: 12, right: 12, maxWidth: 400, zIndex: 20, padding: 20, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: material.borderColor } : {}]} accessibilityLabel={`Upcoming competition: you and ${queue.mysteryCount} mystery competitors`}>
    {overlay ? <MapHudBackdrop radius={20} /> : null}
    {overlay ? <View pointerEvents="none" accessible={false} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: hud.light ? "rgba(255, 255, 255, 0.25)" : "rgba(20, 20, 19, 0.52)" }} /> : null}
    {overlay && <Pressable accessibilityRole="button" accessibilityLabel="Minimize wave details" onPress={() => setExpanded(false)} style={{ position: "absolute", top: 4, right: 4, padding: 12, zIndex: 1 }}><AppText role="label">−</AppText></Pressable>}
    {!queue.queued ? <AppText role="label">Your wave has started</AppText> : null}
    <AppText role="heading">{queue.queued ? "You’re on the start list" : "Revealing your field"}</AppText>
    <AppText role="body" secondary>{queue.queued
      ? "Your matched field is revealed when the wave starts."
      : "Your shared field is loading. Your activity counts from the start time below."}</AppText>
    <View style={{ gap: 8 }}>{queue.queued && <><AppText role="caption" secondary>Starts in</AppText><WaveCountdown start={queue.start} now={now} prominent /></>}<AppText role="caption" secondary>Ends {queue.endsLabel}</AppText></View>
    {queue.queued ? (
      confirmCancel ? (
        <View style={{ gap: 8 }}>
          <AppText role="body" secondary>Cancel your registration for this wave?</AppText>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <FocusButton label="Keep registration" secondary onPress={() => setConfirmCancel(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <FocusButton
                label="Cancel"
                onPress={() => {
                  setConfirmCancel(false);
                  onCancel();
                }}
              />
            </View>
          </View>
        </View>
      ) : (
        <FocusButton label="Cancel registration" secondary onPress={() => setConfirmCancel(true)} />
      )
    ) : null}
  </View>;
}

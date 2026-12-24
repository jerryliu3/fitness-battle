import { Toast } from "../ui/toast";
import { playCue } from "../lib/haptics";
import { AppText } from "../ui/section";
import { IconButton } from "../ui/icon-button";
import { NumberPicker, DateTimeField } from "../ui/form-picker";
import { ChoicePicker } from "../ui/choice-picker";

import {
  accountTimeZone,
  parseManualActivity,
  manualActivityInstant,
  competeNow,
  SPORTS,
  sportById,
  type SportId,
} from "@fitness-battle/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useAuth } from "../lib/auth";
import { trackProductEvent } from "../lib/product-telemetry";
import { useCompeteStore } from "../lib/compete-store";
import { FocusButton, FocusSheet } from "../ui/focus";

export function HomeActivityActions({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { state, canWrite, canWriteLocal, dispatch } = useCompeteStore();
  const canLogLocal = canWriteLocal ?? canWrite;
  const { user } = useAuth();
  const { height: windowHeight } = useWindowDimensions();
  const sheetBodyMinHeight = Math.min(540, Math.max(340, windowHeight * 0.62));
  const [open, setOpen] = useState(false),
    [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [sport, setSport] = useState<SportId | "">("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [miles, setMiles] = useState(""),
    [minutes, setMinutes] = useState("");
  useEffect(() => setNote(""), [user?.id]);
  if (!state) return null;
  const missingRequired =
    !sport || !minutes.trim() || (sportById(sport).gps && !miles.trim());

  function openManualSheet() {
    trackProductEvent("cta_clicked", {
      id: compact ? "home.add_activity_icon" : "home.add_activity",
      screen: "/today",
      label: "Add activity",
    });
    setSport("");
    setMiles("");
    setFormError("");
    setOpen(true);
  }

  return (
    <View style={{ gap: 10 }}>
      {compact ? (
        <IconButton dotted icon="plus" label="Add activity" disabled={!user || !canLogLocal} onPress={openManualSheet} />
      ) : (
        <FocusButton secondary label="Add activity" disabled={!user || !canLogLocal} onPress={openManualSheet} />
      )}
      {!user && !compact && <Link href="/athlete">Sign in to add activities</Link>}
      <Toast message={note} onDismiss={() => setNote("")} />
      <FocusSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Add manual activity"
        minimal
      >
        <View style={{ minHeight: sheetBodyMinHeight, justifyContent: "space-between", gap: 14 }}>
          <View style={{ gap: 14 }}>
            <ChoicePicker glass={false} systemMenu label="Sport" placeholder="Choose a sport" value={sport} options={SPORTS.map(item => ({ value: item.id, label: item.name }))} onChange={value => { setSport(value); setMiles(""); }} />
            {sport && <>
              <AppText role="label" >Duration</AppText>
              <NumberPicker label="Duration" unit="min" value={minutes} onChange={setMinutes} />
              {sportById(sport).gps && <><AppText role="label" >Distance ({state.units === "metric" ? "km" : "mi"})</AppText>
                <NumberPicker label="Distance" unit={state.units === "metric" ? "km" : "mi"} max={1000} step={0.1} value={miles} onChange={setMiles} /></>}
              <AppText role="label" >Date (optional)</AppText>
              <DateTimeField label="Date" mode="date" value={date} onChange={setDate} clearLabel="Use today" />
              <AppText role="label" >Time of day (optional)</AppText>
              <DateTimeField label="Time of day" mode="time" value={time} onChange={setTime} clearLabel="Use current time" />
            </>}
          </View>
          <View style={{ gap: 12 }}>
            {formError ? (
              <AppText role="body" secondary  accessibilityRole="alert">
                {formError}
              </AppText>
            ) : null}
            {sport ? (
              <FocusButton
                disabled={!user || !canLogLocal || missingRequired}
                label="Save activity"
                onPress={() => {
                  if (!user || !canLogLocal || !sport) return;
                  const parsed = parseManualActivity(sport, miles, minutes, state.units);
                  if (parsed.error !== null) {
                    void playCue("error");
                    setFormError(parsed.error);
                    return;
                  }
                  const when = manualActivityInstant(time, competeNow(state), accountTimeZone(state), date);
                  if (when.error !== null) { setFormError(when.error); return; }
                  const { movingSec, distanceM } = parsed;
                  dispatch({
                    type: "log-manual",
                    sport,
                    movingSec,
                    distanceM,
                    startedAt: when.startedAt,
                    activityId: `manual-${Date.now()}-${Math.random().toString(36).slice(2)}`,
                  });
                  trackProductEvent("workout_logged", { sport, source: "manual" });
                  setOpen(false);
                  setMiles("");
                  setMinutes("");
                  setDate("");
                  setTime("");
                  setSport("");
                  setNote(date ? "Activity added." : "Activity added for today.");
                }}
              />
            ) : null}
          </View>
        </View>
      </FocusSheet>
    </View>
  );
}

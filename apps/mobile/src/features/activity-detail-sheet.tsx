import { useRef } from "react";
import { accountTimeZone, activityRoute, type Activity, type CompeteState, type UnitSystem } from "@fitness-battle/shared";
import { Modal, ScrollView } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useCompeteStore } from "../lib/compete-store";
import { ActivityReplay } from "../ui/activity-route";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ScreenHeader } from "../ui/screen-header";
import { useThemeColors } from "../theme";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { ActivityFocusedReport } from "./activity-focused-report";

export function ActivityDetailSheet({
  activity,
  units,
  state: stateProp,
  onRemove,
  onClose,
}: {
  activity: Activity | null;
  units?: UnitSystem;
  state?: CompeteState;
  onRemove?: (id: string) => void;
  onClose: () => void;
}) {
  const c = useThemeColors();
  const store = useCompeteStore();
  const reduced = useReducedMotion();
  const state = stateProp ?? store.state;
  const effectiveState = units && state && state.units !== units ? { ...state, units } : state;
  const canDeleteOwned = Boolean(
    activity &&
      store.canWrite &&
      store.state?.activities.some((item) => item.id === activity.id),
  );
  const handleRemove =
    onRemove ??
    (canDeleteOwned
      ? (id: string) => {
          store.dispatch({ type: "set-disposition", activityId: id, disposition: "excluded" });
          onClose();
        }
      : undefined);

  const replayBack = useRef<(() => void) | null>(null);
  const hasRoute = Boolean(activity && activityRoute(activity));

  if (activity && effectiveState && hasRoute) {
    const tz = accountTimeZone(effectiveState);
    const date = new Date(activity.startedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz });
    const time = new Date(activity.startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
    return (
      <Modal
        visible
        presentationStyle="fullScreen"
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => (replayBack.current ?? onClose)()}
      >
        <SafeAreaProvider style={{ flex: 1 }}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <ActivityReplay
              key={activity.id}
              activity={activity}
              state={effectiveState}
              units={effectiveState.units}
              history={effectiveState.activities}
              dateLabel={`${date} · ${time}`}
              backLabel="Back"
              backAction={replayBack}
              onRemove={handleRemove}
              onClose={onClose}
            />
          </GestureHandlerRootView>
        </SafeAreaProvider>
      </Modal>
    );
  }

  if (!activity || !effectiveState) return null;

  return (
    <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"} onRequestClose={onClose}>
      <SafeAreaProvider style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
          <ScreenHeader title="Activity report" nativeBar={false} onBack={onClose} />
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }}>
            <ActivityFocusedReport key={activity.id} activity={activity} state={effectiveState} onRemove={handleRemove} />
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

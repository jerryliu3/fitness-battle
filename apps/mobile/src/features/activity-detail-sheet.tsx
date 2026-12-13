import { useRef } from "react";
import { accountTimeZone, activityRoute, type Activity, type CompeteState, type UnitSystem } from "@fitness-battle/shared";
import { Modal } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useCompeteStore } from "../lib/compete-store";
import { ActivityReplay } from "../ui/activity-route";
import { FocusSheet } from "../ui/focus";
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
        </SafeAreaProvider>
      </Modal>
    );
  }

  return (
    <FocusSheet fastOpen open={Boolean(activity)} title="Your activity" onClose={onClose}>
      {activity && effectiveState ? (
        <ActivityFocusedReport
          key={activity.id}
          activity={activity}
          state={effectiveState}
          onRemove={handleRemove}
        />
      ) : null}
    </FocusSheet>
  );
}

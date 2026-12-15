import { primaryFreezePeriodStart, SHELL_SPACING, type Activity } from "@fitness-battle/shared";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityDetailSheet } from "../../src/features/activity-detail-sheet";
import { PersonalStudio } from "../../src/features/studio/personal-studio";
import { useCompeteStore } from "../../src/lib/compete-store";
import { usePullRefresh } from "../../src/lib/use-activity-sync";
import { useBootLoading } from "../../src/ui/boot-readiness";
import { EmberRefreshScroll } from "../../src/ui/ember-refresh-scroll";
import { useFocusStyles } from "../../src/ui/focus";
import { AppText } from "../../src/ui/section";
import { Toast } from "../../src/ui/toast";

export default function Home() {
  const f = useFocusStyles();
  const { state, dispatch, accountKey } = useCompeteStore();
  const pullRefresh = usePullRefresh();
  const scrollOffset = useSharedValue(0);
  const deckGesture = useMemo(() => Gesture.Native(), []);
  const [removed, setRemoved] = useState<Activity | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const bottomInset = 140;
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);
  useBootLoading(!state || !viewportHeight);

  useEffect(() => {
    setRemoved(null);
    setInspectedActivity(null);
  }, [accountKey]);

  if (!state) return (
    <SafeAreaView style={f.safe}>
      <AppText role="body" secondary>Loading your week…</AppText>
    </SafeAreaView>
  );

  return (
    <SafeAreaView style={f.safe} edges={[]}>
      <View style={{ flex: 1 }} onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}>
        <EmberRefreshScroll screen="home" scrollOffset={scrollOffset} nestedScrollGesture={deckGesture} onRefresh={pullRefresh}
          contentContainerStyle={{ paddingBottom: bottomInset }} showsVerticalScrollIndicator={false}>
          <PersonalStudio key={accountKey} state={state} viewportHeight={viewportHeight} bottomInset={bottomInset} deckGesture={deckGesture} scrollOffset={scrollOffset} onOpen={setInspectedActivity} />
          <View style={{ paddingHorizontal: SHELL_SPACING.page }}>
            {state.frozenPeriods.includes(primaryFreezePeriodStart(state)) && (
              <AppText role="body" secondary>❄ Week frozen · Your effort score is protected through next Monday.</AppText>
            )}
          </View>
        </EmberRefreshScroll>
      </View>
      <Toast message={removed ? "Session removed." : ""} durationMs={null} onDismiss={() => setRemoved(null)}
        action={removed ? { label: "Undo", onPress: () => {
          dispatch({ type: "set-disposition", activityId: removed.id, disposition: removed.disposition });
          setRemoved(null);
        } } : undefined} />
      <ActivityDetailSheet
        activity={inspectedActivity}
        state={state}
        units={state.units}
        onRemove={id => {
          if (!inspectedActivity) return;
          setRemoved(inspectedActivity);
          dispatch({ type: "set-disposition", activityId: id, disposition: "excluded" });
          setInspectedActivity(null);
        }}
        onClose={() => setInspectedActivity(null)}
      />
    </SafeAreaView>
  );
}

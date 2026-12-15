import { primaryFreezePeriodStart, SHELL_SPACING, type Activity } from "@fitness-battle/shared";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { StudioTopChrome } from "../../src/features/studio/studio-chrome";
import {
  StudioHomeProvider, StudioPinnedScene, StudioScrollDeck, StudioScrollSpacer, StudioSheets,
} from "../../src/features/studio/personal-studio";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityDetailSheet } from "../../src/features/activity-detail-sheet";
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
  const deckRest = useSharedValue(0);
  const deckGesture = useMemo(() => Gesture.Native(), []);
  const [removed, setRemoved] = useState<Activity | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [headerSpacer, setHeaderSpacer] = useState(96);
  const [statusBarLight, setStatusBarLight] = useState(true);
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

  const studioProps = {
    accountKey, state, viewportHeight, bottomInset, headerSpacer, deckRestOut: deckRest,
    deckGesture, scrollOffset, onStatusBar: setStatusBarLight, onOpen: setInspectedActivity,
    onActivityRemoved: (activity: Activity) => setRemoved(activity),
  };

  return (
    <SafeAreaView style={f.safe} edges={[]}>
      <StatusBar style={statusBarLight ? "light" : "dark"} />
      <StudioHomeProvider key={accountKey} {...studioProps}>
        <View style={{ flex: 1 }} onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}>
          <StudioPinnedScene />
          <StudioTopChrome deckRest={deckRest} scrollOffset={scrollOffset} onHeaderHeight={setHeaderSpacer} />
          <EmberRefreshScroll screen="home" scrollOffset={scrollOffset} nestedScrollGesture={deckGesture} onRefresh={pullRefresh}
            contentContainerStyle={{ paddingBottom: bottomInset }} showsVerticalScrollIndicator={false}>
            <StudioScrollSpacer />
            <StudioScrollDeck />
            <View style={{ paddingHorizontal: SHELL_SPACING.page }}>
              {state.frozenPeriods.includes(primaryFreezePeriodStart(state)) && (
                <AppText role="body" secondary>❄ Week frozen · Your effort score is protected through next Monday.</AppText>
              )}
            </View>
          </EmberRefreshScroll>
          <StudioSheets />
        </View>
      </StudioHomeProvider>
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
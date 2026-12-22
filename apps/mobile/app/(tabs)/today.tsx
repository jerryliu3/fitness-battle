import { markLaunch } from "../../src/lib/launch-timing";
import { SHELL_SPACING, type Activity } from "@fitness-battle/shared";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityDetailSheet } from "../../src/features/activity-detail-sheet";
import { HomeShellSkeleton } from "../../src/features/studio/home-shell-skeleton";
import { PersonalStudio } from "../../src/features/studio/personal-studio";
import { useCompeteStore } from "../../src/lib/compete-store";
import { useThemeColors } from "../../src/theme";
import { useBootLoading } from "../../src/ui/boot-readiness";
import { useFocusStyles } from "../../src/ui/focus";
import { AppText } from "../../src/ui/section";
import { Toast } from "../../src/ui/toast";

export default function Home() {
  const f = useFocusStyles();
  const colors = useThemeColors();
  const { state, dispatch, accountKey, loadStatus } = useCompeteStore();
  const scrollOffset = useSharedValue(0);
  const deckGesture = useMemo(() => Gesture.Native(), []);
  const [removed, setRemoved] = useState<Activity | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [studioReady, setStudioReady] = useState(false);
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);
  const homePainted = viewportHeight > 0 && studioReady;
  useBootLoading(!state || !homePainted, "home-layout");

  useEffect(() => {
    setRemoved(null);
    setInspectedActivity(null);
    setStudioReady(false);
    setViewportHeight(0);
  }, [accountKey]);

  if (!state) {
    return (
      <SafeAreaView style={[f.safe, { flex: 1, backgroundColor: colors.paper }]} edges={[]}>
        {loadStatus === "loading" ? <HomeShellSkeleton /> : (
          <View style={{ padding: SHELL_SPACING.page }}>
            <AppText role="body" secondary>Loading your week…</AppText>
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={f.safe} edges={[]}>
      <View style={{ flex: 1 }} onLayout={event => {
        const height = event.nativeEvent.layout.height;
        if (height > 0) markLaunch("home-laid-out");
        setViewportHeight(height);
      }}>
        {viewportHeight > 0 ? (
          <View style={{ flex: 1, opacity: homePainted ? 1 : 0 }}>
            <PersonalStudio
              key={accountKey}
              state={state}
              viewportHeight={viewportHeight}
              deckGesture={deckGesture}
              scrollOffset={scrollOffset}
              onOpen={setInspectedActivity}
              onStudioReady={setStudioReady}
            />
          </View>
        ) : null}
        {!homePainted ? (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: colors.paper }]} pointerEvents="none">
            <HomeShellSkeleton />
          </View>
        ) : null}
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

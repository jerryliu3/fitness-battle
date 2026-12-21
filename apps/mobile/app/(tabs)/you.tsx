import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import { VitalsLabCanvasPrefetch } from "../../src/features/vitals-lab/vitals-lab-canvas-prefetch";
import { ProgressScreen } from "../../src/features/progress-screen";

export default function ProgressTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    panel?: string;
    tracker?: string;
    provider?: string;
    view?: string;
    horizon?: string;
  }>();
  // Keep existing tracker callbacks and settings deep links working after the
  // Athlete destination moved out of the tab bar.
  const { panel, tracker, provider, view, horizon } = params;
  useFocusEffect(
    useCallback(() => {
      if (!tracker && (!panel || panel === "progress")) {
        const destination = view?.toLowerCase();
        if (destination && ["journey", "overview", "history"].includes(destination)) {
          router.setParams({ view: undefined, horizon: undefined });
          router.push({ pathname: "/progress-journey", params: { horizon } });
        } else if (destination && ["health", "health_lab", "vitals", "recovery"].includes(destination)) {
          router.setParams({ view: undefined, horizon: undefined });
          router.push("/progress-health");
        }
        return;
      }
      // Tabs retain their params. Consume the legacy link before leaving so
      // returning to Progress doesn't open settings again.
      router.setParams({
        panel: undefined,
        tracker: undefined,
        provider: undefined,
      });
      router.push({
        pathname: "/athlete",
        params: { panel, tracker, provider },
      });
    }, [panel, tracker, provider, view, horizon, router]),
  );
  return (
    <View style={{ flex: 1 }}>
      <ProgressScreen />
      <VitalsLabCanvasPrefetch />
    </View>
  );
}

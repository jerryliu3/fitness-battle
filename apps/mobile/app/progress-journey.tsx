import { Stack, useLocalSearchParams } from "expo-router";
import { JourneySpace } from "../src/features/journey-space";
import { useCompeteStore } from "../src/lib/compete-store";
import { useThemeColors } from "../src/theme";

export default function ProgressJourney() {
  const { state, accountKey } = useCompeteStore();
  const { horizon } = useLocalSearchParams<{ horizon?: string }>();
  const c = useThemeColors();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Journey", headerBackButtonDisplayMode: "minimal", headerTintColor: c.ink, headerStyle: { backgroundColor: c.card }, headerShadowVisible: false }} />
      {state && <JourneySpace key={accountKey} state={state} initialHorizon={horizon === "month" || horizon === "year" ? horizon : "week"} />}
    </>
  );
}

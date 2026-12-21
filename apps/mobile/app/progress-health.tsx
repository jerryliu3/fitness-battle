import { Stack } from "expo-router";
import { HealthLabSpace } from "../src/features/health-lab-space";
import { useCompeteStore } from "../src/lib/compete-store";
import { useThemeColors } from "../src/theme";

export default function ProgressHealth() {
  const { state, accountKey } = useCompeteStore();
  const c = useThemeColors();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Health Lab", headerBackButtonDisplayMode: "minimal", headerTintColor: c.ink, headerStyle: { backgroundColor: c.card }, headerShadowVisible: false }} />
      {state && <HealthLabSpace state={state} signedOut={accountKey === "device"} />}
    </>
  );
}

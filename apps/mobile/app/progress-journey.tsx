import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { JourneySpace } from "../src/features/journey-space";
import { useCompeteStore } from "../src/lib/compete-store";

export default function ProgressJourney() {
  const { state, accountKey } = useCompeteStore();
  const { horizon } = useLocalSearchParams<{ horizon?: string }>();
  const router = useRouter();

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {state && (
        <JourneySpace
          key={accountKey}
          state={state}
          initialHorizon={horizon === "week" || horizon === "month" || horizon === "year" ? horizon : undefined}
          onBack={() => router.back()}
        />
      )}
    </>
  );
}

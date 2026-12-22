import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCompeteStore } from "../lib/compete-store";
import { AmbientGoldWash } from "../ui/ambient-gold-wash";
import { useFocusStyles } from "../ui/focus";
import { AppText } from "../ui/section";
import { PerformanceSpace } from "./performance-space";

export function ProgressScreen() {
  const f = useFocusStyles();
  const router = useRouter();
  const { state, accountKey } = useCompeteStore();

  if (!state) return null;

  return (
    <SafeAreaView style={f.safe} edges={["top"]}>
      <AmbientGoldWash />
      <ScrollView contentContainerStyle={f.content} showsVerticalScrollIndicator={false}>
        <AppText role="display" accessibilityRole="header">Progress</AppText>
        <PerformanceSpace
          state={state}
          signedOut={accountKey === "device"}
          onOpenJourney={() => router.push("/progress-journey")}
          onOpenHealthLab={() => router.push("/progress-health")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

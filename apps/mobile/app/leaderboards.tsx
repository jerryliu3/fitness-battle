import { SPORTS, type SportId } from "@fitness-battle/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AthleteStandings, type RankingScope, type RankingWindow, type RankingMetric } from "../src/features/athlete-standings";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { useThemeColors } from "../src/theme";
import { FocusSegments } from "../src/ui/focus";
import { IconButton } from "../src/ui/icon-button";
import { AppText, PageHeader } from "../src/ui/section";

const scopes = [{ value: "global", label: "Global" }, { value: "level", label: "Level" }] as const;
const windows = [
  { value: "week", label: "Last week" },
  { value: "month", label: "Last month" },
  { value: "all", label: "All time" },
] as const;
const metrics = [{ value: "effort", label: "Effort Score" }, { value: "distance", label: "Distance" }] as const;

export default function Leaderboards() {
  const c = useThemeColors();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { state, debugActive } = useCompeteStore();
  const account = user?.mode === "supabase" ? user.id : null;
  const units = state?.units ?? "us";
  const [scope, setScope] = useState<RankingScope>("global");
  const [window, setWindow] = useState<RankingWindow>("week");
  const [metric, setMetric] = useState<RankingMetric>("effort");
  const primary = debugActive ? null : state?.primary;
  const orderedSports: SportId[] = primary
    ? [primary, ...SPORTS.map(sport => sport.id).filter(id => id !== primary)]
    : SPORTS.map(sport => sport.id);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 32, gap: 16, width: "100%", maxWidth: 640, alignSelf: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <IconButton icon="back" label="Back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/arena")} />
          <View style={{ flex: 1 }}><PageHeader title="Overtaek rankings" /></View>
        </View>
        {account ? <>
          <FocusSegments label="Compare with" options={scopes} value={scope} onChange={setScope} variant="tabs" />
          <FocusSegments label="Time window" options={windows} value={window} onChange={setWindow} />
          <FocusSegments label="Ranking metric" options={metrics} value={metric} onChange={setMetric} compact />
          {orderedSports.map(sport => (
            <AthleteStandings key={`${account}:${sport}:${scope}:${window}:${metric}`} {...{ sport, account, scope, window, metric, units }} />
          ))}
        </> : <AppText secondary>{loading ? "Loading rankings…" : user ? "Rankings are unavailable offline." : "Sign in to see your Overtaek rankings."}</AppText>}
      </ScrollView>
    </SafeAreaView>
  );
}

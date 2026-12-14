import {
  competeHomeResult, competeHomeRank, competeNow, competitionTrackLabel, sportById,
  type CompeteState, type SpecialEventEdition,
} from "@fitness-battle/shared";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { cardElevationStyle, useThemeColors } from "../../theme";
import { AppText, TextAction } from "../../ui/section";
import { CompeteResults, CrewEvents } from "../compete-home-sections";
import { useSpecialEvents } from "../use-special-events";

export function StudioCompetition({ state, focused }: { state: CompeteState; focused: boolean }) {
  const c = useThemeColors();
  const router = useRouter();
  const now = competeNow(state);
  const specialEvents = useSpecialEvents(focused);
  const editions = specialEvents.editions;
  const enrolled = state.ratings.filter(rating => rating.optedIn);
  const latest = competeHomeResult(state);

  return (
    <View style={{ gap: 16 }}>
      {enrolled.length > 0 ? (
        <View style={{ gap: 8 }}>
          <AppText role="label">Registered this week</AppText>
          {enrolled.map(rating => (
            <View key={rating.sport} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, gap: 2, backgroundColor: c.card, ...cardElevationStyle(c) }}>
              <AppText role="row">{sportById(rating.sport).name}</AppText>
              <AppText role="caption" secondary>{competitionTrackLabel(rating.sport)} · Opted in</AppText>
            </View>
          ))}
        </View>
      ) : (
        <AppText role="body" secondary>No weekly competitions registered yet.</AppText>
      )}
      {editions.length > 0 ? (
        <CrewEvents
          state={state}
          editions={editions}
          now={now}
          onChoose={sport => router.navigate(`/(tabs)/arena?sport=${sport}`)}
          onSelectEdition={(edition: SpecialEventEdition) => router.navigate(`/(tabs)/arena?event=${edition.id}`)}
        />
      ) : specialEvents.busy ? (
        <AppText role="caption" secondary>Loading competition updates…</AppText>
      ) : specialEvents.error ? (
        <AppText role="caption" secondary>Competition updates are unavailable.</AppText>
      ) : null}
      <CompeteResults
        state={state}
        onHistory={() => router.push("/progress-history?tab=competition")}
        onRankings={() => router.navigate("/(tabs)/you?view=standings")}
      />
      {latest.value !== "—" && (
        <AppText role="caption" secondary>Latest weekly result · {latest.value}</AppText>
      )}
      <AppText role="caption" secondary>All-time rank · {competeHomeRank(state)}</AppText>
      <TextAction label="Open Compete" accessibilityLabel="Open Compete" onPress={() => router.navigate("/(tabs)/arena")} />
    </View>
  );
}
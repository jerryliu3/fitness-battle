import { useFocusStyles } from "../ui/focus";
import { createThemedStyles, useThemedStyles } from "../theme";
import { Section, AppText } from "../ui/section";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { latestSleepEdition } from "./overtaek-post-data";
import {
  accountTimeZone,
  clubDuration,
  clubWeekSummary,
  latestClubRecap,
  settledWeekBreakdownTarget,
  type CompeteState,
} from "@fitness-battle/shared";

export function WeekRecap({ state }: { state: CompeteState }) {
  const f = useFocusStyles();
  const s = useThemedStyles(sThemes);

  const displayTz = accountTimeZone(state);
  const router = useRouter();
  const week = clubWeekSummary(state);
  const recap = latestClubRecap(state);
  const sleep = latestSleepEdition(state);
  const showResults = Boolean(recap && (!sleep || Date.parse(recap.periodEnd) >= Date.parse(sleep.periodEnd)));
  const edition = showResults ? recap : sleep ?? settledWeekBreakdownTarget(state);
  const difference = week.movingSec - week.previousSec;
  return (
    <Section title="Your week, in perspective">
      <View style={f.row}>
        {[
          { value: clubDuration(week.movingSec), label: "Active time" },
          { value: String(week.sessions), label: "Sessions" },
          { value: `${week.activeDays} / ${week.daysPassed}`, label: "Active days" },
        ].map((m) => (
          <View key={m.label} style={{ flex: 1, gap: 5 }}>
            <AppText role="metric">{m.value}</AppText>
            <AppText role="caption" secondary >{m.label}</AppText>
          </View>
        ))}
      </View>
      {week.previousSec ? (
        <AppText role="caption" secondary >
          {difference >= 0 ? "+" : "−"}
          {clubDuration(Math.abs(difference))} {week.daysPassed >= 7 ? "compared with all of last week." : "compared with this point last week."}
        </AppText>
      ) : null}
      {edition && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Read The Overtaek Post"
          onPress={() => router.push(showResults ? "/arena?results=latest" : "/arena?breakdown=latest")}
          style={s.receipt}
        >
          <AppText role="row">The Overtaek Post</AppText>
          <AppText role="support" secondary>
            {new Date(edition.periodStart).toLocaleDateString("en-US", {
              month: "short", day: "numeric", timeZone: displayTz,
            })} · Read edition →
          </AppText>
        </Pressable>
      )}
    </Section>
  );
}
const sThemes = createThemedStyles(c => ({
  receipt: { gap: 4, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line },
}));

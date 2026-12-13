import {
  accountTimeZone,
  buildTodayRoute,
  competeNow,
  countsOnTrack,
  dayKey,
  primaryFreezePeriodStart,
  SHELL_SPACING,
  type Activity,
  type HomeDeckCard,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LatestActivity } from "../../src/features/club-latest-activity";
import { ActivityDetailSheet } from "../../src/features/activity-detail-sheet";
import { DailyHealth } from "../../src/features/daily-health";
import { HomeDeck } from "../../src/features/home-deck";
import { HomeSecondaryEvent } from "../../src/features/home-secondary-event";
import { SessionStage } from "../../src/features/session-stage";
import { WeekChart } from "../../src/features/week-chart";
import { useCompeteStore } from "../../src/lib/compete-store";
import { usePullRefresh } from "../../src/lib/use-activity-sync";
import { createThemedStyles, useThemedStyles } from "../../src/theme";
import { FocusSheet, useFocusStyles } from "../../src/ui/focus";
import { useBootLoading } from "../../src/ui/boot-readiness";
import { AppText, SectionStack } from "../../src/ui/section";
import { AppHeader } from "../../src/ui/app-header";
import { AmbientGoldWash } from "../../src/ui/ambient-gold-wash";
import { EmberRefreshScroll } from "../../src/ui/ember-refresh-scroll";

export default function Home() {
  const f = useFocusStyles();
  const s = useThemedStyles(sThemes);

  const router = useRouter();
  const { state, dispatch, accountKey } = useCompeteStore();
  const pullRefresh = usePullRefresh();
  const [removed, setRemoved] = useState<Activity | null>(null);
  const [visibleDeckCards, setVisibleDeckCards] = useState<readonly HomeDeckCard[] | null>(null);
  const [homeLaidOut, setHomeLaidOut] = useState(false);
  useBootLoading(!state || !homeLaidOut);
  const [sheet, setSheet] = useState<{
    items: Activity[];
    title: string;
    isTodaySuggestion?: boolean;
  } | null>(null);
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);

  useEffect(() => {
    setSheet(null);
    setRemoved(null);
  }, [accountKey]);

  useFocusEffect(
    useCallback(
      () => () => {
        setSheet(null);
      },
      [],
    ),
  );

  if (!state)
    return (
      <SafeAreaView style={f.safe}>
        <AppText role="body" secondary>
          Loading your week…
        </AppText>
      </SafeAreaView>
    );

  const route = buildTodayRoute(state);
  const now = competeNow(state);
  const displayTz = accountTimeZone(state);
  const counted = state.activities.filter(
    (a) => countsOnTrack(a, "open") && new Date(a.startedAt) <= now,
  );
  const todayKey = dayKey(now, displayTz);
  const todayActivities = counted.filter(
    (a) => dayKey(new Date(a.startedAt), displayTz) === todayKey,
  );

  return (
    <SafeAreaView style={f.safe} edges={[]}>
      <AmbientGoldWash />
      <AppHeader />
      <View style={s.homeStage} onLayout={() => setHomeLaidOut(true)}>
        <EmberRefreshScroll
          screen="home"
          onRefresh={pullRefresh}
          contentContainerStyle={s.homeOverlayContent}
          showsVerticalScrollIndicator={false}
        >
          {removed ? (
            <View style={f.row}>
              <AppText role="body" secondary accessibilityLiveRegion="polite">
                Session removed.
              </AppText>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  dispatch({
                    type: "set-disposition",
                    activityId: removed.id,
                    disposition: removed.disposition,
                  });
                  setRemoved(null);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <AppText role="label">Undo</AppText>
              </Pressable>
            </View>
          ) : null}

          {state.frozenPeriods.includes(primaryFreezePeriodStart(state)) ? (
            <View style={s.frozenBanner}>
              <AppText role="body" secondary>
                ❄ Week frozen · Your effort score is protected through next
                Monday.
              </AppText>
            </View>
          ) : null}

          <SectionStack divided={false}>
            <WeekChart state={state} />

            <DailyHealth state={state} />

            <HomeDeck
              accountKey={accountKey}
              state={state}
              onVisibleCardsChange={setVisibleDeckCards}
              onOpenTodaySession={() =>
                setSheet({
                  items: todayActivities,
                  title: "Today",
                  isTodaySuggestion: true,
                })
              }
              onOpenActivities={(items, title = "Your activity") =>
                items.length === 1
                  ? setInspectedActivity(items[0]!)
                  : setSheet({ items, title, isTodaySuggestion: false })
              }
            />

            <HomeSecondaryEvent state={state} visibleCards={visibleDeckCards} />

            <LatestActivity
              state={state}
              onOpen={(activity) => setInspectedActivity(activity)}
            />
          </SectionStack>
        </EmberRefreshScroll>
      </View>

      <FocusSheet
        fastOpen
        open={Boolean(sheet)}
        title={sheet?.title ?? "Your activity"}
        onClose={() => setSheet(null)}
      >
        {sheet ? (
          <SessionStage
            state={state}
            activities={sheet.items}
            suggestion={sheet.isTodaySuggestion ? route.suggestion : undefined}
            onRemove={(id) => {
              const target = sheet.items.find((a) => a.id === id) ?? null;
              setRemoved(target);
              dispatch({
                type: "set-disposition",
                activityId: id,
                disposition: "excluded",
              });
              if (sheet.items.length <= 1) {
                setSheet(null);
              } else {
                setSheet({
                  ...sheet,
                  items: sheet.items.filter((a) => a.id !== id),
                });
              }
            }}
          />
        ) : null}
      </FocusSheet>
      <ActivityDetailSheet
        activity={inspectedActivity}
        state={state}
        units={state.units}
        onRemove={(id) => {
          setRemoved(inspectedActivity);
          dispatch({
            type: "set-disposition",
            activityId: id,
            disposition: "excluded",
          });
          setInspectedActivity(null);
        }}
        onClose={() => setInspectedActivity(null)}
      />
    </SafeAreaView>
  );
}

const sThemes = createThemedStyles((c) => ({
  homeStage: {
    flex: 1,
    position: "relative",
  },
  homeOverlayContent: {
    paddingHorizontal: SHELL_SPACING.page,
    paddingTop: 12,
    paddingBottom: 140,
    gap: 24,
    maxWidth: 880,
    width: "100%",
    alignSelf: "center",
  },
  frozenBanner: {
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
}));

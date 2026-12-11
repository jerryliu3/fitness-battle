import { useFocusStyles, FocusSheet } from "../ui/focus";
import { ActivityLeadingGraphic } from "../ui/activity-leading-graphic";
import { AppIcon } from "../ui/app-icon";
import { RouteStaticPreview } from "../ui/route-static-preview";
import { UserAvatar } from "../ui/user-avatar";
import { Section, AppText, TextAction } from "../ui/section";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { accountTimeZone, activityRoute, SHELL_SECTION, clubDuration, formatAccountDateTime, formatVolume, homeRecentActivities, sportById, type Activity, type CompeteState } from "@fitness-battle/shared";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { prefetchActivityReplay } from "../lib/prefetch-activity-replay";
import { HomeActivityActions } from "./home-activity-actions";
import { useCrewActivities } from "./use-crew-activities";

export function LatestActivity({ state, onOpen }: { state: CompeteState; onOpen: (activity: Activity) => void }) {
  const displayTz = accountTimeZone(state);
const c=useThemeColors();
const f=useFocusStyles();
const s=useThemedStyles(sThemes);

  const { user, accessToken } = useAuth();
  const crew = useCrewActivities();
  const { blocks } = useAthleteBlocks();
  const router = useRouter();
  const rows = homeRecentActivities(state, user?.id, crew.activities).filter(row => !blocks.some(block => block.id === row.userId));
  const [selected, setSelected] = useState<{ userId: string; id: string } | null>(null);
  const detail = selected ? rows.find(row => !row.ownActivity && row.userId === selected.userId && row.id === selected.id) ?? null : null;
  const detailRoute = detail ? activityRoute(detail) : null;
  return <>
    <Section
      title="Latest activity"
      action={
        <View style={s.headerActions}>
          <HomeActivityActions compact />
          <View style={s.viewAll}>
            <TextAction
              label="View all ›"
              accessibilityLabel="View all activities"
              onPress={() => router.push("/progress-history?tab=activities")}
            />
          </View>
        </View>
      }
    >
      {rows.length > 0 ? (
        rows.map((row, index) => {
          const dateLabel = new Date(row.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: displayTz });
          const title = row.ownActivity ? sportById(row.sport).name : `${row.name} · ${sportById(row.sport).name}`;
          const metadata = `${dateLabel} · ${row.ownActivity ? "Your activity" : "Crew activity"}`;
          return (
            <Pressable
              key={`${row.userId}:${row.id}`}
              accessibilityRole="button"
              onPressIn={() => row.ownActivity && prefetchActivityReplay(row.ownActivity, accessToken)}
              onPress={() => {
                if (row.ownActivity) {
                  onOpen(row.ownActivity);
                  return;
                }
                setSelected({ userId: row.userId, id: row.id });
              }}
              style={({ pressed }) => [f.row, s.row, index < rows.length - 1 && s.rowDivider, pressed && { opacity: 0.72 }]}
            >
              <ActivityLeadingGraphic
                activity={row.ownActivity ?? row}
                routeActivity={row.ownActivity ?? row}
                history={state.activities}
                size={46}
              />
              <View style={[f.grow, s.copy]}>
                <AppText role="row" numberOfLines={1}>{title}</AppText>
                <AppText role="support" secondary numberOfLines={1}>{metadata}</AppText>
              </View>
              <View style={s.trailing}>
                <AppText role="label" style={s.duration}>{clubDuration(row.movingSec)}</AppText>
                <AppIcon name="chevron" size={16} color={c.muted} />
              </View>
            </Pressable>
          );
        })
      ) : (
        <View style={{ paddingVertical: 12 }}>
          <AppText role="body" secondary>No recent activity yet.</AppText>
        </View>
      )}
    </Section>
    {crew.error && <AppText role="caption" secondary  accessibilityLiveRegion="polite">{crew.error}</AppText>}
    <FocusSheet fastOpen open={Boolean(detail)} title={detail ? `${detail.name}'s activity` : "Crewmate activity"} onClose={() => setSelected(null)}>
      {detail && <View style={{ gap: 16 }}>
        <View style={[f.row, { gap: 12 }]}>
          <UserAvatar src={detail.avatarUrl} name={detail.name} size={44} />
          <View style={[f.grow, { gap: 2 }]}>
            <AppText role="heading">{detail.name}</AppText>
            <AppText role="caption" secondary>
              Crewmate · {detail.verified ? "GPS Tracked" : detail.source === "manual" ? "Manual activity" : "Activity"}
            </AppText>
          </View>
        </View>
        {detailRoute ? (
          <RouteStaticPreview
            coordinates={detailRoute}
            height={200}
            strokeColor="176c75"
            showMarkers
            showPlayBadge={false}
          />
        ) : null}
        <View style={{ gap: 4 }}>
          <AppText role="row">{sportById(detail.sport).name}</AppText>
          <AppText role="support" secondary>{clubDuration(detail.movingSec)} · {formatVolume(detail.sport, detail.distanceM, detail.movingSec, state.units)}</AppText>
          <AppText role="caption" secondary>{formatAccountDateTime(state, detail.startedAt)}</AppText>
        </View>
      </View>}
    </FocusSheet>
  </>;
}

const sThemes = createThemedStyles((c) => ({
  headerActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  viewAll: { alignSelf: "center" },
  row: { minHeight: 68, paddingVertical: 12 },
  copy: { minWidth: 0, gap: 3 },
  trailing: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 },
  duration: { fontVariant: ["tabular-nums"] },
  rowDivider: {
    borderBottomWidth: SHELL_SECTION.dividerWidth,
    borderBottomColor: c.divider,
  },
}));

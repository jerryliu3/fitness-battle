import { useFocusStyles, FocusSheet } from "../ui/focus";
import { CompactActivityRow } from "../ui/activity-list-row";
import { RouteStaticPreview } from "../ui/route-static-preview";
import { UserAvatar } from "../ui/user-avatar";
import { SectionHeader, AppText, TextAction } from "../ui/section";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { accountTimeZone, activityRoute, clubDuration, formatAccountDateTime, formatVolume, homeRecentActivities, sportById, type Activity, type CompeteState } from "@fitness-battle/shared";
import { createThemedStyles, useThemedStyles } from "../theme";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { HomeActivityActions } from "./home-activity-actions";
import { useCrewActivities } from "./use-crew-activities";

export function LatestActivity({ state, onOpen, embedded = false }: { state: CompeteState; onOpen: (activity: Activity) => void; embedded?: boolean }) {
  const f = useFocusStyles();
  const s = useThemedStyles(sThemes);

  const { user, accessToken } = useAuth();
  const crew = useCrewActivities();
  const { blocks } = useAthleteBlocks();
  const router = useRouter();
  const rows = homeRecentActivities(state, user?.id, crew.activities).filter(row => !blocks.some(block => block.id === row.userId));
  const [selected, setSelected] = useState<{ userId: string; id: string } | null>(null);
  const detail = selected ? rows.find(row => !row.ownActivity && row.userId === selected.userId && row.id === selected.id) ?? null : null;
  const detailRoute = detail ? activityRoute(detail) : null;
  return <>
    <View style={[s.sectionWrap, embedded && { marginTop: 10 }]}>
      {embedded ? (
        <View style={[s.titleRow, { justifyContent: "space-between", marginBottom: 4 }]}>
          <AppText role="label">Latest activity</AppText>
          <TextAction label="View all ›" accessibilityLabel="View all activities" onPress={() => router.push("/progress-history?tab=activities")} />
        </View>
      ) : (
        <SectionHeader
          title={
            <View style={s.titleRow}>
              <AppText role="heading" accessibilityRole="header">Latest activity</AppText>
              <HomeActivityActions compact />
            </View>
          }
          action={
            <View style={s.viewAll}>
              <TextAction
                label="View all ›"
                accessibilityLabel="View all activities"
                onPress={() => router.push("/progress-history?tab=activities")}
              />
            </View>
          }
        />
      )}
      <View>
        {rows.length > 0 ? (
          rows.map((row, index) => {
            const title = sportById(row.sport).name;
            const actor = row.ownActivity ? "You" : row.name;
            const metadata = `${actor} · ${clubDuration(row.movingSec)}`;
            return (
              <CompactActivityRow
                key={`${row.userId}:${row.id}`}
                title={title}
                metadata={metadata}
                activity={row.ownActivity ?? row}
                routeActivity={row.ownActivity ?? row}
                history={state.activities}
                prefetchActivity={row.ownActivity}
                accessToken={accessToken}
                divider={index < rows.length - 1}
                surface="plain"
                onPress={() => {
                  if (row.ownActivity) {
                    onOpen(row.ownActivity);
                    return;
                  }
                  setSelected({ userId: row.userId, id: row.id });
                }}
              />
            );
          })
        ) : (
          <View style={{ paddingVertical: 10 }}>
            <AppText role="body" secondary>No recent activity yet.</AppText>
          </View>
        )}
      </View>
    </View>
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

const sThemes = createThemedStyles(() => ({
  sectionWrap: { gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  viewAll: { alignSelf: "center" },
}));

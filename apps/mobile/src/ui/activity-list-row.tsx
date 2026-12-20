import {
  activityTrainingXp,
  clubDuration,
  distanceUnitLabel,
  formatDistanceM,
  formatTrainingXp,
  cardElevationStyle,
  SHELL_SECTION,
  sportById,
  type Activity,
  type UnitSystem,
} from "@fitness-battle/shared";
import { Pressable, View } from "react-native";
import { prefetchActivityReplay } from "../lib/prefetch-activity-replay";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { ActivityLeadingGraphic, type ActivityGraphicSubject } from "./activity-leading-graphic";
import { AppIcon } from "./app-icon";
import { AppText } from "./section";
import { SportIcon } from "./sport-icon";

function formatActivityDate(iso: string, timeZone: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
}

/** Canonical compact activity row shared across Home, Journey, and Activity History. */
export function CompactActivityRow({
  title,
  metadata,
  accessibilityLabel,
  activity,
  routeActivity,
  history,
  prefetchActivity,
  accessToken,
  divider = false,
  showGraphic = true,
  surface = "plain",
  onPress,
}: {
  title: string;
  metadata: string;
  accessibilityLabel?: string;
  activity: ActivityGraphicSubject;
  routeActivity?: Pick<Activity, "summaryPolyline" | "detailedPolyline"> | null;
  history: readonly Activity[];
  prefetchActivity?: Activity | null;
  accessToken: string | null;
  divider?: boolean;
  showGraphic?: boolean;
  surface?: "plain" | "card" | "soft";
  onPress: () => void;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${title}, ${metadata}`}
      onPressIn={() => {
        if (prefetchActivity) prefetchActivityReplay(prefetchActivity, accessToken);
      }}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        surface === "card" && s.cardSurface,
        surface === "soft" && s.softSurface,
        divider && s.divider,
        pressed && { opacity: 0.72 },
      ]}
    >
      <View style={s.sportTile}>
        <SportIcon sport={activity.sport} size={17} color={c.ink} />
      </View>
      <View style={s.copy}>
        <AppText role="row" numberOfLines={1}>
          {title}
        </AppText>
        <AppText role="support" secondary numberOfLines={1}>
          {metadata}
        </AppText>
      </View>
      <View style={s.trailing}>
        {showGraphic && <ActivityLeadingGraphic
          activity={activity}
          routeActivity={routeActivity}
          history={history}
          size={44}
        />}
        <AppIcon name="chevron" size={12} color={c.muted} />
      </View>
    </Pressable>
  );
}

/** Self-activity list row for Journey recent activities and Activity History. */
export function ActivityListRow({
  activity,
  history,
  units,
  accessToken,
  surface = "plain",
  divider = false,
  showXp = true,
  timeZone,
  onPress,
}: {
  activity: Activity;
  history: readonly Activity[];
  units: UnitSystem;
  accessToken: string | null;
  surface?: "plain" | "card" | "soft";
  divider?: boolean;
  showXp?: boolean;
  timeZone: string;
  onPress: (activity: Activity) => void;
}) {
  const sportInfo = sportById(activity.sport);
  const effort = formatTrainingXp(activityTrainingXp(activity, history));
  const parts = [
    formatActivityDate(activity.startedAt, timeZone),
    activity.distanceM > 0
      ? `${formatDistanceM(activity.distanceM, units)} ${distanceUnitLabel(units)}`
      : null,
    clubDuration(activity.movingSec),
    showXp ? `${effort} XP` : null,
  ].filter(Boolean);

  return (
    <CompactActivityRow
      title={sportInfo.name}
      metadata={parts.join(" · ")}
      accessibilityLabel={`${sportInfo.name}, ${parts.join(", ")}`}
      activity={activity}
      routeActivity={activity}
      history={history}
      prefetchActivity={activity}
      accessToken={accessToken}
      divider={divider}
      surface={surface}
      onPress={() => onPress(activity)}
    />
  );
}

const sThemes = createThemedStyles((c) => ({
  row: {
    minHeight: 64,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  sportTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cardSurface: {
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    ...cardElevationStyle(c),
  },
  softSurface: {
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
    ...cardElevationStyle(c),
  },
  divider: {
    borderBottomWidth: SHELL_SECTION.dividerWidth,
    borderBottomColor: c.divider,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
}));

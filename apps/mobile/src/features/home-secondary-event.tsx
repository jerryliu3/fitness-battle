import {
  competeNow,
  homeSecondaryEvent,
  SHELL_RADIUS,
  SHELL_SECTION,
  type CompeteState,
  type HomeDeckCard,
} from "@fitness-battle/shared";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { createThemedStyles, useAppTheme, useThemeColors, useThemedStyles } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { AppText, Section } from "../ui/section";

export function HomeSecondaryEvent({
  state,
  visibleCards,
}: {
  state: CompeteState;
  visibleCards: readonly HomeDeckCard[] | null;
}) {
  const router = useRouter();
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const s = useThemedStyles(sThemes);

  const event = homeSecondaryEvent(state, visibleCards, competeNow(state));
  if (!event) return null;

  return (
    <Section title="Your events">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${event.title}, ${event.detail}. ${event.ctaLabel}`}
        onPress={() => router.navigate(event.href as never)}
        style={({ pressed }) => [s.row, pressed && { opacity: 0.72 }]}
      >
        <View style={s.iconWrap}>
          <AppIcon
            name="compete"
            size={18}
            color={mode === "dark" ? c.actionPrimary : c.ink}
          />
        </View>
        <View style={s.copy}>
          <AppText role="row" numberOfLines={1}>
            {event.title}
          </AppText>
          <AppText role="caption" secondary numberOfLines={1}>
            {event.detail}
          </AppText>
        </View>
        <View style={s.trailing}>
          <AppText role="label">{event.ctaLabel}</AppText>
          <AppIcon name="chevron" size={16} color={c.muted} />
        </View>
      </Pressable>
    </Section>
  );
}

const sThemes = createThemedStyles((c) => ({
  row: {
    minHeight: 64,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: SHELL_SECTION.dividerWidth,
    borderBottomWidth: SHELL_SECTION.dividerWidth,
    borderColor: c.divider,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: SHELL_RADIUS.thumbnail,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
}));

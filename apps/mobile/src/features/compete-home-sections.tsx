import { CarouselPageIndicator } from "../ui/carousel-page-indicator";
import { REGISTERED_EVENT_CARD_ASPECT, pageCarouselStyles, registeredEventCardWidth, useSyncedCarousel } from "../ui/carousel-styles";
import { useId, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { SPORTS, sportById, type SportId, COARSE_COURSE_ROUTES, COMPETE_ART, COMPETE_ART_COLORS, CREDENTIAL_ART, COMPETE_CATEGORIES, SHELL_SPACING, competeCarouselSnapOffsets, competeHomeRank, COMPETE_ICONS, SPORT_ICON_PATHS, APP_ICON_PATHS, competeHomeResult, exploreEventPresentation, sortSpecialEvents, specialEventFormatLabel, specialEventPhase, specialEventStatusBadge, type CompeteCategory, type CompeteEvent, type CompeteState, type SpecialEventEdition } from "@fitness-battle/shared";
import Svg, { Defs, LinearGradient, Stop, Rect, Path, G } from "react-native-svg";
import { cardElevationStyle, useAppTheme, useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { ActivityIcon, isActivityIconName } from "../ui/activity-icon";
import { AppIcon } from "../ui/app-icon";
import { MedalGoldFill } from "../ui/medal-gold-fill";
import { WaveCountdown } from "../ui/wave-countdown";
import { CoursePreview } from "./event-home";

export function CompeteIcon({ name, size = 26, gold = false, color }: { name: keyof typeof COMPETE_ICONS | CompeteEvent; size?: number; gold?: boolean; color?: string }) {
  const c = useThemeColors();
  const resolved = color ?? (gold ? c.podiumGold : c.ink);
  if (isActivityIconName(name)) {
    return <ActivityIcon activity={name} variant="inline" size={size} color={color ?? (gold ? c.podiumGold : undefined)} />;
  }
  const path = name in COMPETE_ICONS ? COMPETE_ICONS[name as keyof typeof COMPETE_ICONS] : SPORT_ICON_PATHS[name as keyof typeof SPORT_ICON_PATHS];
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={resolved} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined}><Path d={path} fill={(name in SPORT_ICON_PATHS || name in APP_ICON_PATHS) ? resolved : "none"} stroke={(name in SPORT_ICON_PATHS || name in APP_ICON_PATHS) ? "none" : undefined} /></Svg>;
}

export function CompeteSportBadge({ name, size }: { name: keyof typeof COMPETE_ICONS | CompeteEvent; size?: number }) {
  const c = useThemeColors();
  return (
    <View style={{ padding: 9, borderRadius: 12 }}>
      <MedalGoldFill radius={12} />
      <CompeteIcon name={name} size={size} color={c.textOnAction} />
    </View>
  );
}

function MetallicFill({ silver = false }: { silver?: boolean }) {
  const c = useThemeColors();
  const id = useId();
  const tint = silver ? c.accentSecondarySoft : c.actionSoft;
  return <Svg pointerEvents="none" accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined} width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0 }}>
    <Defs><LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="70%"><Stop offset="0" stopColor={tint} /><Stop offset="0.55" stopColor={c.card} /><Stop offset="1" stopColor={tint} /></LinearGradient></Defs>
    <Rect width="100%" height="100%" fill={`url(#${id})`} />
  </Svg>;
}

export function EventArt({ event, feature = false, gold = false, credential = false }: { event: CompeteEvent; feature?: boolean; gold?: boolean; credential?: boolean }) {
  const c = useThemeColors();
  const id = useId();
  const color = gold ? c.podiumGold : COMPETE_ART_COLORS[event];
  if (credential) {
    return (
      <View pointerEvents="none" accessible={false} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
        <Svg accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined} width="100%" height="100%" viewBox={CREDENTIAL_ART.viewBox} preserveAspectRatio="xMaxYMax slice">
          <Defs>
            <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0" stopColor={CREDENTIAL_ART.gradientStart} />
              <Stop offset="1" stopColor={CREDENTIAL_ART.gradientEnd} />
            </LinearGradient>
          </Defs>
          <Rect width="360" height="220" fill={`url(#${id})`} />
          {CREDENTIAL_ART.contours.map((contour) => (
            <Path
              key={contour.d}
              d={contour.d}
              fill="none"
              stroke={contour.gold ? c.podiumGold : c.white}
              strokeOpacity={contour.strokeOpacity}
              strokeWidth={contour.strokeWidth}
              strokeLinecap={contour.roundCap ? "round" : undefined}
            />
          ))}
        </Svg>
      </View>
    );
  }
  return <View pointerEvents="none" accessible={false} style={{ position: "absolute", right: 0, bottom: 0, width: feature ? 240 : "100%", height: feature ? 160 : "100%" }}>
    <Svg accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined} width="100%" height="100%" viewBox="0 0 240 160" preserveAspectRatio="none">
      {COMPETE_ART[event].map((path, index) => <Path key={path} d={path} fill={index === 0 || event === "sleep" ? color : "none"} fillOpacity={index === 0 ? 0.45 : 0.25} stroke={event === "running" || event === "cycling" ? c.card : "none"} strokeWidth={index === 0 ? 0 : 3} />)}
    </Svg>
  </View>;
}

export function EventTint({ event }: { event: CompeteEvent }) {
  const id = useId();
  return <View pointerEvents="none" style={{ position: "absolute", top: -24, bottom: -24, left: -24, right: -24 }}><Svg pointerEvents="none" accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
    <Defs><LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0" stopColor={COMPETE_ART_COLORS[event]} stopOpacity={0} /><Stop offset="1" stopColor={COMPETE_ART_COLORS[event]} stopOpacity={0.15} /></LinearGradient></Defs>
    <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
  </Svg></View>;
}

export function RegisteredCoverFooter({
  sport,
  title,
  subtitle,
  live = false,
}: {
  sport: keyof typeof COMPETE_ICONS | CompeteEvent;
  title: string;
  subtitle?: ReactNode;
  live?: boolean;
}) {
  const c = useThemeColors();
  const scrimId = useId();
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      pointerEvents="none"
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width !== size.width || layout.height !== size.height) {
          setSize({ width: layout.width, height: layout.height });
        }
      }}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: 56,
        paddingHorizontal: 14,
        paddingBottom: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      {size.width > 0 && size.height > 0 ? (
        <Svg
          accessible={false}
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <LinearGradient id={scrimId} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#182528" stopOpacity={0} />
              <Stop offset="25%" stopColor="#182528" stopOpacity={0.04} />
              <Stop offset="52%" stopColor="#182528" stopOpacity={0.16} />
              <Stop offset="78%" stopColor="#182528" stopOpacity={0.36} />
              <Stop offset="100%" stopColor="#182528" stopOpacity={0.54} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size.width} height={size.height} fill={`url(#${scrimId})`} />
        </Svg>
      ) : null}
      <CompeteSportBadge name={sport} size={22} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText
          role="row"
          style={{
            color: c.white,
            textShadowColor: "rgba(0, 0, 0, 0.3)",
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 3,
          }}
          numberOfLines={1}
        >
          {title}
        </AppText>
        {subtitle ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {live ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.statusSuccess }} /> : null}
            <AppText role="support" style={{ color: "rgba(255, 255, 255, 0.82)", flexShrink: 1 }} numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppIcon name="chevron" size={18} color={c.white} />
    </View>
  );
}

export function CoarseCourseCover({
  sport,
  width,
  height,
  dark,
}: {
  sport: "running" | "cycling" | "walking";
  width: number;
  height: number;
  dark: boolean;
}) {
  const c = useThemeColors();
  const route = COARSE_COURSE_ROUTES[sport];
  const bg = dark ? "#19221e" : "#cdd9c7";
  const road = dark ? "#27332e" : "#eef2ea";
  const block = dark ? "#131b17" : "#c0ceb9";
  const park = dark ? "#243b2d" : "#78986f";
  const courseCasing = dark ? "#0f1513" : "#fafaf6";
  const courseCore = c.podiumGold;
  return (
    <View pointerEvents="none" accessible={false} style={{ width, height, overflow: "hidden", backgroundColor: bg }}>
      <Svg width={width} height={height} viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice">
        <Rect width="240" height="140" fill={bg} />
        <G transform="rotate(-14 120 70)">
          <Path
            d="M-30 16 H270 M-30 48 H270 M-30 80 H270 M-30 112 H270 M-30 144 H270 M10 -20 V170 M46 -20 V170 M82 -20 V170 M118 -20 V170 M154 -20 V170 M190 -20 V170 M226 -20 V170"
            stroke={road}
            strokeWidth="5"
          />
          <Rect x="17" y="23" width="22" height="18" rx="3" fill={block} />
          <Rect x="53" y="55" width="22" height="18" rx="3" fill={block} />
          <Rect x="161" y="23" width="22" height="18" rx="3" fill={park} opacity={0.82} />
          <Rect x="125" y="55" width="22" height="18" rx="3" fill={park} opacity={0.78} />
          <Rect x="89" y="87" width="22" height="18" rx="3" fill={park} opacity={0.8} />
          <Rect x="197" y="87" width="22" height="18" rx="3" fill={block} />
        </G>
        <Path d={route.path} fill="none" stroke={courseCasing} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={route.path} fill="none" stroke={courseCore} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export function ExploreEvents({
  onChoose,
  state,
  now,
  teamSports,
  selectedEventKey = null,
  cityByEvent,
  categoryScrollRequest,
  onFocusEvent,
  onCategoryLayout,
}: {
  onChoose(event: CompeteEvent): void;
  state: CompeteState;
  now: Date;
  teamSports: ReadonlySet<CompeteEvent>;
  selectedEventKey?: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  categoryScrollRequest?: { categoryId: CompeteCategory; index: number; seq: number } | null;
  onFocusEvent?: (event: CompeteEvent) => void;
  onCategoryLayout?: (categoryId: CompeteCategory, y: number) => void;
}) {
  const categories = COMPETE_CATEGORIES.filter((cat) => cat.events.length > 0);
  return <View style={{ gap: 22 }}>
    <AppText role="heading" accessibilityRole="header">Event registration</AppText>
    {categories.map(category => (
      <ExploreCategoryRow
        key={category.id}
        category={category}
        state={state}
        now={now}
        teamSports={teamSports}
        selectedEventKey={selectedEventKey}
        cityByEvent={cityByEvent}
        scrollRequest={categoryScrollRequest?.categoryId === category.id ? categoryScrollRequest : null}
        onChoose={onChoose}
        onFocusEvent={onFocusEvent}
        onLayout={(y) => onCategoryLayout?.(category.id, y)}
      />
    ))}
  </View>;
}

function ExploreCategoryRow({
  category,
  state,
  now,
  teamSports,
  selectedEventKey,
  cityByEvent,
  scrollRequest,
  onChoose,
  onFocusEvent,
  onLayout,
}: {
  category: (typeof COMPETE_CATEGORIES)[number];
  state: CompeteState;
  now: Date;
  teamSports: ReadonlySet<CompeteEvent>;
  selectedEventKey: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  scrollRequest?: { index: number; seq: number } | null;
  onChoose: (event: CompeteEvent) => void;
  onFocusEvent?: (event: CompeteEvent) => void;
  onLayout: (y: number) => void;
}) {
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const { width } = useWindowDimensions();
  const cardWidth = registeredEventCardWidth(width - SHELL_SPACING.page * 2);
  const cardHeight = Math.round(cardWidth / REGISTERED_EVENT_CARD_ASPECT);
  const coverHeight = Math.max(92, cardHeight - 98);
  const multi = category.events.length > 1;
  const snapOffsets = competeCarouselSnapOffsets(
    Array.from({ length: category.events.length }, () => cardWidth),
    12,
    SHELL_SPACING.page,
    width,
  );
  const carousel = useSyncedCarousel({
    snapOffsets,
    scrollRequest,
    onSettleIndex: (idx) => {
      const ev = category.events[idx];
      if (ev) onFocusEvent?.(ev);
    },
  });

  const cards = category.events.map(event => {
    const name = event === "sleep" ? "Sleep" : sportById(event).name;
    const meta = exploreEventPresentation(state, event, teamSports, now);
    const isDistance = category.id === "distance" && event !== "sleep";
    const highlighted = selectedEventKey === event;
    const cityLabel = cityByEvent?.[event];
    const subtitle = cityLabel ? `${cityLabel} · ${meta.subtitle.replace("Weekly · ", "")}` : meta.subtitle;
    return (
      <View
        key={event}
        style={{
          width: cardWidth,
          aspectRatio: REGISTERED_EVENT_CARD_ASPECT,
          borderWidth: highlighted ? 2 : 1,
          borderColor: highlighted ? c.podiumGold : c.line,
          borderRadius: 18,
          backgroundColor: c.card,
          ...cardElevationStyle(c),
        }}
      >
        <Pressable
          disabled={meta.ctaDisabled}
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${meta.ctaLabel}`}
          accessibilityState={{ disabled: meta.ctaDisabled, selected: highlighted }}
          onPress={() => onChoose(event)}
          style={({ pressed }) => ({
            flex: 1,
            width: "100%",
            borderRadius: 16,
            backgroundColor: c.card,
            overflow: "hidden",
            opacity: meta.ctaDisabled ? 0.78 : pressed ? 0.85 : 1,
          })}
        >
        <View style={{ flex: 1, width: "100%", overflow: "hidden", backgroundColor: c.soft, position: "relative" }}>
          {isDistance ? (
            <CoarseCourseCover sport={event as "running" | "cycling" | "walking"} width={cardWidth - 2} height={coverHeight} dark={mode === "dark"} />
          ) : (
            <View style={{ width: "100%", height: "100%", backgroundColor: c.soft }}>
              <EventTint event={event} />
              <EventArt event={event} />
            </View>
          )}
          <View
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            <AppText role="caption">{meta.badgeLabel}</AppText>
          </View>
        </View>
        <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <ActivityIcon activity={event} variant="badge" />
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <AppText role="label" numberOfLines={1}>{name}</AppText>
              <AppText role="caption" secondary numberOfLines={1}>{subtitle}</AppText>
            </View>
          </View>
          <View
            style={{
              minHeight: 36,
              borderRadius: 999,
              paddingHorizontal: 14,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: meta.ctaDisabled ? "center" : "space-between",
              overflow: "hidden",
              backgroundColor: meta.ctaPrimary ? c.actionPrimary : c.soft,
              borderWidth: meta.ctaPrimary ? 0 : 1,
              borderColor: c.line,
            }}
          >
            {meta.ctaPrimary ? <MedalGoldFill radius={999} /> : null}
            <AppText
              role="label"
              style={{ color: meta.ctaPrimary ? c.textOnAction : meta.ctaDisabled ? c.muted : c.ink }}
              numberOfLines={1}
            >
              {meta.ctaLabel}
            </AppText>
            {!meta.ctaDisabled ? (
              <AppIcon name="chevron" size={14} color={meta.ctaPrimary ? c.textOnAction : c.muted} />
            ) : null}
          </View>
        </View>
        </Pressable>
      </View>
    );
  });

  return (
    <View onLayout={(e) => onLayout(e.nativeEvent.layout.y)} style={{ gap: 10 }}>
      <AppText role="label">{category.title}</AppText>
      {multi ? (
        <Animated.ScrollView
          ref={carousel.ref}
          style={pageCarouselStyles.viewport}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToOffsets={snapOffsets as number[]}
          decelerationRate="fast"
          scrollEventThrottle={16}
          onScroll={carousel.onScroll}
          onScrollEndDrag={carousel.onScrollEndDrag}
          onMomentumScrollEnd={carousel.onMomentumScrollEnd}
          contentContainerStyle={[pageCarouselStyles.content, { gap: 12, paddingTop: 4, paddingBottom: 22 }]}
        >
          {cards}
        </Animated.ScrollView>
      ) : (
        <View style={{ alignItems: "flex-start", paddingTop: 4, paddingBottom: 16 }}>{cards}</View>
      )}
    </View>
  );
}

export function CompeteResults({ state, onHistory, onRankings }: { state: CompeteState; onHistory(): void; onRankings(): void }) {
  const c = useThemeColors();
  const { width, fontScale } = useWindowDimensions();
  const result = competeHomeResult(state);
  const stacked = width < 360 || fontScale > 1.2;
  return <View style={{ gap: 14 }}>
    <AppText role="heading" accessibilityRole="header">Results & rankings</AppText>
    <View style={{ flexDirection: stacked ? "column" : "row", gap: 12 }}>
      {[{ label: "Latest result", ...result, icon: "trophy" as const, action: "Competition history", onPress: onHistory }, { label: "Your rank", value: competeHomeRank(state), icon: "crown" as const, action: "All-time standings", onPress: onRankings }].map((item, index) => <View key={item.label} style={{ flex: stacked ? undefined : 1, borderRadius: 20, backgroundColor: c.card, ...cardElevationStyle(c) }}><Pressable accessibilityRole="button" accessibilityLabel={`${item.action}, ${item.value === "—" ? "No results yet" : item.value}`} onPress={item.onPress} style={({ pressed }) => ({ flex: 1, borderWidth: 1, borderColor: c.line, borderRadius: 20, backgroundColor: c.card, overflow: "hidden", opacity: pressed ? 0.7 : 1 })}>
        <View style={{ padding: 14, gap: 6, minHeight: 76, flexGrow: 1, backgroundColor: index === 0 ? c.actionSoft : c.accentSecondarySoft, overflow: "hidden" }}>
          <MetallicFill silver={index === 1} />
          <EventArt event={index === 0 ? "cycling" : "sleep"} gold />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><CompeteIcon name={item.icon} gold /><View style={{ flex: 1, gap: 4 }}><AppText role="caption" secondary>{item.label}</AppText><AppText role="heading">{item.value}</AppText></View></View>
        </View>
        <View style={{ padding: 12, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}><AppText role="caption" style={{ flex: 1 }}>{item.action}</AppText><AppIcon name="chevron" size={18} /></View>
      </Pressable></View>)}
    </View>
  </View>;
}

export function OvertaekRankingsEntry({ onPress }: { onPress(): void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 64,
        borderRadius: 20, borderWidth: 1, borderColor: c.line,
        backgroundColor: c.actionSoft, opacity: pressed ? 0.7 : 1,
      })}>
      <CompeteIcon name="crown" gold />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText role="row">Overtaek rankings</AppText>
        <AppText role="caption" secondary>See your percentile and standings</AppText>
      </View>
      <AppIcon name="chevron" size={18} />
    </Pressable>
  );
}

function CredentialBannerFill() {
  const id = useId();
  return (
    <Svg pointerEvents="none" accessible={Platform.OS === "web" ? undefined : false} aria-hidden={Platform.OS === "web" ? true : undefined} width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0 }}>
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="85%">
          <Stop offset="0" stopColor="#1b222a" />
          <Stop offset="0.58" stopColor="#23251d" />
          <Stop offset="1" stopColor="#2e2511" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

export function CrewEvents({
  state,
  editions = [],
  now = new Date(),
  selectedEditionId = null,
  cityByEdition,
  scrollRequest,
  onFocusEdition,
  onChoose,
  onSelectEdition,
}: {
  state?: CompeteState;
  editions?: SpecialEventEdition[];
  now?: Date;
  selectedEditionId?: string | null;
  cityByEdition?: Record<string, string>;
  scrollRequest?: { index: number; seq: number } | null;
  onFocusEdition?: (editionId: string) => void;
  onChoose(sport: SportId): void;
  onSelectEdition?(edition: SpecialEventEdition): void;
}) {
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const bannerWidth = Math.min(560, width - 48);
  const unregisteredWidth = Math.min(320, bannerWidth);
  const registeredCardWidth = registeredEventCardWidth(width - SHELL_SPACING.page * 2);

  const hasEditions = editions.length > 0 && Boolean(onSelectEdition);
  const ordered = hasEditions ? sortSpecialEvents(editions) : [];
  const count = hasEditions ? ordered.length : SPORTS.length;
  const itemWidths = hasEditions
    ? ordered.map((edition) => (edition.entry && state ? registeredCardWidth : unregisteredWidth))
    : SPORTS.map(() => bannerWidth);
  const snapOffsets = competeCarouselSnapOffsets(itemWidths, 12, SHELL_SPACING.page, width);
  const carousel = useSyncedCarousel({
    snapOffsets,
    scrollRequest,
    onSettleIndex: (idx) => {
      const edition = ordered[idx];
      if (edition) onFocusEdition?.(edition.id);
    },
  });

  const cards = hasEditions && onSelectEdition
    ? ordered.map((edition) => {
        const status = specialEventStatusBadge(edition, now);
        const phase = specialEventPhase(edition, now);
        const highlighted = selectedEditionId === edition.id;
        const cityLabel = cityByEdition?.[edition.id];
        if (edition.entry && state) {
          return (
            <View
              key={edition.id}
              style={{
                width: registeredCardWidth,
                borderRadius: 18,
                borderWidth: highlighted ? 2 : 1,
                borderColor: highlighted ? c.podiumGold : c.line,
                backgroundColor: c.card,
                ...cardElevationStyle(c),
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Enter ${edition.title}`}
                accessibilityState={{ selected: highlighted }}
                onPress={() => onSelectEdition(edition)}
                style={({ pressed }) => ({
                  width: "100%",
                  borderRadius: 16,
                  backgroundColor: c.card,
                  overflow: "hidden",
                  opacity: pressed ? 0.92 : 1,
                })}
              >
                <CoursePreview state={state} sport={edition.sport} queued={phase !== "active"} immersiveCover />
                <RegisteredCoverFooter
                  sport={edition.sport}
                  title={edition.title}
                  live={phase === "active"}
                  subtitle={
                    phase === "registering"
                      ? <>{cityLabel ? `${cityLabel} · ` : ""}{status} · <WaveCountdown start={edition.startsAt} now={now} inline /></>
                      : `${cityLabel ? `${cityLabel} · ` : ""}${status} · ${specialEventFormatLabel(edition.config)}`
                  }
                />
              </Pressable>
            </View>
          );
        }
        return (
          <Pressable
            key={edition.id}
            accessibilityRole="button"
            accessibilityLabel={`${edition.title}, ${status}`}
            accessibilityState={{ selected: highlighted }}
            onPress={() => onSelectEdition(edition)}
            style={({ pressed }) => ({
              width: unregisteredWidth,
              minHeight: 112,
              padding: 16,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              backgroundColor: "#1b222a",
              borderWidth: highlighted ? 2 : 1,
              borderColor: highlighted ? c.podiumGold : "rgba(255, 184, 0, 0.28)",
              borderRadius: 20,
              overflow: "hidden",
              opacity: pressed ? 0.78 : 1,
            })}
          >
            <CredentialBannerFill />
            <EventArt event={edition.sport} feature gold />
            <View style={{ flexShrink: 0 }}><CompeteIcon name={edition.sport} size={38} gold /></View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: "rgba(255, 184, 0, 0.12)", borderWidth: 1, borderColor: "rgba(255, 184, 0, 0.45)" }}>
                <CompeteIcon name="special" size={12} gold />
                <AppText role="caption" style={{ color: c.podiumGold }}>{specialEventFormatLabel(edition.config)}</AppText>
              </View>
              <AppText role="label" style={{ color: c.white }}>{edition.title}</AppText>
              <AppText role="caption" style={{ color: "rgba(255, 255, 255, 0.72)" }}>
                {cityLabel ? `${cityLabel} · ${edition.subtitle || `${edition.entrantCount} registered`}` : edition.subtitle || `${edition.entrantCount} registered`}
              </AppText>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", minHeight: 38, gap: 6, paddingHorizontal: 14, borderRadius: 99, backgroundColor: "#12161c", borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.16)" }}>
              <AppText role="label" style={{ color: c.white }}>{status}</AppText>
              <AppIcon name="chevron" size={16} color={c.white} />
            </View>
          </Pressable>
        );
      })
    : SPORTS.map(sport => (
        <Pressable key={sport.id} accessibilityRole="button" accessibilityLabel={`${sport.name} with your crew`} onPress={() => onChoose(sport.id)} style={({ pressed }) => ({ width: bannerWidth, minHeight: 112, padding: 16, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#1b222a", borderWidth: 1, borderColor: "rgba(255, 184, 0, 0.28)", borderRadius: 20, overflow: "hidden", opacity: pressed ? 0.78 : 1 })}>
          <CredentialBannerFill />
          <EventArt event="running" feature gold />
          <View style={{ flexShrink: 0 }}><CompeteIcon name="crew" size={38} gold /></View>
          <View style={{ flex: 1, gap: 4 }}><View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: "rgba(255, 184, 0, 0.12)", borderWidth: 1, borderColor: "rgba(255, 184, 0, 0.45)" }}><CompeteIcon name="special" size={12} gold /><AppText role="caption" style={{ color: c.podiumGold }}>Special event</AppText></View><AppText role="label" style={{ color: c.white }}>{sport.name} challenge</AppText><AppText role="caption" style={{ color: "rgba(255, 255, 255, 0.72)" }}>Compete with your crew</AppText></View><View style={{ flexDirection: "row", alignItems: "center", minHeight: 38, gap: 6, paddingHorizontal: 14, borderRadius: 99, backgroundColor: "#12161c", borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.16)" }}><AppText role="label" style={{ color: c.white }}>Join</AppText><AppIcon name="chevron" size={16} color={c.white} /></View>
        </Pressable>
      ));

  return (
    <View style={{ gap: 6 }}>
      <Animated.ScrollView
        ref={carousel.ref}
        style={pageCarouselStyles.viewport}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToOffsets={count > 1 ? snapOffsets : undefined}
        decelerationRate="fast"
        scrollEventThrottle={16}
        accessibilityLabel={hasEditions ? "Special events carousel" : "Crew events carousel"}
        onScroll={carousel.onScroll}
        onScrollEndDrag={carousel.onScrollEndDrag}
        onMomentumScrollEnd={carousel.onMomentumScrollEnd}
        contentContainerStyle={[pageCarouselStyles.content, { gap: 12, alignItems: "flex-start", paddingTop: 4, paddingBottom: 22 }]}
      >
        {cards}
      </Animated.ScrollView>
      <CarouselPageIndicator
        count={count}
        page={carousel.page}
        scrollX={carousel.scrollX}
        offsets={snapOffsets}
        accessibilityLabel={`Special event ${Math.min(carousel.page + 1, count)} of ${count}`}
      />
    </View>
  );
}

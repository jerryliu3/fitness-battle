import { pageCarouselStyles } from "../ui/carousel-styles";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, View } from "react-native";
import { useFocusEffect } from "expo-router";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import {
  CREW_INVITE_WEEKLY_PLACEHOLDER,
  crewOverview,
  crewReplayEvents,
  crewReplayHighlightMember,
  crewVenueMemberRoute,
  crewVenueRouteProgress,
  crewVenueRouteSegments,
  crewVenueWeekRouteProgress,
  PARTICIPANT_SELECTED_GOLD,
  readCrewReplay,
  resolveCrewWeekMetric,
  weeklyPeriodBounds,
  type CrewActivityPage,
  type CrewOverviewInput,
} from "@fitness-battle/shared";
import { useAppTheme, useThemeColors } from "../theme";
import { FocusButton, useFocusStyles } from "../ui/focus";
import { AppText } from "../ui/section";
import { AppIcon } from "../ui/app-icon";
import { UserAvatar } from "../ui/user-avatar";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { CrewVenue } from "./crew-venue";
import { CrewRelay } from "./crew-relay";
import { useCrewContractModal } from "./crew-passport";
import { CrewBadgeCard } from "./crew-badge-card";
import { CrewDerbyCard } from "./crew-derby";
import { useAuth } from "../lib/auth";
import { requestApi } from "../lib/api";
import { mobileEnv } from "../lib/env";

const ROSTER_STACK_MAX = 5;
const ROSTER_AVATAR_SIZE = 30;
const ROSTER_AVATAR_OVERLAP = 9;

function CrewRosterLink({
  lineup,
  stackBorderColor,
  onPress,
}: {
  lineup: readonly { user_id: string; display_name: string; avatar_url?: string | null }[];
  stackBorderColor: string;
  onPress: () => void;
}) {
  const c = useThemeColors();
  const stack = lineup.slice(0, ROSTER_STACK_MAX);
  const count = lineup.length;
  const memberLabel = `${count} ${count === 1 ? "member" : "members"}`;
  const stackWidth = stack.length ? ROSTER_AVATAR_SIZE + (stack.length - 1) * (ROSTER_AVATAR_SIZE - ROSTER_AVATAR_OVERLAP) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${memberLabel}`}
      onPress={onPress}
      style={{ alignItems: "flex-end", gap: 6, minHeight: 44, justifyContent: "center" }}
    >
      {stack.length > 0 ? (
        <View style={{ flexDirection: "row", width: stackWidth, height: ROSTER_AVATAR_SIZE }}>
          {stack.map((member, index) => (
            <View
              key={member.user_id}
              style={{
                position: "absolute",
                left: index * (ROSTER_AVATAR_SIZE - ROSTER_AVATAR_OVERLAP),
                zIndex: stack.length - index,
                borderRadius: ROSTER_AVATAR_SIZE / 2,
                borderWidth: 2,
                borderColor: stackBorderColor,
              }}
            >
              <UserAvatar src={member.avatar_url} name={member.display_name} size={ROSTER_AVATAR_SIZE - 4} />
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <AppText role="label" secondary>
          {memberLabel}
        </AppText>
        <AppIcon name="chevron" size={14} color={c.muted} />
      </View>
    </Pressable>
  );
}

function MemberProgressAvatar({
  src,
  name,
  progress,
  selected,
  lineColor,
}: {
  src?: string | null;
  name: string;
  progress: number;
  selected: boolean;
  lineColor: string;
}) {
  const size = 50;
  const stroke = 2.75;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dashOffset = circ * (1 - clamped);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg
        accessible={false}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ position: "absolute", top: 0, left: 0 }}
      >
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={selected ? PARTICIPANT_SELECTED_GOLD : lineColor}
          strokeWidth={stroke}
          strokeOpacity={selected ? 0.35 : 0.75}
        />
        {clamped > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={PARTICIPANT_SELECTED_GOLD}
            strokeWidth={stroke}
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <UserAvatar src={src} name={name} size={38} />
    </View>
  );
}

type Props = CrewOverviewInput & {
  crewId: string;
  crewName: string;
  onSelectMember: (id: string) => void;
  onViewMembers: () => void;
  hiddenIds: readonly string[];
  invitePreview?: boolean;
  onParentScrollLock?: (locked: boolean) => void;
};
export function CrewOverview({ crewId, crewName, onSelectMember, onViewMembers, hiddenIds, invitePreview = false, onParentScrollLock, ...input }: Props) {
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const gradientId = useId().replace(/[^a-z0-9]/gi, "");
  const f = useFocusStyles();
  const reduced = useReducedMotion();
  const { user, accessToken, offlineMode } = useAuth();
  const [compareOpen, setCompareOpen] = useState(false);
  const [lanes, setLanes] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [venueUnavailable, setVenueUnavailable] = useState(false);
  const [replayEntries, setReplayEntries] = useState<CrewOverviewInput["entries"]>();
  const [replayError, setReplayError] = useState("");
  const contractUi = useCrewContractModal(crewId, input);
  const { passport, contract } = contractUi;
  const activeMetric = resolveCrewWeekMetric({
    format: input.format,
    sport: input.sport,
    contract: contract ? { metric: contract.metric, target: contract.target } : null,
  });
  const replaySport = activeMetric === "distance_m" ? input.sport : null;
  const weekStart = weeklyPeriodBounds(new Date(input.now)).startsAt.toISOString();
  useEffect(() => {
    setReplayEntries(undefined);
    setReplayError("");
    if (offlineMode) { setReplayEntries(input.entries); return; }
    if (!accessToken) return;
    let active = true;
    void readCrewReplay(cursor => {
      const params = new URLSearchParams({ crewId, since: weekStart, limit: "100" });
      if (cursor) { params.set("before", cursor.before); params.set("beforeId", cursor.beforeId); }
      return requestApi<CrewActivityPage>(mobileEnv.apiUrl, accessToken, `/api/crews/activities?${params}`);
    }, replaySport).then(rows => { if (active) setReplayEntries(rows); }).catch(() => { if (active) setReplayError("Replay unavailable"); });
    return () => { active = false; };
  }, [crewId, accessToken, offlineMode, replaySport, weekStart]);
  const overviewInput = useMemo<CrewOverviewInput>(
    () => ({ ...input, contract: contract ? { metric: contract.metric, target: contract.target } : null }),
    [input, contract?.metric, contract?.target],
  );
  const events = useMemo(() => crewReplayEvents(overviewInput, offlineMode ? overviewInput.entries : replayEntries ?? []), [replayEntries, overviewInput, offlineMode]);
  const full = crewOverview(overviewInput, 1, events);
  const [frame, setFrame] = useState(1);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const [playing, setPlaying] = useState(false);
  const [trackWidth, setTrackWidth] = useState(1);
  const [chartPanelHeight, setChartPanelHeight] = useState(0);
  const view = crewOverview(overviewInput, frame, events);
  useFocusEffect(useCallback(() => () => setPlaying(false), []));
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => { if (state !== "active") setPlaying(false); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!playing || !events.length) return;
    if (reduced) { setFrame(1); setPlaying(false); return; }
    let animation = 0, lastPaint = 0;
    const from = frameRef.current, started = Date.now();
    const duration = Math.min(12000, Math.max(1800, events.length * 700));
    const tick = () => {
      const elapsed = Date.now() - started;
      const next = Math.min(1, from + elapsed / duration);
      if (elapsed - lastPaint >= 32 || next === 1) { setFrame(next); lastPaint = elapsed; }
      if (next < 1) animation = requestAnimationFrame(tick); else setPlaying(false);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [playing, reduced, events.length]);
  const [lineupWidth, setLineupWidth] = useState(320);
  const cardWidth = Math.max(82, Math.min(104, (lineupWidth - 28) / 3.6));
  const ringGoalDenominator = Math.max(
    1,
    (view.relay.target ?? full.relay.model.total) / Math.max(1, input.members.length),
  );
  const selectFrame = (value: number) => { if (!events.length) return; setPlaying(false); setFrame(Math.max(0, Math.min(1, value))); };
  const scrubTrack = (locationX: number) => selectFrame(locationX / Math.max(1, trackWidth));
  const selectMember = (id: string | null) => setSelectedMemberId(current => current === id ? null : id);
  const relayModel = view.relay.model;
  const paintRelayModel = frame >= 1 ? full.relay.model : relayModel;
  const venueBackdrop = mode === "dark" ? "#233831" : "#c4d2c4";
  const groupRouteFill = crewVenueWeekRouteProgress(full.relay.model.total, full.relay.target);
  const groupTrackSegments = useMemo(
    () => crewVenueRouteSegments(full.relay.model),
    [full.relay.model],
  );
  const laneRouteFill = useMemo(
    () => crewVenueRouteProgress(paintRelayModel),
    [paintRelayModel],
  );
  const laneTrackSegments = useMemo(
    () => crewVenueRouteSegments(paintRelayModel),
    [paintRelayModel],
  );
  const venueProgress = lanes ? laneRouteFill : groupRouteFill;
  const replayFocusId = frame < 1 && events.length ? crewReplayHighlightMember(events, frame) : null;
  const focusMemberId = replayFocusId ?? selectedMemberId;
  /** Group lane always shows every contributor; member focus only tints lanes in Individual. */
  const venueHighlightMemberId = lanes ? focusMemberId : replayFocusId;
  const trackSegments = lanes
    ? laneTrackSegments
    : venueHighlightMemberId
      ? groupTrackSegments
      : [];
  const weeklyContributions = new Map(full.relay.model.segments.map(segment => [segment.id, segment.value]));
  const members = input.members
    .filter(member => !hiddenIds.includes(member.user_id))
    .sort((a, b) => a.user_id.localeCompare(b.user_id))
    .map(member => {
      const contribution = relayModel.segments.find(segment => segment.id === member.user_id);
      const value = contribution?.value ?? 0;
      const relayStripeFraction = contribution?.fraction ?? 0;
      return {
        id: member.user_id,
        name: member.display_name,
        label: `${member.display_name}, ${view.volume(value)}`,
        routeFraction: crewVenueMemberRoute(relayModel, value, relayStripeFraction),
        routeValue: weeklyContributions.get(member.user_id) ?? 0,
        avatarUrl: member.avatar_url ?? null,
      };
    });
  const selected = members.find(member => member.id === selectedMemberId);
  const comparison = full.lineup
    .filter(member => !hiddenIds.includes(member.user_id))
    .map(member => ({
      id: member.user_id,
      name: member.display_name,
      value: weeklyContributions.get(member.user_id) ?? 0,
    }));
  const comparisonMax = Math.max(1, ...comparison.map(member => member.value));
  const rosterLineup = full.lineup.filter(member => !hiddenIds.includes(member.user_id));
  const rosterStackBorder = venueUnavailable ? c.card : venueBackdrop;
  return <><View style={{ gap: 22 }}>
  {invitePreview ? (
    <View style={[f.card, { gap: 8, paddingVertical: 16, paddingHorizontal: 18 }]}>
      <AppText role="label">Weekly field</AppText>
      <AppText role="body" secondary>
        {CREW_INVITE_WEEKLY_PLACEHOLDER}
      </AppText>
    </View>
  ) : (
    <View style={[f.card, { gap: 8, padding: 14, borderRadius: 22, overflow: "hidden", backgroundColor: venueUnavailable ? c.card : "transparent" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
          <AppText role="heading" numberOfLines={2} style={{ flexShrink: 1 }}>{contract?.title ?? "Exercise"}</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change weekly contract"
            hitSlop={8}
            onPress={contract ? contractUi.openSummary : contractUi.openEditor}
            style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" }}
          >
            <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={c.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
            </Svg>
          </Pressable>
        </View>
        {!venueUnavailable && <View accessibilityLabel="Track layout" style={{ flexDirection: "row", borderRadius: 22, padding: 2, backgroundColor: c.soft }}>
          {(["Group", "Individual"] as const).map((label, index) => {
            const current = lanes === Boolean(index);
            return <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: current }}
              onPress={() => setLanes(Boolean(index))}
              style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 20, backgroundColor: current ? c.card : "transparent" }}>
              <AppText role="caption" secondary={!current}>{label}</AppText>
            </Pressable>;
          })}
        </View>}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 6, flex: 1, minWidth: 0 }}>
          <AppText role="hero">{view.reading}</AppText>
          <AppText role="body" secondary>{view.targetReading != null ? `/ ${view.targetReading} ` : ""}{view.unit}</AppText>
        </View>
        {rosterLineup.length > 0 ? (
          <CrewRosterLink lineup={rosterLineup} stackBorderColor={rosterStackBorder} onPress={onViewMembers} />
        ) : null}
      </View>

      <View
        onLayout={(event) => setChartPanelHeight(event.nativeEvent.layout.height)}
        style={{ marginHorizontal: -14, marginBottom: -14, paddingHorizontal: 14, paddingBottom: 14, gap: 8, overflow: "hidden" }}
      >
        {!venueUnavailable && chartPanelHeight > 0 ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: chartPanelHeight }}>
            <Svg width="100%" height={chartPanelHeight}>
              <Defs><LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2={chartPanelHeight} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={mode === "dark" ? "#34443d" : "#e0e8dc"} />
                <Stop offset="1" stopColor={mode === "dark" ? "#233831" : "#c4d2c4"} />
              </LinearGradient></Defs>
              <Rect width="100%" height={chartPanelHeight + 2} fill={`url(#${gradientId})`} />
            </Svg>
          </View>
        ) : null}
        {venueUnavailable ? <CrewRelay
          {...overviewInput}
          entries={view.entries}
          model={view.relay.model}
          compact
          collectiveGold
          selectedMemberId={selectedMemberId}
          highlightMemberId={venueHighlightMemberId}
          hiddenIds={hiddenIds}
          onSelectMember={selectMember}
        /> : <View style={{ marginHorizontal: -14, backgroundColor: venueBackdrop }}>
          <CrewVenue
            model={{
              type: "crew-scene",
              lanes,
              profileAction: true,
              comparisonOpen: compareOpen,
              progress: venueProgress,
              routeTarget: full.relay.target,
              crewTotal: full.relay.model.total,
              selected: selectedMemberId,
              highlightMemberId: venueHighlightMemberId,
              trackSegments,
              reducedMotion: reduced,
              backdrop: venueBackdrop,
              members,
            }}
            onSelect={selectMember}
            onViewProfile={onSelectMember}
            onToggleComparison={() => setCompareOpen(open => !open)}
            onUnavailable={() => setVenueUnavailable(true)}
            onParentScrollLock={onParentScrollLock}
          />
        </View>}
        {selected && <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View accessibilityLiveRegion="polite" style={{ flex: 1 }}>
            <AppText role="label">{selected.name}</AppText>
            <AppText role="caption" secondary>
              {full.volume(weeklyContributions.get(selected.id) ?? 0)} this week
              {full.relay.model.total > 0 ? ` · ${((full.relay.model.segments.find(segment => segment.id === selected.id)?.share ?? 0) * 100).toFixed(1)}% of crew` : ""}
            </AppText>
          </View>
          {venueUnavailable && <Pressable accessibilityRole="button" accessibilityLabel={`View profile for ${selected.name}`} onPress={() => onSelectMember(selected.id)}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <AppText role="label">View profile</AppText>
          </Pressable>}
        </View>}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause replay" : "Replay this week"} accessibilityState={{ selected: playing }} onPress={() => { if (!events.length) return; if (!playing && frame === 1) setFrame(0); setPlaying(!playing); }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: PARTICIPANT_SELECTED_GOLD, alignItems: "center", justifyContent: "center" }}>
            <AppIcon name={playing ? "pause" : "play"} size={16} color="#223730" />
          </Pressable>
          <View accessible accessibilityRole="adjustable" accessibilityLabel="Weekly replay timeline" accessibilityState={{ disabled: !events.length }} accessibilityValue={{ min: 0, max: 100, now: Math.round(frame * 100), text: view.replayLabel }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={e => selectFrame(frame + (e.nativeEvent.actionName === "increment" ? 0.05 : -0.05))} onLayout={e => setTrackWidth(e.nativeEvent.layout.width)} onStartShouldSetResponder={() => events.length > 0} onResponderTerminationRequest={() => false} onResponderGrant={e => scrubTrack(e.nativeEvent.locationX)} onResponderMove={e => scrubTrack(e.nativeEvent.locationX)} style={{ flex: 1, height: 44, justifyContent: "center" }}>
            <View pointerEvents="none" style={{ height: 4, borderRadius: 4, backgroundColor: c.line }}>
              <View style={{ height: 4, width: `${frame * 100}%`, borderRadius: 4, backgroundColor: PARTICIPANT_SELECTED_GOLD }} />
            </View>
            <View pointerEvents="none" style={{ position: "absolute", left: `${frame * 100}%`, marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: PARTICIPANT_SELECTED_GOLD, borderWidth: 2, borderColor: c.card }} />
          </View>
          <AppText role="caption" secondary>{view.replayLabel}</AppText>
        </View>

        {compareOpen && !venueUnavailable && comparison.length > 0 && <View style={{ borderTopWidth: 1, borderTopColor: c.line }}>
        {comparison.map(member => {
          const label = full.volume(member.value);
          const isSelected = selectedMemberId === member.id;
          return <Pressable key={member.id} accessibilityRole="button"
            accessibilityLabel={`${member.name}, ${label} this week`}
            accessibilityState={{ selected: isSelected }} onPress={() => selectMember(member.id)}
            style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <AppText role="caption" numberOfLines={1} style={{ width: "37%" }}>{member.name}</AppText>
            <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: c.line }}>
              <View style={{ width: `${member.value / comparisonMax * 100}%`, height: 5, borderRadius: 3,
                backgroundColor: isSelected ? PARTICIPANT_SELECTED_GOLD : c.muted }} />
            </View>
            <AppText role={isSelected ? "label" : "caption"} style={{ minWidth: 53, textAlign: "right" }}>{label}</AppText>
          </Pressable>;
        })}
        </View>}
      </View>

      {!contract ? (
        <View style={{ paddingTop: 4, gap: 8 }}>
          {!passport.available ? (
            <AppText role="caption" secondary>{passport.unavailable}</AppText>
          ) : passport.error && !passport.data ? (
            <FocusButton secondary label="Refresh" onPress={() => void passport.reload()} />
          ) : passport.data ? (
            <FocusButton secondary label="Set weekly contract" onPress={contractUi.openEditor} />
          ) : null}
        </View>
      ) : null}
      {replayError ? <AppText role="caption" secondary>{replayError}</AppText> : null}
    </View>
  )}
    {(invitePreview || venueUnavailable) && <View style={{ gap: 12 }} onLayout={e => setLineupWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <AppText role="heading" accessibilityRole="header">Crew mates</AppText>
        <Pressable accessibilityRole="button" onPress={onViewMembers} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <AppText role="label" secondary>View all</AppText>
          <AppIcon name="chevron" size={14} color={c.muted} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + 10} decelerationRate="fast" style={pageCarouselStyles.viewport} contentContainerStyle={[pageCarouselStyles.content, { gap: 10 }]}>
        {full.lineup.map(m => {
          const isSelected = selectedMemberId === m.user_id;
          const isSelf = m.user_id === user?.id;
          if (hiddenIds.includes(m.user_id)) return null;
          const memberVal = view.relay.model.segments.find(s => s.id === m.user_id)?.value ?? 0;
          return (
              <Pressable
                key={m.user_id}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Compare ${m.display_name}'s contribution`}
                onPress={() => {
                  setSelectedMemberId(m.user_id);
                  onSelectMember(m.user_id);
                }}
                style={({ pressed }) => ({
                  width: cardWidth,
                  minHeight: 44,
                  alignItems: "center",
                  gap: 8,
                  paddingVertical: 12,
                  paddingHorizontal: 8,
                  borderRadius: 16,
                  backgroundColor: c.card,
                  borderWidth: 1,
                  borderColor: isSelected ? PARTICIPANT_SELECTED_GOLD : c.line,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <MemberProgressAvatar
                  src={m.avatar_url}
                  name={m.display_name}
                  progress={memberVal > 0 ? Math.max(0.08, memberVal / ringGoalDenominator) : 0}
                  selected={isSelected}
                  lineColor={c.line}
                />
                <View style={{ alignItems: "center", gap: 2, width: "100%" }}>
                  <AppText role="label" numberOfLines={1}>
                    {m.display_name.split(" ")[0]}{isSelf ? " · You" : ""}
                  </AppText>
                  <AppText role="caption" secondary numberOfLines={1}>
                    {view.volume(memberVal)}
                  </AppText>
                </View>
              </Pressable>
            );
        })}
      </ScrollView>
    </View>}
    <CrewBadgeCard crewName={crewName} badges={passport.data?.badges} units={input.units} />

    <CrewDerbyCard crewId={crewId} sport={input.sport} units={input.units} />
  </View>{contractUi.sheet}</>;
}

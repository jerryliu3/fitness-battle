import { TextField } from "../ui/text-field";
import { useFocusStyles } from "../ui/focus";
import { useThemeColors } from "../theme";
import { AthleteProfileSheet } from "./athlete-profile-sheet";
import { RankAvatar } from "../ui/rank-symbol";
import { AppText, SectionStack } from "../ui/section";
import { AppIcon } from "../ui/app-icon";
import { alpineTrail } from "../ui/club-art";

import { CrewOverview } from "./crew-overview";
import {
  CREW_SPORT_OPTIONS,
  SPORTS,
  type CrewFormatOption,
  type CrewSportOption,
  type SportId,
  type CrewBoardPin,
  competitionTrack,
  competeNow,
  countsForTraining,
  countsOnTrack,
  buildCrewSettingsPatch,
  canSaveCrewSettings,
  crewSettingsTargetConfig,
  crewWeeklyMeasureOptions,
  formatCrewRelayVolume,
  rankSymbolForScore,
  resolveCrewWeekMetric,
  resolveEditableCrewSettings,
  weeklyPeriodBounds,
  dayKey,
  APP_TIMEZONE,
  accountTimeZone,
  crewMemberWeekValue,
  crewLineup,
  crewInviteHttpsUrl,
  PUBLIC_SHARE_ORIGIN,
  humanizeCrewApiError,
} from "@fitness-battle/shared";
import { CrewInviteLanding } from "./crew-invite-landing";
import { useCrewPassport } from "./use-crew-passport";
import { useCrewInviteFlow } from "./use-crew-invite-flow";
import { GuestEntrySheet } from "./guest-entry-sheet";
import { useGuestEntryPrompt } from "../lib/guest-entry";
import { Chip, ChipRow } from "../ui/chip";
import { NumberStepper } from "../ui/number-stepper";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageBackground, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { mobileEnv } from "../lib/env";
import { requestApi } from "../lib/api";
import { useCachedApi } from "../lib/use-cached-api";
import { playCue } from "../lib/haptics";
import { FocusButton, FocusSheet } from "../ui/focus";
import { AnchoredMenu, AnchoredMenuItem, useAnchoredMenu } from "../ui/anchored-menu";
export interface PrivateCrew {
  id: string;
  name: string;
  invite_code: string;
  sport: string;
  format: string;
  target_sessions: number;
  journey_km: number;
  target_hours?: number;
}
interface Member {
  effort_score?: number | null;
  avatar_url?: string | null;
  crew_id: string;
  user_id: string;
  display_name: string;
  rest_week: string | null;
  status?: string;
}
interface Entry {
  crew_id: string;
  user_id: string;
  activity_id: string;
  session_count?: number;
  distance_m: number;
  moving_sec: number;
  started_at: string;
  sport: string;
  disposition: string;
}
export interface CrewData {
  crews: { crew_id: string; crews: PrivateCrew | null }[];
  members: Member[];
  entries: Entry[];
  progress?: Entry[];
  previousProgress?: {crew_id:string;user_id:string;distance_m:number;moving_sec:number;session_count:number}[];
  previousProgressAvailable?: Record<string,boolean>;
  notices: { id: string; body: string }[];
  seasonWeeks?: Record<string, number>;
}
export function useCrewApi() {
  const { user, accessToken, offlineMode } = useAuth();
  const live = !!user && !offlineMode && !!accessToken;
  const { data, error, busy, reload } = useCachedApi<CrewData>("/api/crews");
  const request = useCallback(
    async (path: string, body?: object, method?: string) => {
      if (!live) throw Error("Private crews need a live signed-in account.");
      return requestApi<{ crew?: PrivateCrew; pin?: CrewBoardPin; saved?: number }>(
        mobileEnv.apiUrl, accessToken, `/api/crews${path}`, { body, method },
      );
    },
    [live, accessToken],
  );
  return { data: data ?? null, error, busy, reload, request, live };
}

function crewError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Could not reach your crew.";
  return humanizeCrewApiError(raw);
}
function inviteLink(code: string): string {
  return crewInviteHttpsUrl(PUBLIC_SHARE_ORIGIN, code);
}

export function CrewHub({ membersOnly = false, crewId = "" }: { membersOnly?: boolean; crewId?: string } = {}) {
const c=useThemeColors();
const f=useFocusStyles();
  const headerAction = {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1,
    borderColor: c.line, backgroundColor: c.card,
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  } as const;


  const { state, refresh, dispatch } = useCompeteStore();
  const { user } = useAuth();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = blocks.map(item => item.id);
  const router = useRouter();
  const params = useLocalSearchParams<{ invite?: string | string[] }>();
  const api = useCrewApi();
  const [selected, setSelected] = useState(crewId);
  const switcherMenu = useAnchoredMenu({ minWidth: 220, estimatedHeight: 240 });
  const createAfterSwitch = useRef(false);
  const [panel, setPanel] = useState<
    "add" | "invite" | "manage" | "leave" | "members" | null
  >(null);
  const [viewingMember, setViewingMember] = useState<Member | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editName, setEditName] = useState("");
  const [editSport, setEditSport] = useState<CrewSportOption>("all");
  const [editFormat, setEditFormat] = useState<CrewFormatOption>("duration");
  const [editTarget, setEditTarget] = useState<number>(10);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [guestAuthOpen, setGuestAuthOpen] = useState(false);
  const inviteFlow = useCrewInviteFlow({
    inviteParam: params.invite,
    userId: user?.id,
    router,
    joinCrew: async (code) => {
      setNote("");
      try {
        await write("/join", { code });
        await api.reload();
        return true;
      } catch (error) {
        setNote(crewError(error));
        return false;
      }
    },
    onGuestAccept: () => setGuestAuthOpen(true),
  });
  const {
    inviteCode,
    invitePreview,
    invitePreviewLoading,
    invitePreviewError,
    inviteJoinBusy,
    clearInviteFlow,
    acceptInvite,
  } = inviteFlow;
  const guestNext = inviteCode ? `/field?invite=${encodeURIComponent(inviteCode)}` : "/field";
  const guest = useGuestEntryPrompt(user?.id, { enabled: !inviteCode, nextPath: guestNext });
  const flight = useRef(false);
  const owner = useRef(user?.id);
  owner.current = user?.id;
  useEffect(() => {
    setSelected(crewId);
    setViewingMember(null);
    setPanel(null);
    setNote("");
    setName("");
    setCode("");
  }, [user?.id]);
  useFocusEffect(
    useCallback(() => {
      void api.reload();
      const timer = setInterval(() => {
        void api.reload();
      }, 60000);
      return () => clearInterval(timer);
    }, [api.reload]),
  );
  const pin =
    state?.crewBoard &&
    state.crewBoard.crewId !== "solo" &&
    !state.crewBoard.crewId.startsWith("field:")
      ? state.crewBoard
      : null;
  const rawCrews = (api.data?.crews ?? []).flatMap((r) =>
    r.crews ? [r.crews] : [],
  );
  if (pin && !rawCrews.some((c) => c.id === pin.crewId))
    rawCrews.push({
      id: pin.crewId,
      name: pin.crewName,
      invite_code: "WEEKLY",
      sport: pin.sport,
      format: "volume",
      target_sessions: 4,
      journey_km: 60,
    });
  const solo = rawCrews.length === 0;
  const selfId = user?.id ?? "guest";
  const now = state ? competeNow(state) : new Date();
  const week = weeklyPeriodBounds(now);
  const preview: PrivateCrew = {
    id: "solo-preview",
    name:
      state?.name && state.name !== "Guest" && state.name !== "Anonymous Athlete"
        ? `${state.name}’s Circle`
        : "Your Circle",
    invite_code: "",
    sport: "all",
    format: "duration",
    target_sessions: 4,
    journey_km: 40,
    target_hours: 10,
  };
  const crews = solo ? [preview] : rawCrews;
  const crew = crews.find((c) => c.id === selected) ?? crews[0]!;
  const rawMembers: Member[] = solo
    ? [
        {
          crew_id: crew.id,
          user_id: selfId,
          display_name: state?.name ?? "Athlete",
          rest_week: null,
        },
      ]
    : (pin
        ? pin.members.map(
            (member): Member => ({
              crew_id: pin.crewId,
              user_id: !api.live && member.name === state?.name && user ? user.id : member.id,
              display_name: member.name,
              effort_score: competitionTrack(pin.sport) === "verified" ? member.verifiedElo : member.elo,
              avatar_url: member.id === selfId ? state?.avatarUrl : member.avatarUrl,
              rest_week: null,
            }),
          )
        : (api.data?.members ?? [])
      ).filter(
        (m) => m.crew_id === crew.id && (!m.status || m.status === "active"),
      );
  const members = rawMembers.map(m => m.user_id === selfId ? { ...m, avatar_url: state?.avatarUrl ?? null } : m);
  const soloAllSports = crew.format === "duration" || crew.format === "personal_target" || crew.sport === "strength" || crew.sport === "all";
  const entries: Entry[] = solo
    ? (state?.activities ?? [])
        .filter(
          (a) =>
            (soloAllSports ? countsForTraining(a) : countsOnTrack(a, "open") && a.sport === crew.sport) &&
            new Date(a.startedAt) >= week.startsAt &&
            new Date(a.startedAt) < week.endsAt &&
            new Date(a.startedAt) <= now,
        )
        .map((a) => ({
          crew_id: crew.id,
          user_id: selfId,
          activity_id: a.id,
          distance_m: a.distanceM,
          moving_sec: a.movingSec,
          started_at: a.startedAt,
          sport: a.sport,
          disposition: "counted",
        }))
    : (pin
        ? pin.members.map((member) => ({
            crew_id: pin.crewId,
            user_id: !api.live && member.name === state?.name && user ? user.id : member.id,
            activity_id: `preview-${member.id}`,
            distance_m: member.distanceM ?? 0,
            moving_sec: member.movingSec ?? 0,
            started_at: pin.waveStart,
            sport: pin.sport,
            disposition: "counted",
          }))
        : (api.data?.progress ?? api.data?.entries ?? [])
      ).filter((e) => e.crew_id === crew.id && e.disposition === "counted");
  const weekKey = dayKey(week.startsAt, APP_TIMEZONE);
  const previousDistanceM = api.data?.previousProgressAvailable?.[crew.id]
    ? (api.data.previousProgress??[]).filter(row=>row.crew_id===crew.id && members.some(m=>m.user_id===row.user_id)).reduce((sum,row)=>sum+Number(row.distance_m),0)
    : null;
  const passportInput = useMemo(
    () => ({
      members: members.map((m) => ({
        user_id: m.user_id,
        display_name: m.display_name,
        avatar_url: m.avatar_url,
      })),
      entries,
      sport: crew.sport,
      format: crew.format,
      targetSessions: crew.target_sessions,
      targetDistanceM: crew.journey_km * 1000,
      previousDistanceM,
      now: (state ? competeNow(state) : new Date()).toISOString(),
      units: state?.units,
    }),
    [
      members,
      entries,
      crew.sport,
      crew.format,
      crew.target_sessions,
      crew.journey_km,
      previousDistanceM,
      state,
    ],
  );
  const { data: crewPassport } = useCrewPassport(crew.id, passportInput);
  const weekContract = crewPassport?.contract
    ? { metric: crewPassport.contract.metric, target: crewPassport.contract.target }
    : null;
  const weekMetric = resolveCrewWeekMetric({
    format: crew.format,
    sport: crew.sport,
    contract: weekContract,
  });
  const memberTotal = (id: string) => crewMemberWeekValue(entries, id, weekMetric);
  const memberContribution = (id: string) =>
    formatCrewRelayVolume(
      weekMetric === "sessions",
      crew.sport as SportId,
      memberTotal(id),
      state?.units,
      weekMetric,
    );
  function requireCrewAccount(action: () => void) {
    if (user) {
      action();
      return;
    }
    setGuestAuthOpen(true);
  }

  function open(next: typeof panel) {
    if (next === "members") {
      requireCrewAccount(() => {
        router.push({ pathname: "/crew-members", params: { crewId: crew.id } });
      });
      return;
    }
    requireCrewAccount(() => {
      setNote("");
      setName("");
      setCode("");
      if (next === "manage") {
        const resolved = resolveEditableCrewSettings(crew);
        setEditName(crew.name);
        setEditSport(resolved.sport);
        setEditFormat(resolved.format);
        setEditTarget(resolved.target);
      }
      setPanel(next);
    });
  }
  async function write(path: string, body: object, method?: string) {
    if (flight.current) return;
    if (solo && path !== "" && path !== "/join") {
      open("add");
      return;
    }
    flight.current = true;
    setBusy(true);
    setNote("");
    const id = user?.id;
    try {
      if (!api.live) {
        if (path === "" && method === "PATCH") {
          const patch = body as { name?: string; sport?: CrewSportOption };
          const requestedSport = patch.sport ?? "all";
          const nextSport: SportId = requestedSport === "all" ? (state?.primary ?? "running") : requestedSport;
          if (state?.crewBoard) {
            dispatch({
              type: "opt-in",
              sport: nextSport,
              crewBoard: {
                ...state.crewBoard,
                sport: nextSport,
                ...(patch.name ? { crewName: patch.name } : {}),
              },
            });
          }
          setPanel(null);
          setNote("Saved. Your crew settings are up to date.");
          return;
        }
        if (path === "") {
          const newName = (body as { name?: string }).name || "My Crew";
          const requestedSport = (body as { sport?: CrewSportOption }).sport ?? "all";
          const newSport: SportId = requestedSport === "all" ? (state?.primary ?? "running") : requestedSport;
          const newId = `demo-crew-${Date.now()}`;
          const newPin = {
            crewId: newId,
            crewName: newName,
            sport: newSport as SportId,
            waveStart: week.startsAt.toISOString(),
            weekEnd: week.endsAt.toISOString(),
            capacity: 8,
            memberIds: [selfId],
            syntheticIds: [],
            members: [
              {
                id: selfId,
                name: state?.name ?? "Athlete",
                elo: 1000,
                distanceM: 0,
                movingSec: 0,
                verifiedDistanceM: 0,
                verifiedMovingSec: 0,
              },
            ],
          };
          dispatch({ type: "opt-in", sport: newSport as SportId, crewBoard: newPin });
          setSelected(newId);
          setPanel(null);
          setNote("Saved. Your crew is up to date.");
          return;
        }
        if (path === "/join") {
          const inviteCode = (body as { code?: string }).code || "WEEKLY";
          const joinId = `demo-crew-${inviteCode.toLowerCase()}`;
          const joinPin = {
            crewId: joinId,
            crewName: `Crew ${inviteCode}`,
            sport: (state?.primary ?? "running") as SportId,
            waveStart: week.startsAt.toISOString(),
            weekEnd: week.endsAt.toISOString(),
            capacity: 8,
            memberIds: [selfId],
            syntheticIds: [],
            members: [
              {
                id: selfId,
                name: state?.name ?? "Athlete",
                elo: 1000,
                distanceM: 0,
                movingSec: 0,
                verifiedDistanceM: 0,
                verifiedMovingSec: 0,
              },
            ],
          };
          dispatch({ type: "opt-in", sport: (state?.primary ?? "running") as SportId, crewBoard: joinPin });
          setSelected(joinId);
          setPanel(null);
          setNote("Saved. Your crew is up to date.");
          return;
        }
        if (path === "/leave") {
          dispatch({ type: "clear-crew-board" });
          setSelected("");
          setPanel(null);
          setNote("You left the crew.");
          return;
        }
      }
      const result = await api.request(path, body, method);
      if (owner.current !== id) return;
      void playCue("success");
      const reloaded = await api.reload();
      if (owner.current !== id) return;
      if (result.crew?.id) setSelected(result.crew.id);
      if (path === "/leave") {
        setSelected(crewId);
        await refresh();
      }
      if (path === "/entries") {
        const saved = Number(result.saved ?? 0);
        setNote(
          !reloaded
            ? "Shared, but your crews could not refresh. Please refresh crews."
            : saved > 0
              ? `Shared ${saved} session${saved === 1 ? "" : "s"} with your crew.`
              : "Your sessions are already shared for this week.",
        );
      } else {
        setPanel(null);
        setName("");
        setCode("");
        setNote(
          !reloaded
            ? "Saved, but your crews could not refresh. Please refresh crews."
            : path === "/leave"
              ? "You left the crew."
              : "Saved. Your crew is up to date.",
        );
      }
    } catch (e) {
      if (owner.current === id) { void playCue("error"); setNote(crewError(e)); }
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  const lineup = crewLineup(members, entries, crew.sport, weekMetric);
  const membersView = (
<View style={{ gap: 16 }}>
            <AppText role="body" secondary >{crew.name}</AppText>
            <SectionStack>
            {lineup.map(m => hiddenIds.includes(m.user_id) ? <View key={m.user_id} style={{ minHeight: 72 }} /> : <Pressable key={m.user_id} style={[f.section, f.row]} accessibilityRole="button" accessibilityLabel={`View ${m.display_name}'s profile`} onPress={() => {
              setViewingMember(m);
              if (!membersOnly) setPanel(null);
            }}>
              <RankAvatar rank={rankSymbolForScore(m.effort_score)} src={m.avatar_url} name={m.display_name} size={64} />
              <View style={f.grow}><AppText role="row">{m.display_name}</AppText><AppText role="support" secondary >Active</AppText>
                <AppText role="support" secondary >{memberContribution(m.user_id)} this week</AppText>
              </View>
            </Pressable>)}
            </SectionStack>
          </View>
  );
  if (api.live && !api.data)
    return (
      <View style={f.section}>
        <AppText role="body" secondary >{api.error || "Loading your circle…"}</AppText>
        <FocusButton
          label="Refresh crews"
          onPress={() => void api.reload()}
          disabled={api.busy}
        />
      </View>
    );
  const memberSheet = <AthleteProfileSheet
    athlete={viewingMember ? {
      id: viewingMember.user_id, name: viewingMember.display_name, avatarUrl: viewingMember.avatar_url,
      you: viewingMember.user_id === user?.id, score: viewingMember.effort_score,
      contextLabel: "This week's crew contribution",
      contextValue: viewingMember.status === "former" ? undefined : memberContribution(viewingMember.user_id),
      contextDetail: `${crew.name} · ${Math.round(memberTotal(viewingMember.user_id) / Math.max(1, members.reduce((sum, m) => sum + memberTotal(m.user_id), 0)) * 100)}% of crew total`,
    } : null}
    onClose={() => setViewingMember(null)}
  />;
  if (membersOnly) return <>{membersView}{memberSheet}</>;
  return (
    <>
      <CrewInviteLanding
        inviteCode={inviteCode}
        loading={invitePreviewLoading}
        loadError={invitePreviewError}
        preview={invitePreview}
        joinBusy={inviteJoinBusy}
        joinError={inviteCode && note ? note : null}
        onAccept={() => {
          setNote("");
          void acceptInvite();
        }}
        onDecline={clearInviteFlow}
        onDismissError={clearInviteFlow}
      />
      {api.error ? (
        <FocusButton
          label="Refresh crews"
          secondary
          onPress={() => void api.reload()}
        />
      ) : null}
      {!inviteCode ? (
        solo ? (
        <SectionStack divided={false}>
        <ImageBackground source={alpineTrail} style={{height:200,justifyContent:"flex-end",padding:22,borderRadius:20,overflow:"hidden",backgroundColor:c.fieldDeep}}><View style={[StyleSheet.absoluteFill,{backgroundColor:"#081f3670"}]}/><AppText accessibilityRole="header" role="display" style={{ color: c.textOnFeature }}>Stronger together.</AppText><AppText role="body" secondary style={{ color: c.textOnFeature }}>A place for every pace.</AppText></ImageBackground>
        <View style={f.section}>
          <Text style={f.kicker}>Your people</Text>
          <AppText accessibilityRole="header" role="display" >Make room for your people.</AppText>
          <AppText role="body" secondary >
            Private crews share a week of effort, member standings and
            an optional shared field.
          </AppText>
          <FocusButton label="Create or join a crew" onPress={() => open("add")} />
          {!user ? (
            <AppText role="caption" secondary >
              Sign in to create or join a private crew.
            </AppText>
          ) : null}
        </View>
        </SectionStack>
        ) : (
        <SectionStack divided={false}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
              <View ref={switcherMenu.anchorRef} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Switch crew, ${crew.name}`} accessibilityState={{ expanded: switcherMenu.open }} onPress={switcherMenu.toggle} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <AppText accessibilityRole="header" role="display" numberOfLines={1} style={{ flexShrink: 1 }}>{crew.name}</AppText>
                  <View style={{ transform: [{ rotate: switcherMenu.open ? "270deg" : "90deg" }] }}><AppIcon name="chevron" size={16} /></View>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => open("members")} style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}>
                  <AppText role="caption" secondary>View members</AppText>
                </Pressable>
              </View>
              {user && <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Invite to crew" onPress={() => open("invite")} style={[headerAction, { width: undefined, minWidth: 68, paddingHorizontal: 14 }]}><AppText role="label">Invite</AppText></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Crew settings" onPress={() => open("manage")} style={headerAction}><AppIcon name="settings" size={20} /></Pressable>
              </View>}
          </View>
          <CrewOverview crewId={crew.id} crewName={crew.name} key={`${user?.id}:${crew.id}`} members={members} entries={entries} sport={crew.sport} format={crew.format} targetSessions={crew.target_sessions} targetHours={crew.target_hours ?? 10} targetDistanceM={crew.journey_km * 1000} previousDistanceM={previousDistanceM} units={state?.units} now={(state ? competeNow(state) : new Date()).toISOString()} displayTimeZone={state ? accountTimeZone(state) : undefined} hiddenIds={hiddenIds} onSelectMember={id => setViewingMember(members.find(m => m.user_id === id) ?? null)} onViewMembers={() => open("members")} />
        </SectionStack>
        )
      ) : null}
      <AnchoredMenu
        open={switcherMenu.open}
        onClose={() => {
          createAfterSwitch.current = false;
          switcherMenu.close();
        }}
        onDismiss={() => {
          if (!createAfterSwitch.current) return;
          createAfterSwitch.current = false;
          requireCrewAccount(() => open("add"));
        }}
        menuLayout={switcherMenu.menuLayout}
        accessibilityLabel="Close crew menu"
      >
        {crews.map((item) => (
          <AnchoredMenuItem
            key={item.id}
            label={item.name}
            selected={item.id === crew.id}
            onPress={() => {
              void playCue("selection");
              setSelected(item.id);
              switcherMenu.close();
            }}
          />
        ))}
        <AnchoredMenuItem
          label="New crew +"
          onPress={() => {
            createAfterSwitch.current = true;
            switcherMenu.close();
          }}
        />
      </AnchoredMenu>
      {memberSheet}
      {!panel && (note || api.error) ? (
        <AppText role="body" secondary  accessibilityLiveRegion="polite">
          {note || api.error}
        </AppText>
      ) : null}
      {!user && !inviteCode ? (
        <View style={f.section}>
          <Text style={f.kicker}>Make room for your people</Text>
          <AppText role="body" secondary>
            Private crews share a week of effort — invite codes, member standings, and an optional shared field when you register together.
          </AppText>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <FocusButton label="Create account" onPress={() => setGuestAuthOpen(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <FocusButton label="Sign in" secondary onPress={() => setGuestAuthOpen(true)} />
            </View>
          </View>
        </View>
      ) : null}
      <FocusSheet
        open={!!panel}
        minimal
        fullScreen={panel === "members"}
        title={
          panel === "add"
            ? "New crew"
            : panel === "invite"
              ? "Invite to crew"
              : panel === "members"
                ? "Members"
                : panel === "leave"
                  ? `Leave ${crew.name}?`
                  : "Your crew, your rhythm."
        }
        onClose={() => {
          if (!busy) {
            setPanel(null);
            setName("");
            setCode("");
            setNote("");
          }
        }}
      >
        {!user && panel !== "members" ? (
          <>
            <AppText role="body" secondary >
              Sign in to create or join a private crew.
            </AppText>
            <FocusButton
              label="Go to Athlete"
              onPress={() => {
                setPanel(null);
                router.navigate("/athlete");
              }}
            />
          </>
        ) : panel === "add" ? (
          <>
            <TextField
              label="Invite code"
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              autoFocus={false}
              editable={!busy}
            />
            <Text style={f.kicker}>or start a new crew</Text>
            <TextField
              label="Crew name"
              placeholder="e.g. Dawn Patrol"
              value={name}
              onChangeText={setName}
              maxLength={60}
              autoFocus={false}
              editable={!busy}
            />
            <AppText role="caption" secondary>
              Tracks all counted sports by weekly hours by default; adjust anytime in crew settings.
            </AppText>
            <FocusButton
              label={
                busy
                  ? "Saving…"
                  : code.trim()
                    ? "Join crew"
                    : name.trim()
                      ? "Create crew"
                      : "Join or create crew"
              }
              disabled={busy || (!code.trim() && !name.trim())}
              onPress={() =>
                code.trim()
                  ? void write("/join", { code: code.trim().toUpperCase() })
                  : void write("", {
                      name: name.trim(),
                      sport: "all",
                      format: "duration",
                      targetHours: 10,
                    })
              }
            />
          </>
        ) : solo ? (
          <>
            <AppText role="body" secondary >
              Create a crew first to invite your friends and share settings.
            </AppText>
            <FocusButton label="Create crew ＋" onPress={() => open("add")} />
          </>
        ) : panel === "members" ? (
          membersView
        ) : panel === "invite" ? (
          <>
            <AppText role="body" secondary >
              Share this link so friends join your crew.
            </AppText>
            <AppText role="caption" secondary selectable >
              {inviteLink(crew.invite_code)}
            </AppText>
            <FocusButton
              label="Share invite link"
              onPress={() =>
                void Share.share({
                  message: `Join my crew on overtaek: ${inviteLink(crew.invite_code)}`,
                }).then(result => { if (result.action === Share.sharedAction) setNote("Invite shared."); }).catch(() => setNote("Could not share the invite. Try again."))
              }
            />
            <Text selectable style={f.massive}>
              {crew.invite_code}
            </Text>
            <AppText role="caption" secondary >Or share the code only</AppText>
          </>
        ) : panel === "leave" ? (
          <>
            <AppText role="body" secondary >
              You can rejoin anytime with an invite code.
            </AppText>
            <FocusButton
              label={busy ? "Leaving…" : "Confirm leave crew"}
              disabled={busy}
              onPress={() => void write("/leave", { crewId: crew.id })}
            />
          </>
        ) : (
          <View style={{ gap: 14 }}>
            <TextField
              label="Crew name"
              placeholder="e.g. Dawn Patrol"
              value={editName}
              onChangeText={setEditName}
              maxLength={60}
              autoFocus={false}
              editable={!busy}
            />
            <View style={{ gap: 8 }}>
              <AppText role="label">Crew sport</AppText>
              <ChipRow>
                {CREW_SPORT_OPTIONS.map((sp) => (
                  <Chip
                    key={sp.id}
                    label={sp.name}
                    selected={editSport === sp.id}
                    onPress={() => {
                      setEditSport(sp.id);
                      if ((sp.id === "all" || sp.id === "strength") && editFormat === "cooperative") {
                        setEditFormat("duration");
                        setEditTarget(crew.target_hours ?? 10);
                      }
                    }}
                  />
                ))}
              </ChipRow>
            </View>
            <View style={{ gap: 8 }}>
              <AppText role="label">Default weekly measure</AppText>
              <ChipRow>
                {crewWeeklyMeasureOptions(editSport).map((opt) => (
                  <Chip
                    key={opt.id}
                    label={opt.label}
                    selected={editFormat === opt.id}
                    onPress={() => {
                      setEditFormat(opt.id);
                      setEditTarget(
                        opt.id === "duration"
                          ? (crew.target_hours ?? 10)
                          : opt.id === "personal_target"
                            ? crew.target_sessions
                            : crew.journey_km,
                      );
                    }}
                  />
                ))}
              </ChipRow>
            </View>
            {(() => {
              const { spec, label } = crewSettingsTargetConfig(editSport, editFormat);
              return (
                <View style={{ gap: 8 }}>
                  <AppText role="caption" secondary>{label}</AppText>
                  <NumberStepper
                    label={label}
                    value={editTarget}
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    unit={spec.unit}
                    presets={spec.presets}
                    disabled={busy}
                    onChange={setEditTarget}
                  />
                  <AppText role="caption" secondary>
                    Weekly contracts in Crew Passport can set a custom goal for any individual week.
                  </AppText>
                </View>
              );
            })()}
            <FocusButton
              label={busy ? "Saving…" : "Save settings"}
              disabled={
                busy ||
                !canSaveCrewSettings(crew, {
                  name: editName,
                  sport: editSport,
                  format: editFormat,
                  target: editTarget,
                })
              }
              onPress={() => {
                void write(
                  "",
                  buildCrewSettingsPatch(crew, {
                    name: editName,
                    sport: editSport,
                    format: editFormat,
                    target: editTarget,
                  }),
                  "PATCH",
                );
              }}
            />
            <FocusButton
              label="Leave crew"
              secondary
              disabled={busy}
              onPress={() => open("leave")}
            />
          </View>
        )}
        {note ? (
          <AppText role="body" secondary  accessibilityLiveRegion="polite">
            {note}
          </AppText>
        ) : null}
      </FocusSheet>
      <GuestEntrySheet
        open={guest.open || guestAuthOpen}
        reason={
          inviteCode
            ? `Join this crew with invite code ${inviteCode}.`
            : "Sign in to create or join a private crew."
        }
        nextPath={guestNext}
        onClose={() => {
          guest.dismiss();
          setGuestAuthOpen(false);
        }}
      />
    </>
  );
}

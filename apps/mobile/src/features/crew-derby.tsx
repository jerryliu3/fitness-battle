import { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { crewDerbyOpponent, crewDerbyScore, findCrewRelayEdition, specialEventPhase, specialEventStatusBadge, weeklyCompetitionLastDay, APP_TIMEZONE, type CrewDerby, type SpecialEventEdition, type UnitSystem } from "@fitness-battle/shared";
import { useCachedApi } from "../lib/use-cached-api";
import { useCompeteStore } from "../lib/compete-store";
import { useAppTheme, useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { FocusSheet, FocusButton, useFocusStyles } from "../ui/focus";
import { CoarseCourseCover, RegisteredCoverFooter, StrengthStadiumCover } from "./compete-home-sections";
import { CoursePreview } from "./event-home";
import { SpecialEventFullscreen } from "./special-event-fullscreen";
import { SpecialEventRelayPanel } from "./special-event-relay-panel";

export function CrewDerbyCard({ crewId, sport, units }: { crewId: string; sport?: string; units?: UnitSystem }) {
  const c = useThemeColors(), f = useFocusStyles(), router = useRouter();
  const { mode } = useAppTheme();
  const { width } = useWindowDimensions();
  const { state } = useCompeteStore();
  const api = useCachedApi<{ derby: CrewDerby | null }>(`/api/crews/derby?crewId=${encodeURIComponent(crewId)}`);
  const specialApi = useCachedApi<{ editions: SpecialEventEdition[] }>("/api/special-events");
  const [open, setOpen] = useState(false);
  const [relayOpen, setRelayOpen] = useState(false);
  const [relayFullscreen, setRelayFullscreen] = useState(false);
  const [navigate, setNavigate] = useState(false);
  const derby = api.data?.derby;
  const own = derby?.teams.find(team => team.crew_id === crewId);
  const opponent = derby && crewDerbyOpponent(derby, crewId);
  const now = new Date();
  const relay = findCrewRelayEdition(specialApi.data?.editions ?? [], crewId, sport, now);
  const coverWidth = Math.max(240, width - 40);
  const relayPhase = relay ? specialEventPhase(relay, now) : "registering";
  const relayStatus = relay ? specialEventStatusBadge(relay, now) : "";
  const relayCard = relay ? <>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${relay.title}`}
      onPress={() => setRelayOpen(true)}
      style={({ pressed }) => ({
        borderRadius: 18,
        overflow: "hidden",
        backgroundColor: c.card,
        opacity: pressed ? 0.92 : 1,
      })}
    >
      {state && relay.entry ? (
        <CoursePreview state={state} sport={relay.sport} queued={relayPhase !== "active"} immersiveCover aspectRatio={1.55} />
      ) : relay.sport === "strength" ? (
        <StrengthStadiumCover width={coverWidth} height={180} dark={mode === "dark"} />
      ) : (
        <CoarseCourseCover sport={relay.sport as "running" | "cycling" | "walking"} width={coverWidth} height={180} dark={mode === "dark"} />
      )}
      <RegisteredCoverFooter
        sport={relay.sport}
        title={relay.title}
        live={relayPhase === "active"}
        subtitle={`${relayStatus} · ${relay.subtitle || "Daily crew baton relay"}`}
      />
    </Pressable>
    {relayOpen ? (
      <FocusSheet open title={relay.title} minimal onClose={() => setRelayOpen(false)}>
        <SpecialEventRelayPanel edition={relay} crewId={crewId} units={units ?? "us"} />
        {(specialEventPhase(relay, now) === "active" || relay.finalizedAt) && state ? (
          <FocusButton label={relay.entry ? "Open live heat" : "Watch live heat"} onPress={() => { setRelayOpen(false); setRelayFullscreen(true); }} />
        ) : (
          <FocusButton label="Open on Compete" onPress={() => { setRelayOpen(false); router.navigate("/arena"); }} />
        )}
      </FocusSheet>
    ) : null}
    {relayFullscreen && state ? (
      <SpecialEventFullscreen
        state={state}
        edition={relay}
        busy={false}
        onCancel={() => {}}
        onClose={() => setRelayFullscreen(false)}
      />
    ) : null}
  </> : null;
  if (!derby || !own || !opponent) return relayCard;
  return <>
    {relayCard}
    <Pressable accessibilityRole="button" accessibilityLabel="Open Crew Derby standings" onPress={() => { setOpen(true); void api.reload(); }} style={[f.card, { backgroundColor: c.surfaceInverse, gap: 16 }]}>
      <AppText role="caption" style={{ color: c.textOnInverse }}>Crew Derby</AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 6 }}><AppText role="row" style={{ color: c.textOnInverse }}>{own.name}</AppText><AppText role="value" style={{ color: c.tennis }}>{crewDerbyScore(derby.sport, own.score, units)}</AppText></View>
        <AppText role="caption" style={{ color: c.textOnInverse }}>vs</AppText>
        <View style={{ flex: 1, gap: 6 }}><AppText role="row" style={{ color: c.textOnInverse }}>{opponent.name}</AppText><AppText role="value" style={{ color: c.tennis }}>{crewDerbyScore(derby.sport, opponent.score, units)}</AppText></View>
      </View>
    </Pressable>
    <FocusSheet open={open} title="Crew Derby" minimal onClose={() => setOpen(false)} onClosed={() => { if (navigate) { setNavigate(false); router.navigate({ pathname: "/arena", params: { event: derby.sport } }); } }}>
      <AppText role="caption" secondary>{new Date(derby.wave_start).toLocaleDateString("en-US", { timeZone: APP_TIMEZONE })} – {weeklyCompetitionLastDay(new Date(derby.week_end)).toLocaleDateString("en-US", { timeZone: APP_TIMEZONE })} · {derby.sport}</AppText>
      {derby.teams.map(team => <View key={team.crew_id} style={{ flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 16, borderBottomWidth: 1, borderColor: c.line }}><AppText role="caption" secondary>{team.place}</AppText><AppText role="row" style={{ flex: 1 }}>{team.name}{team.crew_id === crewId ? " · Us" : ""}</AppText><AppText role="value">{crewDerbyScore(derby.sport, team.score, units)}</AppText></View>)}
      <AppText role="caption" secondary>Each crew’s total is the sum of its registered members’ normal event scores.</AppText>
      {api.error ? <AppText role="caption" accessibilityRole="alert">Crew Derby could not refresh.</AppText> : null}
      <FocusButton label="Open sport event" onPress={() => { setNavigate(true); setOpen(false); }} />
    </FocusSheet>
  </>;
}

import {
  athleteCardModelForPeer, countryFlagEmoji, countryName, formatDistanceM, ordinalPlace, RANK_BANDS, sportById,
  type SportId, type UnitSystem,
} from "@fitness-battle/shared";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from "react-native";
import { supabase } from "../lib/supabase";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { ActivityIcon } from "../ui/activity-icon";
import { AthleteCrest } from "./athlete-crest";
import { AppText, TextAction } from "../ui/section";
import { StandingsHistogram } from "../ui/standings-distribution-chart";

export type RankingScope = "global" | "level";
export type RankingWindow = "week" | "month" | "all";
export type RankingMetric = "effort" | "distance";
export type RankingView = "overview" | "crew";
const NEIGHBORS = 2;

type Row = { id: string; name: string; place: number; value: number; country: string | null; delta: number | null };
type Board = {
  level: string | null;
  total: number;
  low: number;
  high: number;
  bins: number[];
  me: { place: number; position: number; value: number; percentile: number; bin: number } | null;
  leaders: Row[];
  nearby: Row[];
  levelRows: Row[];
  crewmates: Row[];
};
type Result = Board | { unavailable: true };
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function formatValue(value: number, metric: RankingMetric, units: UnitSystem) {
  if (metric === "effort") return `${number.format(value)} pts`;
  return `${number.format(Number(formatDistanceM(value, units)))} ${units === "metric" ? "km" : "mi"}`;
}

function FieldDistribution({ board, format }: { board: Board; format: (value: number) => string }) {
  const peak = Math.max(1, ...board.bins);
  const spread = board.high - board.low;
  const bins = (spread > 0 ? board.bins : board.bins.slice(0, 1)).map((count, index) => ({
    bucket: index, count, height: count / peak * 94, containsUser: index === board.me?.bin,
  }));
  const marker = board.me ? (spread > 0 ? (board.me.value - board.low) / spread : 0.5) : null;
  return <StandingsHistogram bins={bins} lowLabel={format(board.low)} highLabel={format(board.high)} curve={{ marker }} />;
}

function LevelRows({ position, rowHeight, children }: {
  position: number | undefined;
  rowHeight: number;
  children: ReactNode;
}) {
  const c = useThemeColors();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const initialized = useRef(false);
  return (
    <ScrollView ref={scroll} accessibilityLabel="Level standings" nestedScrollEnabled
      style={{ maxHeight: rowHeight * (2 * NEIGHBORS + 1), borderColor: c.line, borderTopWidth: 1, borderBottomWidth: 1 }}
      onContentSizeChange={() => {
        const list = scroll.current;
        if (initialized.current || !list) return;
        initialized.current = true;
        list.scrollTo({ y: Math.max(0, (position ?? 1) - NEIGHBORS - 1) * rowHeight, animated: false });
      }}>
      {children}
    </ScrollView>
  );
}

function Field({ board, account, scope, window, metric, units, view, sportName, name, avatarUrl }: {
  board: Board;
  account: string;
  scope: RankingScope;
  window: RankingWindow;
  metric: RankingMetric;
  units: UnitSystem;
  view: RankingView;
  sportName: string;
  name: string;
  avatarUrl?: string | null;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(styles);
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(48, Math.ceil(32 * fontScale + 12));
  const format = (value: number) => formatValue(value, metric, units);
  const level = board.level == null ? null : RANK_BANDS[Number(board.level)];
  const previous = window === "week" ? "the previous week" : "the previous month";
  const ownRow = board.levelRows.find(row => row.id === account);
  const position = board.me?.position;
  // The RPC returns nearby rows after the podium, sorted by their absolute position.
  const firstNearby = Math.max(4, (position ?? 1) - 3);
  const nearby = position == null ? [] : board.nearby.filter((_, index) => Math.abs(firstNearby + index - position) <= NEIGHBORS);

  function labelFor(row: Row) {
    const country = countryName(row.country) ?? row.country;
    const change = row.delta == null ? "" : `, ${row.delta === 0 ? "same rank" : `${row.delta > 0 ? "up" : "down"} ${Math.abs(row.delta)} places`} versus ${previous}`;
    return `Rank ${row.place}, ${row.name}${country ? `, ${country}` : ""}, ${format(row.value)}${change}`;
  }

  function movement(row: Row) {
    if (window === "all") return null;
    const change = row.delta == null ? "" : row.delta === 0 ? "–" : `${row.delta > 0 ? "↑" : "↓"}${Math.abs(row.delta)}`;
    return <AppText role="caption" style={[s.tabular, {
      minWidth: 22, textAlign: "right",
      color: row.delta == null || row.delta === 0 ? c.muted : row.delta > 0 ? c.statusSuccess : c.statusError,
    }]}>{change}</AppText>;
  }

  function renderRow(row: Row) {
    return (
      <View key={row.id} accessible accessibilityLabel={labelFor(row)}
        style={[s.row, { height: rowHeight }, row.id === account && { backgroundColor: c.actionSoft }]}>
        {movement(row)}
        <AppText role="label" style={[s.tabular, { minWidth: 25 }]}>{row.place}</AppText>
        <View style={s.nameGroup}>
          <AppText role="label" numberOfLines={1} style={{ flexShrink: 1 }}>{row.name}</AppText>
          {row.country && <AppText role="caption">{countryFlagEmoji(row.country)}</AppText>}
        </View>
        <AppText role="label" style={s.tabular}>{format(row.value)}</AppText>
      </View>
    );
  }

  return <>
    {level && (
      <View style={s.crest} pointerEvents="none" accessible accessibilityLabel={`${sportName}, ${level.name} level`}>
        <AthleteCrest transparent height={250} model={{
          ...athleteCardModelForPeer({ name: ownRow?.name ?? name, countryCode: ownRow?.country, sport: sportName, avatarUrl }),
          rank: level.name,
          design: level.id,
        }} />
      </View>
    )}
    {board.total === 0 ? <AppText secondary>No ranked athletes in this window.</AppText> : <>
      {board.me ? <View style={s.percentile}>
        <AppText role="hero">{Number.isInteger(board.me.percentile) ? ordinalPlace(board.me.percentile) : number.format(board.me.percentile)}</AppText>
        <AppText secondary>Percentile</AppText>
      </View> : <AppText secondary>You have no ranked result in this window.</AppText>}
      <FieldDistribution board={board} format={format} />
      {view === "crew" ? (
        board.crewmates.length ? <View>{board.crewmates.map(renderRow)}</View> :
          <AppText secondary>No ranked crewmates in this field.</AppText>
      ) : <>
        <View style={{ gap: 8 }}>
          <AppText role="label" accessibilityRole="header">Podium</AppText>
          <View style={s.podium}>
            {[1, 0, 2].map(index => {
              const row = board.leaders[index];
              if (!row) return <View key={index} style={s.podiumColumn} />;
              const color = [c.podiumGold, c.podiumSilver, c.podiumBronze][index];
              return <View key={row.id} accessible accessibilityLabel={labelFor(row)} style={s.podiumColumn}>
                <View style={[s.nameGroup, s.podiumName]}>
                  <AppText role="label" numberOfLines={1} style={{ flexShrink: 1 }}>{row.name}</AppText>
                  {row.country && <AppText role="caption">{countryFlagEmoji(row.country)}</AppText>}
                </View>
                <AppText role="caption" secondary style={s.center}>{format(row.value)}</AppText>
                <View style={[s.podiumStep, { minHeight: [54, 42, 32][index], borderColor: color,
                  backgroundColor: row.id === account ? c.actionSoft : c.soft }]}>
                  {movement(row)}
                  <AppText role="metric">{row.place}</AppText>
                </View>
              </View>;
            })}
          </View>
        </View>
        {scope === "level" ? <View style={{ gap: 6 }}>
          <AppText role="label" accessibilityRole="header">{board.me ? "Your position" : "Level standings"}</AppText>
          <LevelRows position={position} rowHeight={rowHeight}>{board.levelRows.map(renderRow)}</LevelRows>
        </View> : nearby.length > 0 && <View>
          <AppText role="label" accessibilityRole="header">Your position</AppText>
          {nearby.map(renderRow)}
        </View>}
      </>}
    </>}
  </>;
}

export function AthleteStandings({ sport, account, scope, window, metric, units, view, name, avatarUrl }: {
  sport: SportId;
  account: string;
  scope: RankingScope;
  window: RankingWindow;
  metric: RankingMetric;
  units: UnitSystem;
  view: RankingView;
  name: string;
  avatarUrl?: string | null;
}) {
  const s = useThemedStyles(styles);
  const [result, setResult] = useState<Result | null>();
  const [revision, setRevision] = useState(0);
  const sportName = sport === "walking" ? "Walking" : sportById(sport).name;
  const unsupported = sport === "strength" && metric === "distance";
  useEffect(() => {
    if (unsupported) return;
    const controller = new AbortController();
    void supabase.rpc("overtaek_leaderboard", {
      p_sport: sport, p_scope: scope, p_window: window, p_metric: metric,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) setResult(error ? null : data as Result | null);
    }, () => {
      if (!controller.signal.aborted) setResult(null);
    });
    return () => controller.abort();
  }, [sport, scope, window, metric, revision, unsupported]);

  return (
    <View style={s.card}>
      <View style={s.sportHeader}>
        <ActivityIcon activity={sport} size={32} />
        <AppText role="heading" accessibilityRole="header">{sportName}</AppText>
      </View>
      {unsupported ? <AppText secondary>Distance is unavailable for strength.</AppText> :
        result === undefined ? <ActivityIndicator accessibilityLabel="Loading standings" /> :
        result === null ? <View style={{ gap: 6 }}>
          <AppText secondary>Standings couldn’t load.</AppText>
          <TextAction label="Try again" accessibilityLabel={`Retry ${sportById(sport).name.toLowerCase()} standings`} onPress={() => { setResult(undefined); setRevision(value => value + 1); }} />
        </View> :
        "unavailable" in result ? <AppText secondary>Your level standings open once you have an official rank in this sport.</AppText> :
        <Field board={result} {...{ account, scope, window, metric, units, view, sportName, name, avatarUrl }} />}
    </View>
  );
}

const styles = createThemedStyles(c => ({
  card: { gap: 14, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  sportHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  percentile: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  nameGroup: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  crest: { width: 185, maxWidth: "100%", alignSelf: "center" },
  podiumName: { flex: 0, justifyContent: "center" },
  podium: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  podiumColumn: { flex: 1, minWidth: 0, gap: 4 },
  podiumStep: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, borderTopWidth: 3, borderRadius: 8 },
  center: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: c.line },
  tabular: { fontVariant: ["tabular-nums"] },
}));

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

export type RankingScope = "global" | "level" | "crew";
export type RankingWindow = "week" | "month" | "all";
export type RankingMetric = "effort" | "distance";
const NEIGHBORS = 2;

type Row = { id: string; name: string; place: number; value: number; country: string | null; delta: number | null };
type Board = {
  level: string | null;
  total: number;
  low: number | null;
  high: number | null;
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

function FieldDistribution({ board }: { board: Board }) {
  const peak = Math.max(1, ...board.bins);
  const low = board.low ?? 0;
  const spread = (board.high ?? low) - low;
  // A tied field has one occupied band at the midpoint of the display scale.
  const midpoint = Math.floor(board.bins.length / 2);
  const bins = board.bins.map((rawCount, index) => {
    const count = spread > 0 ? rawCount : index === midpoint ? board.total : 0;
    return {
      bucket: index, count, height: count / peak * 94,
      containsUser: board.me != null && index === (spread > 0 ? board.me.bin : midpoint),
    };
  });
  const marker = board.me ? (spread > 0 ? (board.me.value - low) / spread : 0.5) : null;
  return (
    <View style={{ gap: 4 }}>
      <StandingsHistogram bins={bins} lowLabel="0" middleLabel="50" highLabel="100" curve={{ marker }} />
      <AppText role="caption" secondary style={{ textAlign: "center" }}>Relative score</AppText>
    </View>
  );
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
      style={{ maxHeight: rowHeight * (2 * NEIGHBORS + 1) + 2, borderColor: c.line, borderTopWidth: 1, borderBottomWidth: 1 }}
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

function Field({ board, account, scope, window, metric, units }: {
  board: Board;
  account: string;
  scope: RankingScope;
  window: RankingWindow;
  metric: RankingMetric;
  units: UnitSystem;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(styles);
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(48, Math.ceil(32 * fontScale + 12));
  const format = (value: number) => formatValue(value, metric, units);
  const previous = window === "week" ? "the previous week" : "the previous month";
  const position = board.me?.position;
  // The RPC returns nearby rows after the podium, sorted by their absolute position.
  const firstNearby = Math.max(4, (position ?? 1) - 3);
  const nearby = position == null ? [] : board.nearby.filter((_, index) => Math.abs(firstNearby + index - position) <= NEIGHBORS);

  function labelFor(row: Row, includeMovement = true) {
    const country = countryName(row.country) ?? row.country;
    const change = !includeMovement || row.delta == null ? "" : `, ${row.delta === 0 ? "same rank" : `${row.delta > 0 ? "up" : "down"} ${Math.abs(row.delta)} places`} versus ${previous}`;
    return `Rank ${row.place}, ${row.name}${country ? `, ${country}` : ""}, ${format(row.value)}${change}`;
  }

  function movement(row: Row) {
    if (window === "all") return null;
    const change = !row.delta ? "" : `${row.delta > 0 ? "↑" : "↓"}${Math.abs(row.delta)}`;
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

  const standings = scope === "crew" ? board.crewmates : scope === "level" ? board.levelRows : nearby;

  return <>
    <FieldDistribution board={board} />
    {scope !== "crew" && (
      <View style={s.podium}>
        {[1, 0, 2].map(index => {
          const row = board.leaders[index];
          const color = [c.podiumGold, c.podiumSilver, c.podiumBronze][index];
          return <View key={index} accessible
            accessibilityLabel={row ? labelFor(row, false) : `Place ${index + 1}, empty`} style={s.podiumColumn}>
            {row ? <>
              <View style={[s.nameGroup, s.podiumName]}>
                <AppText role="label" numberOfLines={1} style={{ flexShrink: 1 }}>{row.name}</AppText>
                {row.country && <AppText role="caption">{countryFlagEmoji(row.country)}</AppText>}
              </View>
              <AppText role="caption" secondary style={s.center}>{format(row.value)}</AppText>
            </> : null}
            <View style={[s.podiumStep, { minHeight: [54, 42, 32][index], borderColor: row ? color : c.line,
              backgroundColor: row?.id === account ? c.actionSoft : c.soft }]}>
              <AppText role="metric" secondary={!row}>{row?.place ?? index + 1}</AppText>
            </View>
          </View>;
        })}
      </View>
    )}
    {standings.length > 0 ? (
      <View style={{ gap: 6 }}>
        <AppText role="label" accessibilityRole="header">Standings</AppText>
        {scope === "level" ? (
          <LevelRows position={position} rowHeight={rowHeight}>{standings.map(renderRow)}</LevelRows>
        ) : standings.map(renderRow)}
      </View>
    ) : scope === "crew" && <AppText secondary>No ranked crewmates in this field.</AppText>}
  </>;
}

export function AthleteStandings({ sport, account, scope, window, metric, units, name, avatarUrl }: {
  sport: SportId;
  account: string;
  scope: RankingScope;
  window: RankingWindow;
  metric: RankingMetric;
  units: UnitSystem;
  name: string;
  avatarUrl?: string | null;
}) {
  const s = useThemedStyles(styles);
  const [result, setResult] = useState<Result | null>();
  const [revision, setRevision] = useState(0);
  const sportName = sport === "walking" ? "Walking" : sportById(sport).name;
  const board = result && !("unavailable" in result) ? result : null;
  const level = board?.level == null ? null : RANK_BANDS[Number(board.level)];
  const ownRow = level ? board?.levelRows.find(row => row.id === account) : undefined;
  const dataScope = scope === "crew" ? "global" : scope;
  const unsupported = sport === "strength" && metric === "distance";
  useEffect(() => {
    if (unsupported) return;
    const controller = new AbortController();
    void supabase.rpc("overtaek_leaderboard", {
      p_sport: sport, p_scope: dataScope, p_window: window, p_metric: metric,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) setResult(error ? null : data as Result | null);
    }, () => {
      if (!controller.signal.aborted) setResult(null);
    });
    return () => controller.abort();
  }, [sport, dataScope, window, metric, revision, unsupported]);

  return (
    <View style={s.card}>
      <View style={s.header}>
        <View style={s.headerText}>
          <View style={s.sportHeader}>
            <ActivityIcon activity={sport} size={32} />
            <AppText role="heading" accessibilityRole="header">{sportName}</AppText>
          </View>
          {board?.me ? <View style={s.percentile}>
            <AppText role="hero">{Number.isInteger(board.me.percentile) ? ordinalPlace(board.me.percentile) : number.format(board.me.percentile)}</AppText>
            <AppText secondary>{scope === "crew" ? "Global percentile" : "Percentile"}</AppText>
          </View> : board && <AppText secondary>{board.total ? "You have no ranked result in this window." : "No ranked athletes in this window."}</AppText>}
        </View>
        {level && (
          <View style={s.crest} pointerEvents="none" accessible accessibilityLabel={`${sportName}, ${level.name} level`}>
            <AthleteCrest transparent height={127} model={{
              ...athleteCardModelForPeer({ name: ownRow?.name ?? name, countryCode: ownRow?.country, sport: sportName, avatarUrl }),
              rank: level.name,
              design: level.id,
            }} />
          </View>
        )}
      </View>
      {unsupported ? <AppText secondary>Distance is unavailable for strength.</AppText> :
        result === undefined ? <ActivityIndicator accessibilityLabel="Loading standings" /> :
        result === null ? <View style={{ gap: 6 }}>
          <AppText secondary>Standings couldn’t load.</AppText>
          <TextAction label="Try again" accessibilityLabel={`Retry ${sportById(sport).name.toLowerCase()} standings`} onPress={() => { setResult(undefined); setRevision(value => value + 1); }} />
        </View> :
        "unavailable" in result ? <AppText secondary>Your level standings open once you have an official rank in this sport.</AppText> :
        <Field board={result} {...{ account, scope, window, metric, units }} />}
    </View>
  );
}

const styles = createThemedStyles(c => ({
  card: { gap: 14, padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerText: { flex: 1, minWidth: 0, gap: 5 },
  sportHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  percentile: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 },
  nameGroup: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  crest: { width: 94, flexShrink: 0 },
  podiumName: { flex: 0, justifyContent: "center" },
  podium: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  podiumColumn: { flex: 1, minWidth: 0, gap: 4 },
  podiumStep: { alignItems: "center", justifyContent: "center", borderTopWidth: 3, borderRadius: 8 },
  center: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: c.line },
  tabular: { fontVariant: ["tabular-nums"] },
}));

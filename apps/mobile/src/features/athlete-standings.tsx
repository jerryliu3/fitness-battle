import {
  countryFlagEmoji, countryName, formatDistanceM, ordinalPlace, RANK_BANDS, RANK_MATERIALS, sportById,
  type SportId, type UnitSystem,
} from "@fitness-battle/shared";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { supabase } from "../lib/supabase";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { useAppTheme } from "../appearance";
import { FocusSegments } from "../ui/focus";
import { RankSymbol } from "../ui/rank-symbol";
import { AppText, TextAction } from "../ui/section";
import { StandingsHistogram } from "../ui/standings-distribution-chart";

export type RankingScope = "global" | "level";
export type RankingWindow = "week" | "month" | "all";
export type RankingMetric = "effort" | "distance";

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
const views = [{ value: "overview", label: "Overview" }, { value: "crew", label: "Crewmates" }] as const;
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function formatValue(value: number, metric: RankingMetric, units: UnitSystem) {
  if (metric === "effort") return `${number.format(value)} pts`;
  return `${number.format(Number(formatDistanceM(value, units)))} ${units === "metric" ? "km" : "mi"}`;
}

function FieldDistribution({ board, format }: { board: Board; format: (value: number) => string }) {
  const [selected, setSelected] = useState<number | null>(null);
  const inspect = selected ?? board.me?.bin ?? null;
  const peak = Math.max(1, ...board.bins);
  const spread = board.high - board.low;
  const step = spread / board.bins.length;
  const bins = board.bins.map((count, index) => {
    const low = format(board.low + index * step);
    const high = format(board.low + (index + 1) * step);
    return { bucket: index, label: low === high ? low : `${low} – ${high}`, count, height: count / peak * 94, containsUser: index === board.me?.bin };
  });
  const hasSpread = spread > 0;
  const visibleBins = hasSpread ? bins : bins.slice(0, 1);
  const marker = board.me ? (hasSpread ? (board.me.value - board.low) / spread : 0.5) : null;
  const band = inspect == null ? null : bins[inspect];
  return (
    <View style={{ gap: 8 }}>
      <StandingsHistogram bins={visibleBins} selected={inspect} onSelect={setSelected}
        lowLabel={format(board.low)} highLabel={format(board.high)}
        userLabel={board.me ? `Your score is ${format(board.me.value)}` : "Your score"}
        curve={{ marker }} />
      <AppText role="caption" secondary accessibilityLiveRegion="polite">
        {band ? `${band.label} · ${band.count.toLocaleString()} ${band.count === 1 ? "athlete" : "athletes"}` : "Tap a bar to inspect its score range."}
      </AppText>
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
      style={{ maxHeight: rowHeight * 7, borderColor: c.line, borderTopWidth: 1, borderBottomWidth: 1 }}
      onContentSizeChange={() => {
        const list = scroll.current;
        if (initialized.current || !list) return;
        initialized.current = true;
        list.scrollTo({ y: Math.max(0, (position ?? 1) - 4) * rowHeight, animated: false });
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
  const { mode } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(48, Math.ceil(32 * fontScale + 12));
  const [view, setView] = useState<typeof views[number]["value"]>("overview");
  const [selected, setSelected] = useState<Row | null>(null);
  const format = (value: number) => formatValue(value, metric, units);
  const level = board.level == null ? null : RANK_BANDS[Number(board.level)];
  const rankPalette = level && RANK_MATERIALS[level.id];
  const previous = window === "week" ? "the previous week" : "the previous month";

  function renderRow(row: Row) {
    const me = row.id === account;
    const name = me ? "You" : row.name;
    const country = countryName(row.country) ?? row.country;
    const change = row.delta == null ? "" : row.delta === 0 ? "–" : `${row.delta > 0 ? "↑" : "↓"}${Math.abs(row.delta)}`;
    const changeLabel = row.delta == null ? "" : `, ${row.delta === 0 ? "same rank" : `${row.delta > 0 ? "up" : "down"} ${Math.abs(row.delta)} places`} versus ${previous}`;
    return (
      <Pressable key={row.id} accessibilityRole="button" accessibilityState={{ selected: selected?.id === row.id }}
        accessibilityLabel={`Rank ${row.place}, ${name}${country ? `, ${country}` : ""}, ${format(row.value)}${changeLabel}`}
        onPress={() => setSelected(row)}
        style={[s.row, { height: rowHeight }, (me || selected?.id === row.id) && { backgroundColor: me ? c.actionSoft : c.soft }]}>
        {window !== "all" && <AppText role="caption" style={[s.tabular, {
          minWidth: 22, textAlign: "right",
          color: row.delta == null || row.delta === 0 ? c.muted : row.delta > 0 ? c.statusSuccess : c.statusError,
        }]}>{change}</AppText>}
        <AppText role="label" style={[s.tabular, { minWidth: 25 }]}>{row.place}</AppText>
        <AppText role="label" numberOfLines={1} style={{ flex: 1 }}>{name}</AppText>
        {row.country && <AppText role="caption" secondary>{countryFlagEmoji(row.country)} {row.country}</AppText>}
        <AppText role="label" style={s.tabular}>{format(row.value)}</AppText>
      </Pressable>
    );
  }

  const gap = selected && board.me ? selected.value - board.me.value : null;
  return <>
    {level && rankPalette && (
      <View style={[s.levelCard, { borderColor: mode === "dark" ? c.line : rankPalette.rowBorder,
        backgroundColor: mode === "dark" ? c.soft : rankPalette.rowTint }]}>
        <RankSymbol rank={level.id} size={48} decorative />
        <View style={{ flex: 1 }}>
          <AppText role="row">{level.name}</AppText>
          <AppText role="caption" secondary>{board.total.toLocaleString()} ranked athletes</AppText>
        </View>
      </View>
    )}
    {board.total === 0 ? <AppText secondary>No ranked athletes in this window.</AppText> : <>
      {board.me ? <View>
        <AppText role="hero">{Number.isInteger(board.me.percentile) ? ordinalPlace(board.me.percentile) : number.format(board.me.percentile)}</AppText>
        <AppText secondary>Percentile · {format(board.me.value)}</AppText>
        <AppText role="row">#{board.me.place.toLocaleString()} of {board.total.toLocaleString()}</AppText>
      </View> : <AppText secondary>You have no ranked result in this window.</AppText>}
      <FieldDistribution board={board} format={format} />
      <FocusSegments label="Standings view" options={views} value={view} compact onChange={value => {
        setView(value);
        setSelected(null);
      }} />
      {view === "crew" ? (
        board.crewmates.length ? <View>{board.crewmates.map(renderRow)}</View> :
          <AppText secondary>No ranked crewmates in this field.</AppText>
      ) : <>
        <View>
          <AppText role="label" secondary>Top 3</AppText>
          {board.leaders.map(renderRow)}
        </View>
        {scope === "level" ? <View style={{ gap: 6 }}>
          <AppText role="label" secondary>{board.me ? "Near you" : "Level standings"}</AppText>
          <LevelRows position={board.me?.position} rowHeight={rowHeight}>{board.levelRows.map(renderRow)}</LevelRows>
        </View> : board.nearby.length > 0 && <View>
          <AppText role="label" secondary>Near you</AppText>
          {board.nearby.map(renderRow)}
        </View>}
      </>}
      {selected && <AppText role="caption" secondary accessibilityLiveRegion="polite">
        {selected.id === account ? `Your result · ${format(selected.value)}` :
          gap == null ? `${selected.name} · ${format(selected.value)}` :
          `${selected.name} · ${gap === 0 ? "Tied with you" : `${format(Math.abs(gap))} ${gap > 0 ? "ahead" : "behind"}`}`}
      </AppText>}
    </>}
  </>;
}

export function AthleteStandings({ sport, account, scope, window, metric, units }: {
  sport: SportId;
  account: string;
  scope: RankingScope;
  window: RankingWindow;
  metric: RankingMetric;
  units: UnitSystem;
}) {
  const s = useThemedStyles(styles);
  const [result, setResult] = useState<Result | null>();
  const [revision, setRevision] = useState(0);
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
      <AppText role="heading" accessibilityRole="header">{sport === "walking" ? "Walking" : sportById(sport).name}</AppText>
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
  levelCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8, borderRadius: 14, borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: c.line },
  tabular: { fontVariant: ["tabular-nums"] },
}));

import { createThemedStyles, useThemedStyles } from "../theme";
import { AppText } from "../ui/section";
import { View } from "react-native";
import {
  formatAccountPeriodDateRange,
  weekRecapMetrics,
  type AppColors,
  type PeriodResult,
  type UnitSystem,
} from "@fitness-battle/shared";

export function podiumMedalColor(c: AppColors, place: number): string | null {
  return place === 1 ? c.podiumGold : place === 2 ? c.podiumSilver : place === 3 ? c.podiumBronze : null;
}

export function eloDeltaPalette(c: AppColors, frozen: boolean, delta: number) {
  return {
    bg: frozen ? c.soft : delta > 0 ? c.greenSoft : delta < 0 ? c.statusErrorSoft : c.soft,
    text: frozen ? c.muted : delta > 0 ? c.green : delta < 0 ? c.statusError : c.ink,
  };
}

export function ResultReceipt({
  result,
  units,
  deltaText,
  account,
}: {
  result: PeriodResult;
  units: UnitSystem;
  deltaText: string;
  account: { timezone?: string | null };
}) {
  const s = useThemedStyles(sThemes);
  const metrics = weekRecapMetrics(result, units).filter(metric => metric.key !== "Overtakes");
  return (
    <>
      <View style={s.metricsRow}>
        {metrics.map((metric, idx) => (
          <View key={metric.key} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
            {idx > 0 && <View style={s.metricDivider} />}
            <View style={s.metricCell}>
              <AppText role="caption" secondary>
                {metric.key}
              </AppText>
              <AppText role="label" style={s.tabular} numberOfLines={1}>
                {metric.value}
              </AppText>
            </View>
          </View>
        ))}
      </View>

      <View style={s.receiptBox}>
        {[
          ["Starting score", `${result.eloBefore}`],
          ["Round adjustment", `${deltaText}${result.frozen ? " (frozen)" : ""}`],
          ["Final rating", `${result.eloAfter}`],
          ["Week", formatAccountPeriodDateRange(account, result.periodStart, result.periodEnd)],
        ].map(([label, value]) => (
          <View key={label} style={s.receiptLine}>
            <AppText role="caption" secondary>{label}</AppText>
            <AppText role="caption" style={s.tabular}>{value}</AppText>
          </View>
        ))}
      </View>
    </>
  );
}

const sThemes = createThemedStyles((c) => ({
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  metricCell: {
    flex: 1,
    gap: 2,
    alignItems: "center",
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: c.line,
  },
  receiptBox: {
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 12,
    gap: 8,
  },
  receiptLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  footerToggle: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 10,
  },
  tabular: {
    fontVariant: ["tabular-nums"],
  },
}));

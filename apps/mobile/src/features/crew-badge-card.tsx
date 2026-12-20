import { useId, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { APP_TIMEZONE, crewBadgeCollection, type CrewBadgeReceipt, type UnitSystem } from "@fitness-battle/shared";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { FocusSheet } from "../ui/focus";
import { AppText } from "../ui/section";

type Badge = ReturnType<typeof crewBadgeCollection>[number];

function Seal({ badge, muted, surface, border = muted }: { badge: Badge; muted: string; surface?: string; border?: string }) {
  const earned = Boolean(badge.receipt);
  const { fill, edge, ink, radius } = badge.seal;
  return <View style={[styles.seal, {
    borderRadius: radius, borderStyle: earned ? "solid" : "dashed",
    borderColor: earned ? edge : border, backgroundColor: earned ? fill : surface,
  }]}>
    <AppIcon name={badge.icon} size={21} color={earned ? ink : muted} />
  </View>;
}

const earnedDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: APP_TIMEZONE,
});

function CollectibleSeal({ badge }: { badge: Badge }) {
  const c = useThemeColors();
  const gradient = useId().replace(/[^a-z0-9]/gi, "");
  const earned = Boolean(badge.receipt);
  const { fill, edge, ink, radius } = badge.seal;
  const corner = radius * 1.55;
  return <View style={styles.collectibleSeal} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={76} height={76} viewBox="0 0 76 76" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={gradient} x1="10%" y1="0%" x2="90%" y2="100%">
          <Stop offset="0%" stopColor="#fff9ee" />
          <Stop offset="27%" stopColor={fill} />
          <Stop offset="100%" stopColor={edge} />
        </LinearGradient>
      </Defs>
      <Rect x={5} y={7} width={66} height={66} rx={corner} fill={earned ? ink : c.line} />
      <Rect x={5} y={3} width={66} height={66} rx={corner}
        fill={earned ? `url(#${gradient})` : c.soft}
        stroke={earned ? ink : c.line} strokeWidth={1.5} />
      <Rect x={10} y={8} width={56} height={56} rx={corner - 4} fill="none"
        stroke={earned ? ink : c.muted} strokeOpacity={0.43} strokeWidth={1}
        strokeDasharray={earned ? undefined : "3 3"} />
      {earned && <Rect x={13} y={11} width={50} height={50} rx={corner - 6} fill="none" stroke="#fffaf0" strokeOpacity={0.67} />}
      {!earned && <Path d="M31 34v-4a7 7 0 0 1 14 0v4m-17 0h20v14H28z" fill="none"
        stroke={c.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
    {earned && <View style={styles.sealIcon}><AppIcon name={badge.icon} size={29} color={ink} /></View>}
  </View>;
}

export function CrewBadgeCard({ crewName, badges, units }: {
  crewName: string;
  badges?: CrewBadgeReceipt[];
  units?: UnitSystem;
}) {
  const c = useThemeColors();
  const coverGradient = useId().replace(/[^a-z0-9]/gi, "");
  const [open, setOpen] = useState(false);
  const [coverSize, setCoverSize] = useState({ width: 0, height: 0 });
  const onCoverLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== coverSize.width || height !== coverSize.height) setCoverSize({ width, height });
  };
  if (!badges) return null;
  const collection = crewBadgeCollection(badges, units);
  const count = collection.filter(badge => badge.receipt).length;

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`Crew Passport, ${count} of ${collection.length} badges earned`}
      onPress={() => setOpen(true)} onLayout={onCoverLayout}
      style={({ pressed }) => [styles.cover, { opacity: pressed ? 0.85 : 1 }]}>
      {coverSize.width > 0 && coverSize.height > 0 ? (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={coverSize.width} height={coverSize.height}>
          <Defs>
            <RadialGradient
              id={coverGradient}
              gradientUnits="userSpaceOnUse"
              cx={coverSize.width}
              cy={0}
              rx={coverSize.width * 0.88}
              ry={coverSize.height * 0.92}
            >
              <Stop offset="0" stopColor="#315767" />
              <Stop offset="0.72" stopColor="#315767" stopOpacity={0} />
              <Stop offset="1" stopColor="#315767" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={coverSize.width} height={coverSize.height} fill="#173340" />
          <Rect x="0" y="0" width={coverSize.width} height={coverSize.height} fill={`url(#${coverGradient})`} />
        </Svg>
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#173340" }]} />
      )}
      <View style={styles.coverEdge} pointerEvents="none" />
      <AppText role="display" style={{ color: "#faf5df" }}>Crew Passport</AppText>
      <View style={styles.slots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {collection.map(badge => <Seal key={badge.code} badge={badge} muted="#b5c9d0" />)}
      </View>
      <View style={styles.coverFooter}>
        <AppText role="caption" style={{ color: "#faf5df" }}>{count} of {collection.length} earned</AppText>
        <AppText role="label" style={{ color: "#f7c948" }}>View badges →</AppText>
      </View>
    </Pressable>
    <FocusSheet open={open} onClose={() => setOpen(false)} title={crewName} fullScreen>
      <View style={styles.collectionHeader}>
        <View style={[styles.collectionCount, { backgroundColor: c.soft, borderColor: c.line }]}>
          <AppIcon name="trophy" size={15} color={c.muted} />
          <AppText role="label">{count} of {collection.length} earned</AppText>
        </View>
      </View>
      <View style={styles.catalog}>
        {collection.map(badge => <View key={badge.code} style={[styles.badge, { borderColor: c.line, backgroundColor: c.card }]}>
          <CollectibleSeal badge={badge} />
          <AppText role="label" style={styles.centered}>{badge.name}</AppText>
          <AppText role="caption" secondary style={styles.centered}>
            {badge.receipt ? earnedDate.format(new Date(badge.receipt.earned_at)) : "Locked"}
          </AppText>
          <View style={[styles.badgeRule, { borderTopColor: c.line }]}>
            <AppText role="caption" secondary style={styles.centered}>{badge.result ?? badge.requirement}</AppText>
          </View>
        </View>)}
      </View>
    </FocusSheet>
  </>;
}

const styles = StyleSheet.create({
  cover: { position: "relative", alignSelf: "stretch", width: "100%", overflow: "hidden", borderWidth: 1, borderColor: "#527988", borderRadius: 22, padding: 18, gap: 12, backgroundColor: "#173340" },
  coverEdge: { position: "absolute", top: 5, bottom: 5, left: 5, right: 5, borderWidth: 1, borderColor: "#ead89145", borderRadius: 17 },
  slots: { flexDirection: "row", justifyContent: "space-around", gap: 6 },
  seal: { width: 46, height: 46, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  coverFooter: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6, borderTopWidth: 1, borderTopColor: "#ead89145", paddingTop: 10 },
  collectionHeader: { alignItems: "center", gap: 12, paddingTop: 12, paddingBottom: 8 },
  collectionCount: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 12, gap: 7 },
  catalog: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  collectibleSeal: { width: 76, height: 76, alignItems: "center", justifyContent: "center", paddingBottom: 4 },
  sealIcon: { zIndex: 1 },
  centered: { textAlign: "center" },
  badge: { flexBasis: "47%", flexGrow: 1, minWidth: 126, borderWidth: 1, borderRadius: 18, alignItems: "center", paddingHorizontal: 10, paddingVertical: 14, gap: 5 },
  badgeRule: { alignSelf: "stretch", borderTopWidth: StyleSheet.hairlineWidth, marginTop: 5, paddingTop: 8 },
});

import { createThemedStyles, useThemedStyles, useThemeColors, cardElevationStyle } from "../theme";
import { playCue } from "../lib/haptics";
import { Children, Fragment, useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View, type TextProps, type TextStyle, type ViewProps, useWindowDimensions } from "react-native";
import { SHELL_RADIUS, SHELL_SECTION as geometry, SHELL_SPACING, SHELL_TYPOGRAPHY, type TypographyRole } from "@fitness-battle/shared";

const families = { 500: "Urbanist_500Medium", 600: "Urbanist_600SemiBold", 700: "Urbanist_700Bold", 800: "Urbanist_800ExtraBold" } as const;
function buildTextStyle(role: TypographyRole): TextStyle {
  const token = SHELL_TYPOGRAPHY[role];
  return { fontFamily: families[token.weight], fontSize: token.size, lineHeight: token.lineHeight, letterSpacing: token.tracking * token.size, textTransform: "none", fontStyle: "normal" };
}
const TEXT_STYLES = Object.fromEntries(
  (Object.keys(SHELL_TYPOGRAPHY) as TypographyRole[]).map((role) => [role, buildTextStyle(role)]),
) as Record<TypographyRole, TextStyle>;
export function textStyle(role: TypographyRole): TextStyle {
  return TEXT_STYLES[role];
}
export function chartTextProps(role: TypographyRole = "caption") {
  const token = SHELL_TYPOGRAPHY[role];
  return { fontFamily: families[token.weight], fontSize: token.size, fontWeight: `${token.weight}` as "400" | "500" | "600" | "700" | "800" };
}
export function AppText({ role = "body", secondary = false, style, ...props }: Omit<TextProps, "role"> & { role?: TypographyRole; secondary?: boolean }) {
const c=useThemeColors();

  return <Text {...props} style={[{ color: secondary ? c.muted : c.ink }, style, textStyle(role)]} />;
}
export function TextAction({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel: string; onPress: () => void }) {
const styles=useThemedStyles(stylesThemes);

  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={() => { void playCue("selection"); onPress(); }} style={styles.action}><AppText role="label">{label}</AppText></Pressable>;
}
export function SectionHeader({ title, titleRole = "heading", subtitle, action }: { title: ReactNode; titleRole?: "display" | "heading"; subtitle?: string; action?: ReactNode }) {
const styles=useThemedStyles(stylesThemes);

  const { fontScale, width } = useWindowDimensions();
  const [wrapped, setWrapped] = useState(false);
  useEffect(() => setWrapped(false), [typeof title === "string" ? title : null, width, fontScale]);
  return <View style={styles.header}>
    <View style={[styles.heading, { flexBasis: wrapped ? "100%" : 200 * fontScale, flexGrow: 1, flexShrink: 1 }]}>
      {typeof title === "string" ? (
        <AppText role={titleRole} accessibilityRole="header" onTextLayout={event => { if (event.nativeEvent.lines.length > 1) setWrapped(true); }}>{title}</AppText>
      ) : (
        title
      )}
      {subtitle && <AppText secondary>{subtitle}</AppText>}
    </View>
    {action}
  </View>;
}
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
const styles=useThemedStyles(stylesThemes);

  return <View style={styles.heading}><AppText role="display" accessibilityRole="header">{title}</AppText>{subtitle && <AppText secondary>{subtitle}</AppText>}</View>;
}
export function Section({ title, titleRole, subtitle, action, children }: { title: ReactNode; titleRole?: "display" | "heading"; subtitle?: string; action?: ReactNode; children: ReactNode }) {
const styles=useThemedStyles(stylesThemes);

  return <View style={styles.section}><SectionHeader title={title} titleRole={titleRole} subtitle={subtitle} action={action}/><View style={styles.content}>{children}</View></View>;
}
export function SectionStack({ children, divided = true }: { children: ReactNode; divided?: boolean }) {
const styles=useThemedStyles(stylesThemes);

  if (!divided) return <View style={{ gap: SHELL_SPACING.section }}>{children}</View>;
  const sections = Children.toArray(children);
  return <View>{sections.map((child, index) => <Fragment key={(child as { key?: string }).key ?? index}>{index > 0 && (divided ? <View style={styles.boundary}><View style={styles.divider}/></View> : <View style={{ height: SHELL_SPACING.section }}/>)}{child}</Fragment>)}</View>;
}
export function StatusBadge({ children, tone = "neutral", icon }: { children: ReactNode; tone?: "neutral" | "success"; icon?: ReactNode }) {
const c=useThemeColors();
const styles=useThemedStyles(stylesThemes);

  const success = tone === "success";
  return <View style={[styles.badge, { backgroundColor: success ? c.statusSuccessSoft : c.soft, borderColor: success ? c.statusSuccess : c.line }]}>{icon}<AppText role="label" style={{ color: success ? c.green : c.ink, flexShrink: 1 }}>{children}</AppText></View>;
}
export function Surface({ style, ...props }: ViewProps) {
const styles=useThemedStyles(stylesThemes);
 return <View {...props} style={[styles.surface, style]}/>; }
export function ListRow({ title, subtitle, leading, trailing }: { title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode }) {
const styles=useThemedStyles(stylesThemes);

  return <View style={styles.listRow}>{leading}<View style={{ flex: 1, minWidth: 0 }}><AppText role="row">{title}</AppText>{subtitle && <AppText role="support" secondary>{subtitle}</AppText>}</View>{trailing}</View>;
}
const stylesThemes = createThemedStyles(themeColors=>{const c=themeColors;return {
  navigationAction: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, rowGap: 4 },
  heading: { gap: geometry.subtitleGap },
  action: { minHeight: 44, minWidth: 44, maxWidth: "100%", justifyContent: "center", paddingVertical: 12 },
  section: { gap: geometry.contentGap }, content: { gap: geometry.contentGap },
  boundary: { paddingTop: geometry.beforeDivider, paddingBottom: geometry.afterDivider },
  divider: { height: geometry.dividerWidth, backgroundColor: c.divider },
  badge: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, maxWidth: "100%", paddingHorizontal: 9, paddingVertical: 4, borderRadius: SHELL_RADIUS.pill, borderWidth: 1 },
  surface: { backgroundColor: c.card, borderRadius: SHELL_RADIUS.card, borderWidth: 1, borderColor: c.line, padding: 20, ...cardElevationStyle(c) },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
};});


export function FeatureCard({ title, description, badge, onPress }: { title: string; description: string; badge?: string; onPress?: () => void }) {
const styles=useThemedStyles(stylesThemes);

  const content = <>{badge && <StatusBadge>{badge}</StatusBadge>}<AppText role="heading" accessibilityRole="header">{title}</AppText><AppText role="body" secondary>{description}</AppText></>;
  const style = [styles.surface, { gap: 12, flexGrow: 1, flexBasis: 240, minWidth: 0 }];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${description}`} onPress={onPress} style={style}>{content}</Pressable> : <View style={style}>{content}</View>;
}

/** Quiet destination row with the same generous target as other navigation. */
export function NavigationAction({ label, onPress }: { label: string; onPress: () => void }) {
const styles=useThemedStyles(stylesThemes);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => { void playCue("light"); onPress(); }}
      style={({ pressed }) => [styles.navigationAction, pressed && { opacity: 0.65 }]}
    >
      <AppText role="label" style={{ flex: 1 }}>{label}</AppText>
      <AppText role="label" accessible={false} importantForAccessibility="no">›</AppText>
    </Pressable>
  );
}

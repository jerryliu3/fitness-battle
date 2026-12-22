import { createContext, useContext, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type TextProps, type TextStyle } from "react-native";

import { SHELL_RADIUS, POST_SANS, POST_SERIF, POST_TYPOGRAPHY, postMastheadSizing, postReadoutSizing } from "@fitness-battle/shared";

export function postPalette(dark: boolean) {
  return {
    dark,
    paper: dark ? "#12342b" : "#faf5e6",
    ink: dark ? "#fff4dd" : "#18382f",
    accent: dark ? "#ffd176" : "#924622",
    muted: dark ? "#bccdc1" : "#52665a",
    rule: dark ? "#718e7e" : "#88988a",
    wash: dark ? "#254539" : "#ede8d9",
    gold: dark ? "#ffcc55" : "#a96809",
    foil: dark ? ["#f8c15a", "#9ad8d0", "#e9a284", "#a5bafa", "#dcb4df", "#a4c4a7"]
      : ["#ab6818", "#296c65", "#af553a", "#45649b", "#9160a4", "#698879"],
  };
}

export const PostPalette = createContext(postPalette(false));
export const usePostPalette = () => useContext(PostPalette);

export function PostText({ style, kind = "body", measure, ...props }: TextProps & {
  kind?: keyof typeof POST_TYPOGRAPHY;
  measure?: number;
}) {
  const c = usePostPalette();
  const family = Platform.select(kind === "tag" ? POST_SANS : POST_SERIF);
  const size = measure === undefined ? undefined : kind === "masthead" ? postMastheadSizing(measure) : postReadoutSizing(measure);
  return <Text {...props} style={[{ color: kind === "tag" ? c.accent : c.ink },
    family, POST_TYPOGRAPHY[kind] as TextStyle, size, style]} />;
}

export function PostRule({ double = false }: { double?: boolean }) {
  const { rule } = usePostPalette();
  return <View style={{ borderTopWidth: 1, borderBottomWidth: double ? StyleSheet.hairlineWidth : 0, borderColor: rule, height: double ? 4 : 1 }} />;
}

export function PostButton({ label, onPress, children, primary = false, selected }: {
  label: string; onPress(): void; children?: ReactNode; primary?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, pressed && { opacity: 0.68 }]}>
    {children ?? <PostText kind={primary ? "strong" : "tag"} style={primary ? styles.cta : undefined}>{label}</PostText>}
  </Pressable>;
}

export const postStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  center: { textAlign: "center" },
  touch: { minWidth: 48, minHeight: 48, justifyContent: "center", alignItems: "center" },
});

const styles = StyleSheet.create({
  button: { ...postStyles.touch },
  primary: { borderRadius: SHELL_RADIUS.pill, backgroundColor: "#ffc74c", paddingHorizontal: 12, paddingVertical: 9 },
  cta: { color: "#132b2a", textAlign: "center" },
});

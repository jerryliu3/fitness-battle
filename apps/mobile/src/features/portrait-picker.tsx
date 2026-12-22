import { useCallback, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import Svg, { Defs, LinearGradient, Stop, Circle, SvgXml } from "react-native-svg";
import {
  initialPortrait, isGuestPhoto, portraitGroups, portraitSvg,
  portraitSwatch, type Portrait, type SportId,
} from "@fitness-battle/shared";
import { useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { FocusButton, FocusSheet } from "../ui/focus";
import { PortraitExport } from "./portrait-export";

/** Same SVG document as export/web so toggling options matches the saved avatar. */
function Preview({ portrait, size }: { portrait: Portrait; size: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden" }}>
    <SvgXml xml={portraitSvg(portrait)} width={size} height={size} />
  </View>;
}

export function PortraitPicker({ sport, value, onClose, onChoose }: {
  sport?: SportId | null;
  value?: Portrait;
  onClose: () => void;
  onChoose: (base64: string, portrait: Portrait) => void;
}) {
  const c = useThemeColors();
  const { height, width } = useWindowDimensions();
  const swatchSize = Math.min(32, Math.floor((width - 48) / 8) - 8);
  const [portrait, setPortrait] = useState(() => value ?? initialPortrait(sport));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const finish = useCallback((url: string) => {
    if (!isGuestPhoto(url)) {
      setBusy(false);
      setError(true);
      return;
    }
    onChoose(url.split(",")[1]!, portrait);
    onClose();
  }, [onChoose, onClose, portrait]);
  const ring = (selected: boolean) => ({
    borderWidth: 2, borderRadius: 100, padding: 2, borderColor: selected ? c.ink : "transparent",
  });
  return <FocusSheet open title="Choose avatar" onClose={() => { if (!busy) onClose(); }}>
    <View style={{ alignItems: "center" }}>
      <Preview portrait={portrait} size={height < 760 ? 108 : 148} />
    </View>
    {portraitGroups.map(({ field, label, options }) => (
      <View key={field} style={{ gap: 6 }}>
        <AppText role="label">{label}</AppText>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {options.map((name, i) => {
            const colors = portraitSwatch(field, i);
            const selected = portrait[field] === i;
            if (field === "activity") return <Pressable key={name} accessibilityRole="button"
              accessibilityLabel={name} accessibilityState={{ selected }} disabled={busy}
              onPress={() => setPortrait({ ...portrait, activity: i })}
              style={{ flex: 1, alignItems: "center", gap: 3 }}>
              <View style={ring(selected)}>
                <Preview portrait={{ ...portrait, activity: i }} size={Math.min(46, (width - 64) / 5 - 8)} />
              </View>
            </Pressable>;
            return <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
              accessibilityState={{ selected }} disabled={busy} onPress={() => setPortrait({ ...portrait, [field]: i })}
              style={colors ? { width: swatchSize + 4, height: 44, alignItems: "center", justifyContent: "center" } : {
                flex: 1, alignItems: "center", minHeight: 44, justifyContent: "center", borderRadius: 24,
                backgroundColor: selected ? c.ink : "transparent", borderColor: selected ? c.ink : c.line, borderWidth: 1,
              }}>
              {colors ? <View style={ring(selected)}>
                <Svg width={swatchSize} height={swatchSize} viewBox="0 0 32 32">
                  <Defs><LinearGradient id={name} x1="75%" y1="0%" x2="22%" y2="100%">
                    <Stop offset="0" stopColor={colors[0]} /><Stop offset="1" stopColor={colors[1] ?? colors[0]} />
                  </LinearGradient></Defs>
                  <Circle cx={16} cy={16} r={16} fill={`url(#${name})`} />
                </Svg>
              </View> : <AppText style={{ color: selected ? c.paper : c.ink }}>{i === 0 ? "♂" : "♀"} {name}</AppText>}
            </Pressable>;
          })}
        </View>
      </View>
    ))}
    {error && <AppText accessibilityRole="alert">Couldn’t create the portrait. Try again.</AppText>}
    <FocusButton label="Use avatar" busy={busy} onPress={() => { setError(false); setBusy(true); }} />
    {busy && <PortraitExport svg={portraitSvg(portrait)} onResult={finish} />}
  </FocusSheet>;
}

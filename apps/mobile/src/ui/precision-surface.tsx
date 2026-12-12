import { useId, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { precisionMaterial } from '@fitness-battle/shared';
import { useAppTheme, useThemeColors } from '../theme';

export function PrecisionCanvas({ children }: { children: ReactNode }) {
  const { mode } = useAppTheme();
  const c = useThemeColors();
  const m = precisionMaterial(mode);
  const id = useId().replace(/:/g, '');
  return <View style={{ flex: 1, backgroundColor: c.surfaceCanvas }}>
    <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${id}-base`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={m.top}/><Stop offset={0.5} stopColor={c.surfaceCanvas}/></LinearGradient>
          {[['gold', m.gold, m.goldOpacity], ['reflected', m.reflectedGold, m.reflectedOpacity], ['silver', m.silver, m.silverOpacity]].map(([name, color, opacity]) => <RadialGradient key={name} id={`${id}-${name}`}><Stop offset="0" stopColor={String(color)} stopOpacity={Number(opacity)}/><Stop offset={0.7} stopColor={String(color)} stopOpacity={0}/></RadialGradient>)}
        </Defs>
        <Rect width="100" height="100" fill={`url(#${id}-base)`}/>
        <Ellipse cx="50" cy="2" rx="85" ry="38" fill={`url(#${id}-gold)`}/>
        <Ellipse cx="105" cy="40" rx="70" ry="40" fill={`url(#${id}-reflected)`}/>
        <Ellipse cx="-10" cy="75" rx="60" ry="30" fill={`url(#${id}-silver)`}/>
      </Svg>
    </View>
    {children}
  </View>;
}

/** Opaque reading surface; atmosphere remains behind the content, never over it. */
export function PrecisionSurface({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  return <View style={{ backgroundColor: c.surfaceCard, borderColor: c.borderSubtle, borderWidth: 1, borderRadius: 20, padding: 20, gap: 12 }}>{children}</View>;
}

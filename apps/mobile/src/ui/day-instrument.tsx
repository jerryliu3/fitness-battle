import { dayInstrumentPaths } from '@fitness-battle/shared';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useThemeColors } from '../theme';
import { AppText } from './section';

/** Fractions of the displayed calendar day, computed by the caller in its timezone. */
export function DayInstrument({ intervals, reading, context }: { intervals: readonly { start: number; end: number }[]; reading: string; context: string }) {
  const c = useThemeColors();
  const largeText = useWindowDimensions().fontScale > 1.5;
  return <View accessible accessibilityLabel={`${reading}. ${context}`} style={{ minHeight: 280, alignItems: 'center', justifyContent: 'center', gap: largeText ? 12 : 0 }}>
    <Svg width="100%" height="260" viewBox="0 0 260 260" style={{ position: largeText ? 'relative' : 'absolute', maxWidth: 260 }} accessible={false}>
      <Circle cx="130" cy="130" r="110" fill="none" stroke={c.borderSubtle} strokeWidth="10"/>
      {dayInstrumentPaths(intervals).map((d, key) => <Path key={key} d={d} stroke={c.chartSeries} strokeWidth="10" fill="none" strokeLinecap="round"/>)}
    </Svg>
    <AppText role="hero">{reading}</AppText><AppText role="support" secondary>{context}</AppText>
  </View>;
}

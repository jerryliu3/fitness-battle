import { personalRangeGeometry } from '@fitness-battle/shared';
import Svg, { Circle, Path } from 'react-native-svg';
import { View, useWindowDimensions } from 'react-native';
import { useThemeColors } from '../theme';
import { AppText } from './section';

export function PersonalRangeGauge({ label, value, unit, current, low, high }: {
  label: string; value: string; unit: string; current: number | null; low: number | null; high: number | null;
}) {
  const c = useThemeColors();
  const largeText = useWindowDimensions().fontScale > 1.5;
  const geometry = personalRangeGeometry(current, low, high);
  const model = geometry.domain;
  const marker = geometry.marker;
  return <View accessible accessibilityLabel={`${label}, ${current == null ? 'not available' : `${value} ${unit}`}. ${model ? `Historical range ${low} to ${high} ${unit}.` : 'Historical range unavailable.'}`}>
    <AppText role="row">{label}</AppText>
    <View style={{ minHeight: 150, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width="144" height="144" viewBox="0 0 144 144" style={{ position: largeText ? 'relative' : 'absolute' }} accessible={false}>
        <Path d={geometry.track} stroke={c.borderSubtle} strokeWidth="7" fill="none" strokeLinecap="round"/>
        {geometry.band && <Path d={geometry.band} stroke={c.chartComparison} strokeWidth="9" fill="none" strokeLinecap="round"/>}
        {marker && <Circle cx={marker.x} cy={marker.y} r="6" fill={c.actionPrimary} stroke={c.textPrimary} strokeWidth="1.5"/>}
      </Svg>
      <AppText role="metric">{current == null ? '—' : value}</AppText><AppText role="caption" secondary>{unit}</AppText>
    </View>
    <AppText role="caption" secondary>{model ? `${low}–${high} · historical range` : 'Historical range unavailable'}</AppText>
  </View>;
}

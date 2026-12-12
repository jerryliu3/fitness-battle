import { Pressable, View } from 'react-native';
import { precisionMaterial } from '@fitness-battle/shared';
import { useAppTheme, useThemeColors } from '../theme';
import { AppText } from './section';
import { MedalGoldFill } from './medal-gold-fill';
import { playCue } from '../lib/haptics';

export function DimensionalButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { mode } = useAppTheme();
  const c = useThemeColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={() => { void playCue('light'); onPress(); }} style={{ opacity: disabled ? .4 : 1 }}>
    {({ pressed }) => <View style={{ backgroundColor: precisionMaterial(mode).buttonBase, borderRadius: 28, paddingBottom: 5 }}>
      <View style={{ minHeight: 48, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 28, alignItems: 'center', justifyContent: 'center', transform: [{ translateY: pressed ? 5 : 0 }] }}>
        <MedalGoldFill radius={28}/><AppText role="label" style={{ color: c.textOnAction }}>{label}</AppText>
      </View>
    </View>}
  </Pressable>;
}

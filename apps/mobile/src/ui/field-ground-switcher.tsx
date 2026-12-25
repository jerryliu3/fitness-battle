import { ScrollView, View } from "react-native";
import { fieldGrounds, type FieldAppearance, type FieldGround } from "@fitness-battle/shared";
import { useThemeColors } from "../theme";
import { AnchoredMenuItem } from "./anchored-menu";
import { LayersMenu } from "./course-options";
import { SettingsToggleRow } from "./settings-toggle-row";
import { playCue } from "../lib/haptics";

const grounds = Object.entries(fieldGrounds) as [FieldGround, (typeof fieldGrounds)[FieldGround]][];
const MENU_HEIGHT = 264;

export function FieldGroundSwitcher({
  appearance,
  onChangeAppearance,
  skipDeadspots,
  onToggleSkipDeadspots,
}: {
  appearance: FieldAppearance;
  onChangeAppearance(appearance: FieldAppearance): void;
  skipDeadspots?: boolean;
  onToggleSkipDeadspots?: () => void;
}) {
  const c = useThemeColors();
  return (
    <LayersMenu
      label="Lane options"
      closeLabel="Close lane options"
      icon="distance"
      estimatedHeight={onToggleSkipDeadspots ? MENU_HEIGHT + 52 : MENU_HEIGHT}
      minWidth={188}
    >
      {({ close }) => (
        <>
          {onToggleSkipDeadspots ? (
            <>
              <SettingsToggleRow
                label="Skip quiet time"
                value={Boolean(skipDeadspots)}
                onChange={() => {
                  void playCue("selection");
                  onToggleSkipDeadspots();
                }}
              />
              <View style={{ height: 1, backgroundColor: c.line, marginVertical: 4 }} />
            </>
          ) : null}
          <ScrollView style={{ maxHeight: MENU_HEIGHT }}>
            {grounds.map(([ground, item]) => (
              <AnchoredMenuItem
                key={ground}
                label={item.name}
                selected={appearance.ground === ground}
                left={<View style={{ width: 14, height: 18, borderRadius: 4, backgroundColor: item.lane }} />}
                onPress={() => {
                  void playCue("selection");
                  onChangeAppearance({ ...appearance, ground });
                  close();
                }}
              />
            ))}
          </ScrollView>
        </>
      )}
    </LayersMenu>
  );
}

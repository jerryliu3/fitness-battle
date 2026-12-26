import { MapHudBackdrop, useMapHud } from "./map-hud";
import { APP_ICON_PATHS } from "@fitness-battle/shared";
import { Pressable } from "react-native";
import Svg, { Path } from "react-native-svg";
import { playCue } from "../lib/haptics";

const mapChipStyle = {
  minHeight: 44,
  minWidth: 44,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  borderRadius: 999,
  overflow: "hidden" as const,
  backgroundColor: "transparent",
};

export function FieldFollowChip({
  following,
  athleteName,
  bearing = 0,
  tinted = false,
  onPress,
}: {
  following: boolean;
  athleteName: string;
  /** Camera bearing in degrees clockwise from north; rotates the arrow to point north. */
  bearing?: number;
  tinted?: boolean;
  onPress(): void;
}) {
  const hud = useMapHud();
  const label = following ? "Following selected athlete" : `Follow ${athleteName}`;
  const rotation = `${45 - bearing}deg`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: following }}
      hitSlop={8}
      onPress={() => {
        void playCue(following ? "light" : "selection");
        onPress();
      }}
      style={({ pressed }) => [mapChipStyle, hud.chrome, pressed && { opacity: 0.75 }]}
    >
      <MapHudBackdrop radius={22} tinted={tinted} />
      <Svg width={22} height={22} viewBox="0 0 256 256" accessible={false} style={{ transform: [{ rotate: rotation }] }}>
        <Path
          d={following ? APP_ICON_PATHS.navigationArrowFill : APP_ICON_PATHS.navigationArrow}
          fill={following ? hud.ink : "none"}
          stroke={following ? "none" : hud.ink}
          strokeWidth={following ? 0 : 18}
          strokeLinejoin="round"
          fillRule={following ? "nonzero" : "evenodd"}
        />
      </Svg>
    </Pressable>
  );
}
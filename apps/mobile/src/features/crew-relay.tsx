import { useFocusStyles } from "../ui/focus";
import { createThemedStyles, useAppTheme, useThemedStyles, useThemeColors } from "../theme";
import { UserAvatar } from "../ui/user-avatar";
import { AppText, chartTextProps } from "../ui/section";
import { useEffect, useId, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";
import {
  buildCrewOvalScene,
  buildCrewRelayViewState,
  crewWeekRelay,
  OVAL_VIEWBOX_HEIGHT,
  OVAL_VIEWBOX_WIDTH,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  type CrewWeekRelayInput,
  type CrewRelayModel,
  type SportId,
  type UnitSystem,
} from "@fitness-battle/shared";



type Props = CrewWeekRelayInput & {
  model?: CrewRelayModel;
  units?: UnitSystem;
  userId?: string;
  /** Parent already presents the target and member details. */
  compact?: boolean;
  collectiveGold?: boolean;
  selectedMemberId?: string | null;
  highlightMemberId?: string | null;
  hiddenIds?: readonly string[];
  onSelectMember?: (id: string) => void;
};

export function CrewRelay(props: Props) {
const c=useThemeColors();
const { mode } = useAppTheme();
const f=useFocusStyles();
const s=useThemedStyles(sThemes);

  const { members, sport, units, userId, compact, collectiveGold = compact, selectedMemberId, highlightMemberId, onSelectMember, hiddenIds = [] } = props;
  const [selected, setSelected] = useState("");
  const [width, setWidth] = useState(320);
  const prefix = useId();
  const relay = crewWeekRelay(props);
  if (props.model) relay.model = props.model;
  const activeSelected = selectedMemberId !== undefined ? (selectedMemberId ?? "") : selected;
  const view = buildCrewRelayViewState(relay, {
    selected: activeSelected,
    userId,
    containerWidth: width,
    scenePrefix: prefix,
    sport: sport as SportId,
    units,
    compact: props.compact,
    collectiveGold: Boolean(collectiveGold),
    dark: mode === "dark",
    highlightMemberId: highlightMemberId ?? null,
  });

  useEffect(() => {
    if (
      selectedMemberId === undefined &&
      selected &&
      !view.model.segments.some((segment) => segment.id === selected)
    ) {
      setSelected("");
    }
  }, [view.segmentKey, selectedMemberId, selected, view.model.segments]);

  const volume = view.volume;
  const oval = buildCrewOvalScene(view.model, view.target);
  const dark = mode === "dark";
  const deckShadow = dark ? "#181c26" : "#d8d3c6";
  const deckSurface = dark ? "#232836" : "#efece4";
  const deckStroke = dark ? "rgba(255,255,255,0.1)" : "#dcd6c8";
  const laneStroke = dark ? "rgba(255,255,255,0.14)" : "#ffffff";
  const infieldFill = dark ? "#131722" : "#f8f7f3";
  const goldGradId = `${prefix}-oval-gold`;

  return (
    <View
      style={{ gap: 10 }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {!compact && (
        <View style={f.row}>
          <AppText role="caption" secondary style={f.grow}>
            {view.label}
          </AppText>
          {view.target ? (
            <AppText role="value">{volume(view.target)}</AppText>
          ) : null}
        </View>
      )}
      <View
        style={{
          width: "100%",
          aspectRatio: OVAL_VIEWBOX_WIDTH / OVAL_VIEWBOX_HEIGHT,
          position: "relative",
        }}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${OVAL_VIEWBOX_WIDTH} ${OVAL_VIEWBOX_HEIGHT}`}
          accessibilityLabel={`${volume(view.model.total)} together${view.target ? ` of ${volume(view.target)} target` : "; target unavailable"}`}
        >
          <Defs>
            <LinearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#f8d873" />
              <Stop offset="100%" stopColor={PARTICIPANT_SELECTED_GOLD} />
            </LinearGradient>
          </Defs>
          <Path d={oval.outerDeckShadowPath} fill={deckShadow} />
          <Path d={oval.outerDeckPath} fill={deckSurface} stroke={deckStroke} strokeWidth={1.2} />
          <Path d={oval.innerCutoutPath} fill={infieldFill} stroke={deckStroke} strokeWidth={1} />
          <Path
            d={oval.laneMidPath}
            fill="none"
            stroke={laneStroke}
            strokeWidth={1.25}
            strokeDasharray="6 5"
          />
          {oval.progressPath ? (
            <Path
              d={oval.progressPath}
              fill="none"
              stroke={`url(#${goldGradId})`}
              strokeWidth={9}
              strokeLinecap="round"
            />
          ) : null}
          <Line
            x1={oval.finishInner.x}
            y1={oval.finishInner.y}
            x2={oval.finishOuter.x}
            y2={oval.finishOuter.y}
            stroke={dark ? "#e2e8f0" : "#1f2937"}
            strokeWidth={4}
            strokeDasharray="3 3"
          />
          {!compact && view.target ? (
            <SvgText
              {...chartTextProps()}
              x={oval.finishOuter.x}
              y={Math.max(14, oval.finishOuter.y - 8)}
              textAnchor="middle"
              fill={c.muted}
            >
              FINISH · {volume(view.target)}
            </SvgText>
          ) : null}
        </Svg>
        {oval.pins.filter((p) => (Boolean(compact) || p.value > 0) && !hiddenIds.includes(p.id)).map((p) => {
          const m = view.model.segments.find((segment) => segment.id === p.id);
          if (!m) return null;
          const person = members.find((member) => member.user_id === p.id);
          const focusId = highlightMemberId ?? (collectiveGold ? activeSelected : null);
          const isSelected = collectiveGold ? activeSelected === p.id : view.member?.id === p.id;
          const isFocused = focusId === p.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${m.name}, ${volume(m.value)}`}
              onPress={() => {
                if (selectedMemberId === undefined) setSelected(p.id);
                onSelectMember?.(p.id);
              }}
              style={[
                s.pinMarker,
                {
                  left: `${(p.x / OVAL_VIEWBOX_WIDTH) * 100}%`,
                  top: `${(p.y / OVAL_VIEWBOX_HEIGHT) * 100}%`,
                },
              ]}
            >
              <View
                style={[
                  s.photo,
                  compact && { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
                  {
                    borderColor: isFocused
                      ? (collectiveGold && focusId === p.id ? m.color : PARTICIPANT_SELECTED_GOLD)
                      : isSelected
                        ? PARTICIPANT_SELECTED_GOLD
                        : p.value > 0
                          ? c.card
                          : PARTICIPANT_UNSELECTED_SILVER,
                  },
                ]}
              >
                <UserAvatar
                  src={person?.avatar_url}
                  name={m.name}
                  size={compact ? 28 : 34}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
      {!compact && view.empty ? (
        <AppText role="caption" secondary>
          No one has logged activity this week yet.
        </AppText>
      ) : !compact && view.member && !hiddenIds.includes(view.member.id) ? (
        <View accessibilityLiveRegion="polite">
          <AppText role="row">{view.member.name}</AppText>
          <AppText role="body" secondary>
            {volume(view.member.value)} ·{" "}
            {(view.member.share * 100).toFixed(1)}% of recorded crew activity ·{" "}
            {view.member.sessions}{" "}
            {view.member.sessions === 1 ? "session" : "sessions"}
          </AppText>
        </View>
      ) : null}
      {!compact && view.rosterFootnote ? (
        <AppText role="caption" secondary>{view.rosterFootnote}</AppText>
      ) : null}
    </View>
  );
}

const sThemes = createThemedStyles(themeColors=>{const c=themeColors;return {
  pinMarker: {
    position: "absolute",
    width: 44,
    height: 44,
    marginLeft: -22,
    marginTop: -22,
    alignItems: "center",
    justifyContent: "center",
  },
  photo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2.5,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
};});

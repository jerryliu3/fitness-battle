import { StatusBar } from "expo-status-bar";
import { useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { type CompeteState, type CompetitionReplaySelection } from "@fitness-battle/shared";
import { useAppTheme } from "../theme";
import { useAuth } from "../lib/auth";
import { CompeteSheet } from "../ui/compete-sheet";
import { CompetitionSheetHeight } from "../ui/competition-sheet-height";
import { FocusButton, useFocusStyles } from "../ui/focus";
import { AppText } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { CompetitionField } from "./competition-field";
import { CompetitionPanel } from "./competition-panel";
import { CompetitionTimelineControls, CompetitionTimelineProvider } from "./competition-timeline-context";
import { ReplayFocusProvider } from "./replay-focus-context";
import { BroadcastFeedOverlay, RaceBroadcastToggles, useRaceBroadcastState } from "./race-broadcast";
import { RaceUpdates } from "./race-updates";

export function CompetitionReplayButton({
  state,
  selection,
  label = "Replay competition",
  secondary = true,
}: {
  state: CompeteState;
  selection: CompetitionReplaySelection;
  label?: string;
  secondary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <FocusButton secondary={secondary} label={label} onPress={() => setOpen(true)} />
    <CompetitionReplayModal open={open} state={state} selection={selection} onClose={() => setOpen(false)} />
  </>;
}

export function CompetitionReplayModal({
  open,
  state,
  selection,
  onClose,
}: {
  open: boolean;
  state: CompeteState;
  selection: CompetitionReplaySelection;
  onClose(): void;
}) {
  const { mode } = useAppTheme();
  const { user } = useAuth();
  const reduced = useReducedMotion();

  if (!open) return null;
  return (
    <Modal visible animationType={reduced ? "none" : "fade"} presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaProvider>
        <StatusBar style={mode === "dark" ? "light" : "dark"} />
        <RoundReplayBody
          key={`${user?.id ?? "guest"}:${selection.sport}:${selection.track}:${selection.periodStart}:${selection.periodEnd}`}
          state={state}
          selection={selection}
          onClose={onClose}
        />
      </SafeAreaProvider>
    </Modal>
  );
}

function RoundReplayBody({
  state,
  selection,
  onClose,
}: {
  state: CompeteState;
  selection: CompetitionReplaySelection;
  onClose(): void;
}) {
  const f = useFocusStyles();
  const insets = useSafeAreaInsets();
  const [courseOptions, setCourseOptions] = useState<ReactNode>(null);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const [athleteFocus, setAthleteFocus] = useState<{ id: string; request: number } | null>(null);
  const standingsExternalFocus = useMemo(
    () => (selectedAthleteId ? { id: selectedAthleteId, request: 0 } : athleteFocus),
    [selectedAthleteId, athleteFocus],
  );
  const periodOverride = {
    startsAt: new Date(selection.periodStart),
    endsAt: new Date(selection.periodEnd),
  };
  const broadcast = useRaceBroadcastState(`${selection.sport}:${selection.periodStart}`);

  return (
    <ReplayFocusProvider><CompetitionSheetHeight><CompetitionTimelineProvider state={state} selection={selection} enabled active replay>
      <SafeAreaView pointerEvents="box-none" style={[f.safe, { backgroundColor: "transparent" }]} edges={[]}>
        <CompetitionField
          sport={selection.sport}
          track={selection.track}
          periodOverride={periodOverride}
          focusedOverride
          persistent
          backgroundMode
          externalAthleteFocus={athleteFocus}
          onAthleteSelected={(id) => {
          setSelectedAthleteId(id);
          if (id) setAthleteFocus((previous) => ({ id, request: (previous?.request ?? 0) + 1 }));
        }}
          onOptionsChange={setCourseOptions}
          presentationActive
          onExit={onClose}
        />
        <View style={{ position: "absolute", top: insets.top + 54, right: 16, zIndex: 20 }}>
          {courseOptions}
        </View>
        <BroadcastFeedOverlay visible={broadcast.showFeedOverlay}>
          <RaceUpdates state={state} sport={selection.sport} active variant="overlay" maxRows={4} />
        </BroadcastFeedOverlay>
        <CompeteSheet
          fixedDock
          scrollable
          active
          expandRequest={0}
          snapRequest={broadcast.snapRequest}
          defaultIndex={0}
          fullPageTitle="Standings"
          onIndexChange={broadcast.onSheetIndexChange}
          overview={
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <RaceBroadcastToggles
                  feedActive={broadcast.showFeedOverlay}
                  standingsActive={broadcast.standingsOpen}
                  onToggleFeed={broadcast.toggleFeed}
                  onToggleStandings={broadcast.toggleStandings}
                />
                <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={onClose} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
                  <AppText role="label">Done</AppText>
                </Pressable>
              </View>
              <CompetitionTimelineControls floating />
            </View>
          }
        >
          <CompetitionPanel
            active
            modeOverride="standings"
            hideHeader
            standings={
              <CompetitionField
                sport={selection.sport}
                track={selection.track}
                periodOverride={periodOverride}
                focusedOverride
                standingsOnly
                standingsSelectedId={selectedAthleteId}
                externalAthleteFocus={standingsExternalFocus}
                onFocusAthlete={(id) => {
                  setSelectedAthleteId(id);
                  setAthleteFocus((previous) => ({ id, request: (previous?.request ?? 0) + 1 }));
                }}
              />
            }
            activity={(visible) => <RaceUpdates state={state} sport={selection.sport} active={visible} />}
          />
        </CompeteSheet>
      </SafeAreaView>
    </CompetitionTimelineProvider></CompetitionSheetHeight></ReplayFocusProvider>
  );
}

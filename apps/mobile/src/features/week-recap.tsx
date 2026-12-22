import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, BackHandler, Easing, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import {
  formatAccountPeriodDateRange, localCompetitionReplay, sportById,
  type CompeteState, type CompetitionReplay, type CompetitionReplaySelection, type PeriodResult,
} from "@fitness-battle/shared";
import { useAppTheme } from "../theme";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { useBootOpened } from "../ui/boot-readiness";
import { playCue } from "../lib/haptics";
import { CompetitionReplayModal } from "./competition-replay";
import { useCompetitionCourse } from "./use-competition-course";
import { GoldFoil, GoldenIris, usePostForeground, type IrisPosition } from "./overtaek-post-art";
import { PostCourse } from "./overtaek-post-course";
import { chapterName, coverPaths, postEdition, postField, postSleep, postTraining, type SportChapter } from "./overtaek-post-data";
import { PostReport, PostScoreline, SleepReport, type Inspection } from "./overtaek-post-field";
import { PostButton, PostPalette, PostRule, PostText, postPalette, postStyles, usePostPalette } from "./overtaek-post-ui";

type ChapterPosition = { inspection: Inspection; map?: boolean; settled?: boolean };
const initialPosition: ChapterPosition = { inspection: {} };
const noHiddenIds: readonly string[] = [];
type ChapterSelection = "cover" | "closing" | { eventId: string };

export function WeekRecap({ state, results, nonRaceWeek, debug = false, onClose, loadReplay, hiddenIds = noHiddenIds }: {
  state: CompeteState;
  results: PeriodResult[];
  nonRaceWeek?: Pick<CompetitionReplaySelection, "periodStart" | "periodEnd"> | null;
  debug?: boolean;
  onClose(): void;
  loadReplay?: (result: CompetitionReplaySelection) => Promise<CompetitionReplay | null>;
  hiddenIds?: readonly string[];
}) {
  const { mode } = useAppTheme();
  const palette = useMemo(() => postPalette(mode === "dark"), [mode]);
  const { width, height, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const foreground = usePostForeground();
  const bootOpened = useBootOpened();
  const inline = useRef(!bootOpened).current;
  const [chapter, setChapter] = useState<ChapterSelection>("cover");
  const [iris, setIris] = useState<IrisPosition>({ open: false, day: null });
  const [replayEvent, setReplayEvent] = useState<SportChapter | null>(null);
  const [positions, setPositions] = useState<Record<string, ChapterPosition>>({});
  const edition = useMemo(() => postEdition(state, results, nonRaceWeek), [state, results, nonRaceWeek]);
  const { periodStart, periodEnd } = edition;
  const training = useMemo(() => postTraining(state, { periodStart, periodEnd }), [state.activities, state.dailyHealth, state.timezone, periodStart, periodEnd]);
  const paths = useMemo(() => coverPaths(training, edition.periodStart), [training, edition.periodStart]);
  const current = chapter === "cover" ? 0 : chapter === "closing" ? edition.events.length + 1
    : edition.events.findIndex(event => event.id === chapter.eventId) + 1;
  const cover = current === 0;
  const closing = current === edition.events.length + 1;
  const event = edition.events[current - 1];
  const date = formatAccountPeriodDateRange(state, edition.periodStart, edition.periodEnd);
  const finished = useRef(false);
  const interactive = foreground && !replayEvent;
  const motion = !reduced && interactive;
  const rail = Math.min(width, 540);
  const inset = Math.min(22, Math.max(15, Math.round(rail * 0.055)));
  const coverSpace = edition.events.length > 4 ? 0.36 : 0.42;
  const artSize = Math.min(rail - 2 * inset, 352, Math.max(188, height * (closing ? 0.345 : coverSpace)));
  const nextEvent = edition.events[current];
  const nextLabel = closing ? "Done" : cover && nextEvent ? "Reveal my results →"
    : nextEvent ? `${chapterName(nextEvent)} results →` : "Week in review →";
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    void playCue("light");
    onClose();
  }, [onClose]);
  const select = useCallback((index: number) => {
    const row = edition.events[index - 1];
    setChapter(index === 0 ? "cover" : row ? { eventId: row.id } : "closing");
  }, [edition.events]);
  const back = useCallback(() => {
    if (replayEvent) setReplayEvent(null);
    else if (current > 0) { void playCue("light"); select(current - 1); }
    else finish();
  }, [replayEvent, current, select, finish]);
  useEffect(() => {
    if (!inline) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => subscription.remove();
  }, [inline, back]);
  const move = (next: number) => { void playCue("selection"); select(next); };
  const content = <PostPalette.Provider value={palette}>
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style={palette.dark ? "light" : "dark"} />
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.paper }} edges={["top", "bottom", "left", "right"]}>
        <View style={[s.rail, { maxWidth: 540, paddingHorizontal: inset }]}>
          {(cover || closing) && <>
            <View pointerEvents="none" style={[s.frame, { top: 5, bottom: 5, left: 5, right: 5, borderColor: palette.gold }]} />
            <View pointerEvents="none" style={[s.frame, { top: 9, bottom: 9, left: 9, right: 9, borderColor: palette.rule }]} />
          </>}
          <View style={{ borderTopWidth: 1, borderColor: palette.gold, paddingVertical: 3 }}>
            <PostText kind="masthead" accessibilityRole="header" measure={rail}>The Overtaek Post</PostText>
          </View>
          <PostRule />
          <View style={postStyles.row}>
            <View style={{ minWidth: 48 }}>
              {!cover && <PostButton label="Back" onPress={back}><PostText kind="glyph">←</PostText></PostButton>}
            </View>
            <View accessible accessibilityRole="progressbar" accessibilityLabel="Recap chapter"
              accessibilityValue={{ min: 1, max: edition.events.length + 2, now: current + 1,
                text: `${event ? chapterName(event) : closing ? "Week in review" : date}. Chapter ${current + 1} of ${edition.events.length + 2}`,
              }}
              style={{ flex: 1, paddingVertical: 4 }}>
              <PostText kind="tag" style={[postStyles.center, { color: palette.ink }]}>
                {event ? `${chapterName(event)} / ${event.sport === "sleep" ? "Recovery" : event.track === "verified" ? "GPS" : "Open"}` : date}
              </PostText>
              {event && <PostText kind="tag" style={[postStyles.center, { marginTop: 2 }]}>{current} / {edition.events.length}</PostText>}
            </View>
            <PostButton label="Exit recap" onPress={finish}><PostText kind="glyph">×</PostText></PostButton>
          </View>
          <PostRule />

          <ScrollView key={event?.id ?? (cover ? "cover" : "closing")} style={{ flex: 1 }} showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, paddingVertical: height < 720 ? 8 : 13 }}>
            <Chapter reduced={reduced || !foreground}>
              {cover ? <>
                <PostText kind="title">{paths.length ? "A week in motion" : "A quiet week"}</PostText>
                <GoldFoil paths={paths} motion={motion} size={artSize} />
                {edition.events.length > 0 && <>
                  <PostRule />
                  <View style={postStyles.row}>
                    <PostText kind="tag">In this edition</PostText>
                    <PostText kind="tag">{edition.events.length} {edition.events.length === 1 ? "event" : "events"}</PostText>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>
                    {edition.events.map((row, i) => {
                      const name = chapterName(row);
                      return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Open ${name} results`}
                        onPress={() => move(i + 1)} style={{
                          flexBasis: fontScale > 1.35 || (i === edition.events.length - 1 && i % 2 === 0) ? "100%" : "46%",
                          flexGrow: 1, minHeight: 48, paddingVertical: 4, borderTopWidth: StyleSheet.hairlineWidth,
                          borderColor: palette.rule, ...postStyles.row,
                        }}>
                        <PostText kind="row" style={{ flex: 1 }}>{name}</PostText>
                        <PostText style={{ color: palette.accent }}>↗︎</PostText>
                      </Pressable>;
                    })}
                  </View>
                </>}
              </> : event?.sport === "sleep" ? <SleepReport data={postSleep(state, event)} />
                : event ? <EventPage state={state} event={event} loadReplay={loadReplay}
                hiddenIds={hiddenIds} debug={debug}
                position={positions[event.id] ?? initialPosition}
                update={patch => setPositions(previous => ({
                  ...previous, [event.id]: { ...(previous[event.id] ?? initialPosition), ...patch },
                }))}
                reduced={reduced} active={interactive} openReplay={() => {
                  void playCue("light");
                  setReplayEvent(event);
                }}
              /> : <GoldenIris training={training} size={artSize} active={interactive} reduced={reduced} position={iris} onChange={setIris} />}
            </Chapter>
          </ScrollView>

          <View style={{ gap: 8, paddingBottom: 8 }}>
            <PostRule double />
            <PostButton label={nextLabel} primary onPress={closing ? finish : () => move(current + 1)} />
          </View>
        </View>
        {replayEvent && <CompetitionReplayModal open state={state} selection={replayEvent} onClose={() => setReplayEvent(null)} />}
      </SafeAreaView>
    </SafeAreaProvider>
  </PostPalette.Provider>;
  if (inline) return <View style={[StyleSheet.absoluteFill, { zIndex: 90 }]}>{content}</View>;
  return <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"} onRequestClose={back}>{content}</Modal>;
}

function Chapter({ children, reduced }: { children: ReactNode; reduced: boolean }) {
  const opacity = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { opacity.setValue(1); return; }
    const transition = Animated.timing(opacity, { toValue: 1, duration: 460, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    transition.start();
    return () => transition.stop();
  }, [opacity, reduced]);
  return <Animated.View style={{ gap: 9, opacity, flexGrow: 1,
    transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

function EventPage({ state, event, loadReplay, hiddenIds, debug, position, update, reduced, active, openReplay }: {
  state: CompeteState; event: SportChapter; loadReplay?: (selection: CompetitionReplaySelection) => Promise<CompetitionReplay | null>;
  hiddenIds: readonly string[]; debug: boolean; position: ChapterPosition; update(patch: Partial<ChapterPosition>): void;
  reduced: boolean; active: boolean; openReplay(): void;
}) {
  const c = usePostPalette();
  const geographic = sportById(event.sport).gps && event.track === "verified";
  const { course } = useCompetitionCourse(event.sport, event.periodStart, event.periodEnd, debug, geographic);
  const { sport, track, periodStart, periodEnd } = event;
  const selection = useMemo(() => ({ sport, track, periodStart, periodEnd }), [sport, track, periodStart, periodEnd]);
  const [loaded, setLoaded] = useState<{ selection: CompetitionReplaySelection; loader: typeof loadReplay; replay: CompetitionReplay | null }>();
  const current = loaded?.selection === selection && loaded.loader === loadReplay ? loaded : undefined;
  const waiting = Boolean(loadReplay && !current);
  useEffect(() => {
    if (!loadReplay) return;
    let active = true;
    void Promise.resolve().then(() => loadReplay(selection)).catch(() => null).then(replay => {
      if (active) setLoaded({ selection, loader: loadReplay, replay });
    });
    return () => { active = false; };
  }, [loadReplay, selection]);
  const ledger = useMemo(() => current?.replay ?? (waiting ? null : localCompetitionReplay(state, selection, debug)),
    [current, state, selection, debug, waiting]);
  const field = useMemo(() => postField(state, event, ledger, hiddenIds, debug), [state, event, ledger, hiddenIds, debug]);
  const story = position.inspection.story && field.stories.includes(position.inspection.story) ? position.inspection.story : field.defaultStory;
  const showReplay = field.replayAvailable ? openReplay : undefined;
  const metric = state.units === "metric";
  return <View style={{ gap: 9, flex: 1 }}>
    {course && <PostCourse course={course} cycling={event.sport === "cycling"} distance={event.result?.distanceM ?? 0}
      animated={active && !reduced} reduced={reduced} map={Boolean(position.map)} settled={Boolean(position.settled)}
      lengthLabel={`${(course.length / (metric ? 1000 : 1609.344)).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${metric ? "km" : "mi"}`}
      onSettled={() => update({ settled: true })} onToggle={() => { void playCue("selection"); update({ map: !position.map, settled: true }); }}
      onReplay={showReplay} />}
    <PostScoreline field={field} story={story} pending={!event.result} />
    {waiting ? <View style={{ flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator accessibilityLabel="Loading results" color={c.accent} />
    </View> : <>
      <View style={{ flex: 1, justifyContent: "center", paddingTop: 5 }}>
        <PostReport field={field} story={story} inspection={position.inspection}
          setInspection={inspection => update({ inspection })} tall={!course} reduced={reduced || !active} />
      </View>
      {!course && showReplay && <PostButton label="Replay standings" onPress={showReplay}>
        <PostText kind="tag">Replay standings ↗︎</PostText>
      </PostButton>}
    </>}
  </View>;
}

const s = StyleSheet.create({
  rail: { alignSelf: "center", width: "100%", flex: 1, paddingTop: 12 },
  frame: { position: "absolute", borderWidth: StyleSheet.hairlineWidth },
});

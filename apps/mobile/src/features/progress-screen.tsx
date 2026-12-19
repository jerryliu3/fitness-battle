import { useFocusStyles, FocusSegments } from "../ui/focus";
import { AmbientGoldWash } from "../ui/ambient-gold-wash";
import { SectionStack } from "../ui/section";
import { MotionStep } from "../ui/motion-step";
import { useEffect, useState } from "react";
import { useGlobalSearchParams, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCompeteStore } from "../lib/compete-store";
import { PerformanceSpace } from "./performance-space";
import { SportingAtlasSpace } from "./sporting-atlas-space";
import { JourneySpace } from "./journey-space";
import { HealthLabSpace } from "./health-lab-space";

export type ProgressTabSpace = "performance" | "journey" | "health_lab";

const PROGRESS_TABS: readonly {
  value: ProgressTabSpace;
  label: string;
}[] = [
  { value: "performance", label: "Performance" },
  { value: "journey", label: "Journey" },
  { value: "health_lab", label: "Health Lab" },
];

export function ProgressScreen({
  initialSpace,
  initialHorizon,
}: {
  initialSpace?: ProgressTabSpace;
  initialHorizon?: "week" | "month" | "year";
} = {}) {
  const f = useFocusStyles();
  const { state, accountKey } = useCompeteStore();
  const localParams = useLocalSearchParams<{ view?: string; horizon?: string }>();
  const globalParams = useGlobalSearchParams<{ view?: string; horizon?: string }>();
  const rawView = initialSpace ?? localParams.view ?? globalParams.view;
  const rawHorizon = initialHorizon ?? localParams.horizon ?? globalParams.horizon;

  const resolveSpace = (v?: string): ProgressTabSpace => {
    if (!v) return "performance";
    const lower = v.toLowerCase();
    if (lower === "journey" || lower === "overview" || lower === "history") {
      return "journey";
    }
    if (
      lower === "health" ||
      lower === "health_lab" ||
      lower === "vitals" ||
      lower === "recovery"
    ) {
      return "health_lab";
    }
    return "performance";
  };

  const journalHorizon = rawHorizon === "week" || rawHorizon === "month" || rawHorizon === "year" ? rawHorizon : undefined;
  const [journeyView, setJourneyView] = useState<"journal" | "atlas">(journalHorizon ? "journal" : "atlas");
  const [space, setSpace] = useState<ProgressTabSpace>(() => resolveSpace(rawView));

  // Keep legacy and deep link routes functioning cleanly
  useEffect(() => {
    if (!rawView) return;
    setSpace(resolveSpace(rawView));
  }, [rawView]);

  useEffect(() => {
    if (journalHorizon) setJourneyView("journal");
  }, [journalHorizon, rawView]);

  if (!state) return null;

  const tabs = (
    <FocusSegments
      variant="tabs"
      label="Progress spaces"
      value={space}
      options={PROGRESS_TABS}
      onChange={setSpace}
    />
  );

  return (
    <SafeAreaView style={f.safe} edges={["top"]}>
      <AmbientGoldWash />
      {space === "health_lab" ? (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 }}>{tabs}</View>
          <View style={{ flex: 1 }}>
            <HealthLabSpace
              state={state}
              signedOut={accountKey === "device"}
            />
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={f.content} showsVerticalScrollIndicator={false}>
          <SectionStack divided={false}>
            {tabs}
            <MotionStep identity={space}>
              {space === "performance" ? (
                <PerformanceSpace state={state} onOpenJourney={() => { setJourneyView("journal"); setSpace("journey"); }} />
              ) : (
                <View style={{ gap: 16 }}>
                  <FocusSegments compact label="Journey view" value={journeyView}
                    options={[{ value: "journal", label: "Journal" }, { value: "atlas", label: "Atlas" }]}
                    onChange={setJourneyView} />
                  {journeyView === "atlas" ? <SportingAtlasSpace state={state} /> : <JourneySpace
                    state={state}
                    initialHorizon={journalHorizon}
                  />}
                </View>
              )}
            </MotionStep>
          </SectionStack>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

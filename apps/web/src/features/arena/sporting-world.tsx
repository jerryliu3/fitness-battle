"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSportingWorldModel,
  competeNow,
  competitionCourseWindow,
  SPORTING_WORLD_ZOOM,
  sportingWorldCtaLabel,
  weeklyPeriodBounds,
  weeklyEventOptedIn,
  type CompeteEvent,
  type CompeteState,
} from "@fitness-battle/shared";
import { useCompete } from "@/components/compete-context";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { webEnv } from "@/lib/env";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { AppHeading, AppText } from "@/ui/section";

const GlobeCanvas = dynamic(() => import("./sporting-world-globe"), {
  ssr: false,
  loading: () => <div className="sporting-world-loading" aria-hidden="true" />,
});

export function SportingWorld({
  state,
  onAllEvents,
  onOpenEvent,
}: {
  state: CompeteState;
  onAllEvents: () => void;
  onOpenEvent: (event: CompeteEvent, registered: boolean) => void;
}) {
  const { debugActive } = useCompete();
  const dark = useAppearanceMode() === "dark";
  const now = useMemo(() => competeNow(state), [state]);

  const runWindow = competitionCourseWindow(state, now, "running");
  const cycleWindow = competitionCourseWindow(state, now, "cycling");
  const walkWindow = competitionCourseWindow(state, now, "walking");
  const strengthWindow = competitionCourseWindow(state, now, "strength");
  const sleepWindow = weeklyPeriodBounds(now);
  const sleepStart = sleepWindow.startsAt.toISOString();
  const sleepEnd = sleepWindow.endsAt.toISOString();
  const { course: runCourse } = useCompetitionCourse("running", runWindow.startsAt.toISOString(), runWindow.endsAt.toISOString(), debugActive, weeklyEventOptedIn(state, "running"));
  const { course: cycleCourse } = useCompetitionCourse("cycling", cycleWindow.startsAt.toISOString(), cycleWindow.endsAt.toISOString(), debugActive, weeklyEventOptedIn(state, "cycling"));
  const { course: walkCourse } = useCompetitionCourse("walking", walkWindow.startsAt.toISOString(), walkWindow.endsAt.toISOString(), debugActive, weeklyEventOptedIn(state, "walking"));
  const { course: strengthCourse } = useCompetitionCourse("strength", strengthWindow.startsAt.toISOString(), strengthWindow.endsAt.toISOString(), debugActive, weeklyEventOptedIn(state, "strength"));
  const { course: sleepCourse } = useCompetitionCourse("sleep", sleepStart, sleepEnd, debugActive, weeklyEventOptedIn(state, "sleep"));

  const model = useMemo(
    () => buildSportingWorldModel(state, now, {
      running: runCourse,
      cycling: cycleCourse,
      walking: walkCourse,
      strength: strengthCourse,
      sleep: sleepCourse,
    }),
    [state, now, runCourse, cycleCourse, walkCourse, strengthCourse, sleepCourse],
  );
  const [selectedId, setSelectedId] = useState(model.defaultSelectedId);
  const prevDefaultIdRef = useRef(model.defaultSelectedId);
  useEffect(() => {
    if (model.defaultSelectedId !== prevDefaultIdRef.current) {
      if (selectedId === prevDefaultIdRef.current) {
        setSelectedId(model.defaultSelectedId);
      }
      prevDefaultIdRef.current = model.defaultSelectedId;
    }
  }, [model.defaultSelectedId, selectedId]);

  const [zoom, setZoom] = useState<number>(SPORTING_WORLD_ZOOM.earth);

  const selected =
    model.pins.find((p) => p.id === selectedId) ??
    model.pins.find((p) => p.id === model.defaultSelectedId) ??
    model.pins[0]!;

  const ctaLabel = sportingWorldCtaLabel(zoom, selected);

  function handlePrimaryAction() {
    if (zoom < SPORTING_WORLD_ZOOM.ctaThreshold) {
      setZoom(SPORTING_WORLD_ZOOM.zoomInTarget);
      return;
    }
    onOpenEvent(selected.sport, selected.registered);
  }

  return (
    <section className="compete-home-section sporting-world-section" aria-label="This week's world">
      <div className="compete-section-heading">
        <AppHeading>This week’s world</AppHeading>
        <button type="button" className="sporting-world-all-events" onClick={onAllEvents}>
          <AppText role="caption" secondary>All events ›</AppText>
        </button>
      </div>

      <div className="sporting-world-stage">
        {webEnv.mapboxAccessToken ? (
          <GlobeCanvas
            pins={model.pins}
            selectedId={selected.id}
            zoom={zoom}
            dark={dark}
            onSelectPin={setSelectedId}
            onAutoSelectPin={setSelectedId}
            onZoomChange={setZoom}
          />
        ) : (
          <div className="sporting-world-fallback">
            <div className="sporting-world-orb">
              <AppText role="label">{selected.shortLabel}</AppText>
              <AppText role="caption" secondary>
                {selected.coordinate[1].toFixed(1)}°, {selected.coordinate[0].toFixed(1)}°
              </AppText>
            </div>
            <div className="sporting-world-chips">
              {model.pins.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  className="sporting-world-chip"
                  data-selected={pin.id === selected.id}
                  onClick={() => setSelectedId(pin.id)}
                >
                  <AppText role="caption">{pin.shortLabel}</AppText>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="sporting-world-card">
        <div className="sporting-world-card-copy">
          <AppText role="caption" secondary>{selected.status ? `${selected.sportName} · ${selected.status}` : selected.sportName}</AppText>
          <AppText role="row">{selected.location}</AppText>
        </div>
        <button type="button" className="sporting-world-cta" onClick={handlePrimaryAction}>
          <AppText role="label">{ctaLabel}</AppText>
        </button>
      </div>
    </section>
  );
}

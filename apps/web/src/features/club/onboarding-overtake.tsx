"use client";

import { useMemo } from "react";
import { createOnboardingOvertakeMoment, type OvertakePlayback, type SportId } from "@fitness-battle/shared";
import { useOnboardingCourse } from "@/lib/use-onboarding-course";
import { OvertakeReplay } from "./floating-core-moment";

export function OnboardingOvertake({
  sport = "running",
  name,
  photo,
  initialCompleted = false,
  onOvertakeCountChange,
  onComplete,
  onBack,
  playback,
}: {
  sport?: SportId;
  name?: string;
  photo?: string;
  initialCompleted?: boolean;
  onOvertakeCountChange?: (count: number) => void;
  onComplete: () => void;
  onBack?: () => void;
  playback?: OvertakePlayback;
}) {
  const replaySport = sport === "strength" ? "running" : sport;
  const moment = useMemo(() => createOnboardingOvertakeMoment(name, replaySport, photo), [name, replaySport, photo]);
  const course = useOnboardingCourse();
  return (
    <OvertakeReplay
      embedded
      active
      playback={playback}
      course={course}
      moment={moment}
      remaining={1}
      initialCompleted={initialCompleted}
      onOvertakeCountChange={onOvertakeCountChange}
      onBack={onBack}
      onConfirm={onComplete}
    />
  );
}
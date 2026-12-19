"use client";
import { useMemo } from "react";
import { createOnboardingOvertakeMoment, defaultCompeteFieldView, ONBOARDING_REPLAY_TUNING, sportById, type CompetitionReplayTuning, type SportId } from "@fitness-battle/shared";
import { useOnboardingCourse } from "@/lib/use-onboarding-course";
import { CompetitionMoment } from "./competition-moment";

export function OnboardingOvertake({ sport = "running", name, photo, interactiveHold = false, initialCompleted = false, onOvertakeCountChange, onComplete, onBack, replayTuning = ONBOARDING_REPLAY_TUNING }: { sport?: SportId; name?: string; photo?: string; interactiveHold?: boolean; initialCompleted?: boolean; onOvertakeCountChange?: (count: number) => void; onComplete: () => void; onBack?: () => void; replayTuning?: CompetitionReplayTuning; }) {
  const moment = useMemo(() => createOnboardingOvertakeMoment(name, sport, photo), [name, sport, photo]);
  const course = useOnboardingCourse();
  return <CompetitionMoment key={sport} replayTuning={replayTuning} embedded practice interactiveHold={interactiveHold} initialCompleted={initialCompleted} onOvertakeCountChange={onOvertakeCountChange} onBack={onBack} dimension={defaultCompeteFieldView(sport)}
    course={sportById(sport).gps ? course : null} moment={moment} remaining={1}
    onConfirm={onComplete} />;
}

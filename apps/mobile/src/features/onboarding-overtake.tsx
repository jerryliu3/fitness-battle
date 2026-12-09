import { useMemo, useState } from "react";
import { createOnboardingOvertakeMoment, defaultCompeteFieldView, ONBOARDING_REPLAY_TUNING, sportById, type CompetitionReplayTuning, type SportId } from "@fitness-battle/shared";
import { readOnboardingCourse } from "../lib/onboarding-course";
import { CompetitionMoment } from "./competition-moment";

export function OnboardingOvertake({ sport = "running", active = true, name, photo, onOvertakeCountChange, onComplete, onBack, replayTuning = ONBOARDING_REPLAY_TUNING }: { sport?: SportId; active?: boolean; name?: string; photo?: string; onOvertakeCountChange?: (count: number) => void; onComplete: () => void; onBack?: () => void; replayTuning?: CompetitionReplayTuning; }) {
  const moment = useMemo(() => createOnboardingOvertakeMoment(name, sport, photo), [name, sport, photo]);
  const [course] = useState(readOnboardingCourse);
  return <CompetitionMoment key={sport} replayTuning={replayTuning} embedded practice active={active} localMapFallback onOvertakeCountChange={onOvertakeCountChange} onBack={onBack} dimension={sport === "walking" ? "2d" : defaultCompeteFieldView(sport)}
    course={sportById(sport).gps ? course : null} moment={moment} remaining={1}
    onConfirm={onComplete} />;
}

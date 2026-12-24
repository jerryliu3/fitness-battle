import { useMemo, useState, type ComponentProps } from "react";
import { createOnboardingOvertakeMoment, type SportId } from "@fitness-battle/shared";
import { readOnboardingCourse } from "../lib/onboarding-course";
import { OvertakeReplay } from "./floating-core-moment";

type Props = Pick<ComponentProps<typeof OvertakeReplay>, "active" | "initialCompleted" | "onOvertakeCountChange" | "onBack" | "playback"> & {
  sport?: SportId;
  name?: string;
  photo?: string;
  onComplete: () => void | Promise<void>;
};

export function OnboardingOvertake({ sport = "running", name, photo, onComplete, ...props }: Props) {
  // The introductory pass needs a geographic course even when the chosen event tracks hours.
  const replaySport = sport === "strength" ? "running" : sport;
  const moment = useMemo(() => createOnboardingOvertakeMoment(name, replaySport, photo), [name, replaySport, photo]);
  const [course] = useState(readOnboardingCourse);
  return <OvertakeReplay {...props} course={course} moment={moment} remaining={1}
    trackBootLoading={false} onConfirm={onComplete} />;
}

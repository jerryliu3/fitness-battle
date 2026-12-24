import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform } from "react-native";
import { ONBOARDING_CANVAS, type AthleteCardModel, type OnboardingStep } from "@fitness-battle/shared";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AthleteCrest } from "./athlete-crest";

const targets: Record<OnboardingStep, { x: number; y: number; width: number }> = {
  sport: { x: 55, y: 56, width: 250 },
  rhythm: { x: 96, y: 66, width: 168 },
  look: { x: 102, y: 4, width: 156 },
  overtake: { x: (ONBOARDING_CANVAS.width - 100) / 2, y: 0, width: 100 },
  account: { x: 90, y: 72, width: 180 },
};

/** One scene stays mounted; only the layout bounds and in-memory model change. */
export function OnboardingAthlete({ model, step, onInteractionChange, layoutScale = 1 }: {
  model: AthleteCardModel; step: OnboardingStep; layoutScale?: number; onInteractionChange?: (held: boolean) => void;
}) {
  const reduced = useReducedMotion();
  const target = useMemo(() => ({ x: targets[step].x * layoutScale, y: targets[step].y * layoutScale, width: targets[step].width * layoutScale }), [step, layoutScale]);
  const x = useRef(new Animated.Value(target.x)).current;
  const y = useRef(new Animated.Value(target.y)).current;
  const width = useRef(new Animated.Value(target.width)).current;
  const [sceneWidth, setSceneWidth] = useState(target.width);
  useEffect(() => {
    const options = { duration: reduced ? 0 : 380, useNativeDriver: false };
    const animation = Animated.parallel([
      Animated.timing(x, { ...options, toValue: target.x }),
      Animated.timing(y, { ...options, toValue: target.y }),
      Animated.timing(width, { ...options, toValue: target.width }),
    ]);
    const listener = width.addListener(({ value }) => setSceneWidth(value));
    animation.start();
    return () => { animation.stop(); width.removeListener(listener); };
  }, [target, reduced, x, y, width]);
  return <Animated.View pointerEvents={step === "sport" ? "none" : "auto"} aria-hidden={step === "sport"} accessibilityElementsHidden={step === "sport"}
    importantForAccessibility={step === "sport" ? "no-hide-descendants" : "auto"}
    style={{ position: "absolute", left: x, top: y, width, height: sceneWidth / 320 * 430, zIndex: 20,
      opacity: step === "sport" ? 0 : 1 }}>
    <AthleteCrest height={sceneWidth / 320 * 430} transparent bundled model={model} active={step !== "sport"} onInteractionChange={onInteractionChange} />
  </Animated.View>;
}

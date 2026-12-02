import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Start still until the device preference is known. */
export function useReducedMotionPreference() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    let changed = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive && !changed) setReduced(value);
      })
      .catch(() => { if (alive && !changed) setReduced(true); });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (value) => {
        changed = true;
        setReduced(value);
      },
    );
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

export function useReducedMotion() {
  return useReducedMotionPreference() ?? true;
}

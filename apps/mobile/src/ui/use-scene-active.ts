import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useImmersiveExperienceBlocking } from "./immersive-experience";

/** Retained tabs must not keep presentation clocks running while hidden or suspended. */
export function useSceneActive() {
  const immersive = useImmersiveExperienceBlocking();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener("change", status => setForeground(status === "active"));
    setForeground(AppState.currentState === "active");
    return () => subscription.remove();
  }, []);
  // Fullscreen sync/moment modals are outside tab focus but still need map replay.
  return immersive || (foreground && focused);
}

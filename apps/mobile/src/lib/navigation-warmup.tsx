import { useEffect, useRef } from "react";
import { usePathname, useRouter, type Href } from "expo-router";
import { AppState, Platform } from "react-native";
import { useBootOpened } from "../ui/boot-readiness";
import { useCompeteStore } from "./compete-store";

// Warm likely lightweight child stacks after the launch cover opens.
export const NESTED_PREFETCH: Record<string, readonly Href[]> = {
  "/today": ["/week"],
  "/you": ["/progress-history", "/progress-achievements"],
};

export function NavigationWarmup() {
  const pathname = usePathname();
  const router = useRouter();
  const { state, accountKey } = useCompeteStore();
  const bootOpened = useBootOpened();
  const ready = bootOpened && state !== null;
  const warmed = useRef(new Set<string>());
  useEffect(() => { warmed.current.clear(); }, [accountKey]);
  useEffect(() => {
    // NativeTabs on iOS does not support JS router prefetch and triggers unhandled PRELOAD LogBox errors.
    if (!ready || Platform.OS === "ios") return;
    const destinations = NESTED_PREFETCH[pathname] ?? [];
    // Space out pre-renders so opening Home/Compete gets the first JS frames.
    const timers = destinations.map((href, index) => setTimeout(() => {
      const key = String(href);
      if (AppState.currentState !== "active" || warmed.current.has(key)) return;
      router.prefetch(href);
      warmed.current.add(key);
    }, 600 + index * 300));
    return () => timers.forEach(clearTimeout);
  }, [ready, pathname, router, accountKey]);
  return null;
}

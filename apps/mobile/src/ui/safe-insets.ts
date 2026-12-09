import { useSafeAreaInsets } from "react-native-safe-area-context";

const ZERO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** Reads safe area insets while tolerating unit tests without a SafeAreaProvider mock. */
export function useSafeInsets() {
  try {
    return typeof useSafeAreaInsets === "function" ? useSafeAreaInsets() : ZERO_INSETS;
  } catch {
    return ZERO_INSETS;
  }
}

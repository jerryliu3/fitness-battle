import { SHELL_SPACING } from "@fitness-battle/shared";
import { StyleSheet } from "react-native";

export const REGISTERED_EVENT_CARD_ASPECT = 1.15;

export function registeredEventCardWidth(availableWidth: number): number {
  const safeAvailable = Math.max(220, availableWidth);
  return Math.round(Math.min(268, Math.max(216, safeAvailable * 0.68)));
}

/** Expand page-level scroll viewports; retain the gutter inside their content. */
export const pageCarouselStyles = StyleSheet.create({
  viewport: { marginHorizontal: -SHELL_SPACING.page },
  content: { paddingHorizontal: SHELL_SPACING.page },
});

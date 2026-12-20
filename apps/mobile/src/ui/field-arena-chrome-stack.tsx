import { FIELD_ARENA_CHROME_ORDER, type FieldArenaChromeSlot } from "@fitness-battle/shared";
import type { ReactNode } from "react";
import { View } from "react-native";
import { FieldOverlayView } from "./field-overlay-motion";

export function FieldArenaChromeStack({ slots, hidden = false }: { slots: Partial<Record<FieldArenaChromeSlot, ReactNode>>; hidden?: boolean }) {
  return (
    <FieldOverlayView hidden={hidden} pointerEvents="box-none">
      <View style={{ flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
        {FIELD_ARENA_CHROME_ORDER.map((slot) => (slots[slot] ? <View key={slot}>{slots[slot]}</View> : null))}
      </View>
    </FieldOverlayView>
  );
}
"use client";
import { useId } from "react";
import { CLUBHOUSE_ART_VIEWBOX, clubhousePalette, clubhouseSceneNodes } from "@fitness-battle/shared";
import { drawFieldNode } from "@/features/field/components/field-course";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { AppText } from "@/ui/section";

export function ClubhouseCover() {
  const dark = useAppearanceMode() === "dark";
  const p = clubhousePalette(dark);
  const gradId = useId();

  return (
    <div
      className="crew-clubhouse-cover"
      style={{ background: p.skyLow }}
      aria-label="Clubhouse pavilion banner"
    >
      <svg
        width="100%"
        height="100%"
        viewBox={CLUBHOUSE_ART_VIEWBOX}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {clubhouseSceneNodes(dark, gradId).map(drawFieldNode)}
      </svg>
      <span
        className="crew-clubhouse-pill"
        style={{ background: p.pillBg, borderColor: p.pillBorder }}
      >
        <AppText role="label" style={{ color: p.pillInk }}>Clubhouse</AppText>
      </span>
    </div>
  );
}

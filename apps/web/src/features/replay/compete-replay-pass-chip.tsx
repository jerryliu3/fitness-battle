"use client";

import { typographyStyle } from "@/ui/section";

export function CompeteReplayPassChip({
  sportLabel,
  headline,
  tone,
  overtakeLabel,
}: {
  sportLabel: string;
  headline: string;
  tone: "gain" | "passed";
  overtakeLabel: string | null;
}) {
  return (
    <div className="moment-replay-top" style={{ pointerEvents: "none" }}>
      <div className="moment-replay-sport-pill">
        <span style={typographyStyle("caption")}>{sportLabel}</span>
      </div>
      <div className="moment-replay-chip" data-tone={tone === "gain" ? "gain" : undefined}>
        <strong className="moment-replay-chip-headline" style={typographyStyle("label")}>
          {headline}
        </strong>
        {overtakeLabel ? (
          <span className="moment-replay-overtake-badge" style={typographyStyle("caption")}>
            {overtakeLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
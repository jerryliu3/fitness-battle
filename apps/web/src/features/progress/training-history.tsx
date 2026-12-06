"use client";
import { ActivityRoute } from "@/components/routes/activity-route";
import { AppParagraph, AppText, Section, SectionStack, StatusBadge } from "@/ui/section";
import { TrainingAtlas } from "./training-atlas";
import { useState, type ReactNode } from "react";
import { RecordChart } from "./record-chart";
import {
  accountTimeZone,
  competeNow,
  formatRecordValue,
  personalRecordHistory,
  recordAttemptValue,
  recordChipLabel,
  recordSpecsForSport,
  SPORTS,
  type CompeteState,
} from "@fitness-battle/shared";
export function TrainingHistory({ state, children }: { state: CompeteState; children?: ReactNode }) {
  const displayTz = accountTimeZone(state);
  const [distance, setDistance] = useState("");
  const now=competeNow(state);
  const records = personalRecordHistory(state, now);
  const available = SPORTS.flatMap((s) =>
    recordSpecsForSport(s.id)
      .filter((d) =>
        records.some((r) => r.sport === s.id && r.distanceId === d.id),
      )
      .map((d) => ({ ...d, sport: s.id })),
  );
  const active =
    available.find((d) => `${d.sport}:${d.id}` === distance) ?? available[0];
  const rows = active
    ? records.filter(
        (r) => r.sport === active.sport && r.distanceId === active.id,
      )
    : [];
  const [receipt, setReceipt] = useState<string | null>(null);
  const latest = rows.at(-1),
    inspected = rows.find((r) => r.activityId === receipt) ?? latest;
  return (
    <SectionStack>
      <TrainingAtlas state={state} />
      {children}
      {active && latest && inspected ? (
        <Section title="Personal records" className="record-history">
          <div
            className="record-distance-tabs"
            role="group"
            aria-label="Record distance"
          >
            {available.map((d) => (
              <button
                type="button"
                className="fb-btn-ghost"
                key={`${d.sport}:${d.id}`}
                aria-pressed={active === d}
                onClick={() => {
                  setDistance(`${d.sport}:${d.id}`);
                  setReceipt(null);
                }}
              >
                {recordChipLabel(d.sport, d.label)}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0 10px", flexWrap: "wrap" }}>
            <AppText role="hero" className="record-time">
              {formatRecordValue(recordAttemptValue(inspected), inspected.distanceId, state.units)}
            </AppText>
            <StatusBadge tone={inspected.verified ? "success" : "neutral"}>
              {inspected.source.replaceAll("_", " ")}
              {inspected.verified ? " · GPS recorded" : ""}
            </StatusBadge>
          </div>
          <RecordChart rows={rows} selected={inspected.activityId} now={now} displayTimeZone={displayTz} units={state.units} onSelect={setReceipt} />
          <ActivityRoute units={state.units} key={inspected.activityId} activity={state.activities.find(a => a.id === inspected.activityId)} milestone />
        </Section>
      ) : null}
    </SectionStack>
  );
}

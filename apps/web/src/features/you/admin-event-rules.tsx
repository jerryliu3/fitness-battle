"use client";

import { type SpecialEventConfig } from "@fitness-battle/shared";

type Props = { config: SpecialEventConfig; disabled: boolean; onChange: (config: SpecialEventConfig) => void };

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return <label className="fb-copy">{label}<select className="fb-input" value={value} onChange={e => onChange(e.target.value as T)}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>;
}

function Count({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return <label className="fb-copy">{label}<input className="fb-input" type="number" step={1} min={min} max={max} value={value} onChange={e => onChange(e.target.value === "" ? 0 : Number(e.target.value))} /></label>;
}

export function AdminEventRules({ config, disabled, onChange }: Props) {
  const { grouping: g, match: m, cadence: c, scoring: s } = config;
  const update = (patch: Partial<SpecialEventConfig>) => onChange({ ...config, ...patch });
  return <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "grid", gap: 12 }}>
    <legend>Event rules</legend>
    <div className="admin-split" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
      <Choice<SpecialEventConfig["grouping"]["kind"]> label="Grouping" value={g.kind} options={[["solo", "Individual"], ["crew", "Crew"], ["profile_attr", "Matched squads"]]} onChange={kind => {
        if (kind === g.kind) return;
        update({ grouping: kind === "solo" ? { kind } : kind === "crew" ? { kind, minRoster: 2, maxRoster: 8 } : { kind, attr: "random", targetSquadSize: 2, minSquadSize: 2, leftoverPolicy: "spectate" } });
      }} />
      {g.kind === "crew" && <>
        <Count label="Minimum roster" value={g.minRoster} min={2} max={32} onChange={minRoster => update({ grouping: { ...g, minRoster } })} />
        <Count label="Maximum roster" value={g.maxRoster} min={g.minRoster} max={32} onChange={maxRoster => update({ grouping: { ...g, maxRoster } })} />
      </>}
      {g.kind === "profile_attr" && <>
        <Choice label="Match squads by" value={g.attr} options={[["country_code", "Country"], ["city_slug", "City"], ["gender", "Gender"], ["rank_tier", "Rank tier"], ["random", "Random"], ["partner_pair", "Invited partner"]]} onChange={attr => update({ grouping: { ...g, attr } })} />
        <Count label="Minimum squad size" value={g.minSquadSize} min={2} max={16} onChange={minSquadSize => update({ grouping: { ...g, minSquadSize } })} />
        <Count label="Target squad size" value={g.targetSquadSize} min={g.minSquadSize} max={16} onChange={targetSquadSize => update({ grouping: { ...g, targetSquadSize } })} />
        <Choice label="Unmatched athletes" value={g.leftoverPolicy} options={[["spectate", "Spectate"], ["wildcard", "Wildcard"], ["step_down", "Step down"]]} onChange={leftoverPolicy => update({ grouping: { ...g, leftoverPolicy } })} />
      </>}
      <Choice<SpecialEventConfig["match"]["kind"]> label="Match format" value={m.kind} options={[["single_round", "Single round"], ["survivor_heat", "Survivor heat"], ["knockout_1v1", "1v1 knockout"]]} onChange={kind => {
        if (kind === m.kind) return;
        update({ match: kind === "knockout_1v1" ? { kind, minBracketSize: 2, maxBracketSize: 16 } : kind === "survivor_heat" ? { kind, minHeatSize: 3, targetHeatSize: 8, eliminatePerRound: 1 } : { kind, minHeatSize: 2, targetHeatSize: 8 } });
      }} />
      {m.kind === "knockout_1v1" ? <>
        <Count label="Minimum bracket size" value={m.minBracketSize} min={2} max={64} onChange={minBracketSize => update({ match: { ...m, minBracketSize } })} />
        <Count label="Maximum bracket size" value={m.maxBracketSize} min={m.minBracketSize} max={64} onChange={maxBracketSize => update({ match: { ...m, maxBracketSize } })} />
      </> : <>
        <Count label="Minimum heat size" value={m.minHeatSize} min={2} max={16} onChange={minHeatSize => update({ match: { ...m, minHeatSize } })} />
        <Count label="Target heat size" value={m.targetHeatSize} min={m.minHeatSize} max={16} onChange={targetHeatSize => update({ match: { ...m, targetHeatSize } })} />
        {m.kind === "survivor_heat" && <Count label="Eliminations per round" value={m.eliminatePerRound} min={1} max={m.targetHeatSize - 1} onChange={eliminatePerRound => update({ match: { ...m, eliminatePerRound } })} />}
      </>}
      <Choice label="Round cadence" value={c.unit} options={[["single_week", "Single week"], ["daily", "Daily"], ["weekly", "Weekly"]]} onChange={unit => update({ cadence: { ...c, unit, roundCount: unit === "single_week" ? 1 : c.roundCount } })} />
      {c.unit !== "single_week" && <Count label="Rounds" value={c.roundCount} min={1} max={14} onChange={roundCount => update({ cadence: { ...c, roundCount } })} />}
      <Choice label="Score window" value={c.scoreMode} options={[["round_window", "Reset each round"], ["cumulative", "Cumulative"]]} onChange={scoreMode => update({ cadence: { ...c, scoreMode } })} />
      <Choice<SpecialEventConfig["scoring"]["mode"]> label="Scoring" value={s.mode} options={[["total_volume", "Total volume"], ["relay_handoff", "Relay handoff"]]} onChange={mode => { if (mode !== s.mode) update({ scoring: mode === "total_volume" ? { mode } : { mode, legsPerDay: 1, assignmentMode: "manual", lockPolicy: "full_week", maxLegsPerMember: null } }); }} />
      {s.mode === "relay_handoff" && <>
        <Choice label="Legs per day" value={String(s.legsPerDay)} options={[["1", "1"], ["2", "2"]]} onChange={value => update({ scoring: { ...s, legsPerDay: value === "2" ? 2 : 1 } })} />
        <Choice label="Baton assignment" value={s.assignmentMode} options={[["manual", "Manual"], ["random", "Random"]]} onChange={assignmentMode => update({ scoring: { ...s, assignmentMode } })} />
        <Choice label="Lineup lock" value={s.lockPolicy} options={[["full_week", "Full week"], ["pre_day", "Before each day"]]} onChange={lockPolicy => update({ scoring: { ...s, lockPolicy } })} />
        <label className="fb-copy"><input type="checkbox" checked={s.maxLegsPerMember !== null} onChange={e => update({ scoring: { ...s, maxLegsPerMember: e.target.checked ? 4 : null } })} /> Limit legs per member</label>
        {s.maxLegsPerMember !== null && <Count label="Maximum legs per member" value={s.maxLegsPerMember} min={1} max={14} onChange={maxLegsPerMember => update({ scoring: { ...s, maxLegsPerMember } })} />}
      </>}
      <Choice label="Divisions" value={config.divisionMode} options={[["none", "None"], ["rating_tiers", "Rating tiers"]]} onChange={divisionMode => update({ divisionMode })} />
    </div>
  </fieldset>;
}

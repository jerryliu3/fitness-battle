/** Competition ranking: equal values share a place; the next place is skipped. */
export function competitionPlace(values: readonly number[], value: number): number {
  return 1 + values.filter(other => other > value).length;
}

/** Zero-based average of the positions occupied by a tied group for score settlement. */
export function averageTiePosition(values: readonly number[], value: number): number {
  const ahead = values.filter(other => other > value).length;
  const tied = values.filter(other => other === value).length;
  return ahead + Math.max(0, tied - 1) / 2;
}

/** Sort fresh standings rows and assign tied places in a single pass. */
export function rankCompetitionRows<Row extends { id: string; name: string; value: number }>(rows: Row[]) {
  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  let place = 0;
  return rows.map((row, index) => {
    if (index === 0 || row.value !== rows[index - 1]!.value) place = index + 1;
    return { ...row, place };
  });
}

import {
  APP_TIMEZONE, accountTimeZone, activityRoute, arenaValueDecimals, collapseNights, competitionTrack, competeChartUnit,
  competeVolumeFromTotals, countsForTraining, competeNow, dayKey, maxStepsOnDay, orderedCompetitionReplayEvents, rankCompetitionRows,
  mergeActivities, sportById, startOfZonedDay, weeklyPeriodBounds,
  type CompeteState, type CompetitionReplay, type CompetitionReplaySelection, type HealthPeriodResult, type PeriodResult, type SportId,
} from "@fitness-battle/shared";

type Window = Pick<CompetitionReplaySelection, "periodStart" | "periodEnd">;
export type SportChapter = CompetitionReplaySelection & { id: string; result?: PeriodResult };
type SleepChapter = Window & { id: string; sport: "sleep"; result: HealthPeriodResult };
export type EditionEvent = SportChapter | SleepChapter;
export const chapterName = (event: EditionEvent) => event.sport === "sleep" ? "Sleep" : sportById(event.sport).name;
export type Point = [number, number];
export type Story = "Together" | "Field Chronicle" | "Finish Spread" | "Podium";

function postWindowThrough(end: number) {
  const { startsAt, endsAt } = weeklyPeriodBounds(new Date(end - 1));
  return { periodStart: startsAt.toISOString(), periodEnd: endsAt.toISOString() };
}

export const previousPostWindow = (state: CompeteState) =>
  postWindowThrough(weeklyPeriodBounds(competeNow(state)).startsAt.getTime());

export function latestSleepEdition(state: CompeteState) {
  const { periodEnd } = previousPostWindow(state);
  return state.healthResults.find(row => row.metric === "sleep" && Date.parse(row.periodEnd) === Date.parse(periodEnd));
}

export function postEdition(state: CompeteState, results: readonly PeriodResult[], nonRaceWeek?: Window | null) {
  const bounds = results[0] ? postWindowThrough(Date.parse(results[0].periodEnd)) : nonRaceWeek ?? previousPostWindow(state);
  const editionEnd = Date.parse(bounds.periodEnd);
  const chapters = new Map<SportId, SportChapter>();
  for (const result of [...results, ...state.periodResults]) {
    if (Date.parse(result.periodEnd) !== editionEnd) continue;
    const { sport, track, periodStart, periodEnd } = result;
    const published = chapters.get(sport);
    if (!published || (published.track !== track && track === competitionTrack(sport))) {
      chapters.set(sport, { id: sport, sport, track, periodStart, periodEnd, result });
    }
  }
  for (const { sport, waveStart, weekEnd } of state.enrollments) {
    if (Date.parse(weekEnd) === editionEnd && !chapters.has(sport)) {
      chapters.set(sport, { id: sport, sport, track: competitionTrack(sport), periodStart: waveStart, periodEnd: weekEnd });
    }
  }
  const events: EditionEvent[] = [...chapters.values()];
  const sleep = state.healthResults.find(row => row.metric === "sleep" && Date.parse(row.periodEnd) === Date.parse(bounds.periodEnd));
  if (sleep) events.push({ ...sleep, result: sleep, sport: "sleep" });
  events.sort((a, b) => Number(b.sport === state.primary) - Number(a.sport === state.primary));
  return { ...bounds, events };
}

function editionDays(window: Window, timeZone: string) {
  const end = Date.parse(window.periodEnd);
  const days: { date: string; short: string; label: string; start: number; end: number }[] = [];
  const first = Date.parse(window.periodStart);
  if (!Number.isFinite(first) || !Number.isFinite(end) || first >= end) return days;
  for (let start = startOfZonedDay(new Date(first), timeZone); start.getTime() < end; ) {
    // A point 36 hours after local midnight falls in the next local day, including DST changes.
    const next = startOfZonedDay(new Date(start.getTime() + 36 * 3600000), timeZone);
    if (!(next.getTime() > start.getTime())) break;
    const format = (weekday: "short" | "long") => start.toLocaleDateString(undefined, { weekday, timeZone });
    days.push({ date: dayKey(start, timeZone), short: format("short"), label: format("long"), start: start.getTime(), end: Math.min(end, next.getTime()) });
    start = next;
  }
  return days;
}

/** Union overlapping moving-time windows so simultaneous devices or sports cannot double-count minutes. */
export function postTraining(state: CompeteState, window: Window) {
  const start = Date.parse(window.periodStart), end = Date.parse(window.periodEnd);
  const sessions = mergeActivities([], state.activities.filter(activity =>
    countsForTraining(activity) &&
    Number.isFinite(activity.movingSec) && activity.movingSec >= 0 &&
    Date.parse(activity.startedAt) < end && (Date.parse(activity.startedAt) >= start ||
      Date.parse(activity.startedAt) + activity.movingSec * 1000 > start),
  )).filter(countsForTraining).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const days = editionDays(window, accountTimeZone(state));
  const slices = days.map(day => {
    let coveredThrough = Math.max(start, day.start);
    const covered: number[] = [];
    for (const session of sessions) {
      const from = Date.parse(session.startedAt);
      const until = Math.min(day.end, from + session.movingSec * 1000);
      const added = until - Math.max(from, coveredThrough);
      if (added > 0) { covered.push(added / 1000); coveredThrough = until; }
    }
    return covered;
  });
  let elapsed = 0;
  const sessionMinutes = slices.map(day => day.map(value => {
    const before = Math.round(elapsed / 60);
    elapsed += value;
    return Math.round(elapsed / 60) - before;
  }).filter(value => value > 0));
  const workouts = sessions.filter(session => session.movingSec > 0 &&
    Date.parse(session.startedAt) + session.movingSec * 1000 > start);
  const stepDays = editionDays(window, APP_TIMEZONE).map(day => ({
    ...day, steps: maxStepsOnDay(state.dailyHealth, day.date),
  })).filter(day => day.steps > 0);
  return {
    sessions, stepDays, days: days.map((day, i) => ({ ...day, seconds: slices[i]!.reduce((sum, value) => sum + value, 0), minutes: sessionMinutes[i]!.reduce((sum, value) => sum + value, 0), groups: sessionMinutes[i]! })),
    seconds: elapsed, minutes: Math.round(elapsed / 60), sessionCount: workouts.length,
    activeDays: slices.filter(day => day.length > 0).length,
    longest: Math.round(Math.max(0, ...workouts.map(session => session.movingSec)) / 60),
  };
}

export function irisPairs(minutes: readonly number[], limit = 240) {
  const total = minutes.reduce((sum, value) => sum + value, 0);
  if (total <= limit) return [...minutes];
  const counts = minutes.map(value => Number(value > 0));
  for (let remaining = limit - counts.reduce((sum, value) => sum + value, 0); remaining > 0; remaining--) {
    const next = minutes.reduce((best, value, i) =>
      value * limit / total - counts[i]! > minutes[best]! * limit / total - counts[best]! ? i : best, 0);
    counts[next]!++;
  }
  return counts;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const svgPath = (points: readonly Point[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");

/** Fit without distorting, preserving route order and open endpoints. */
export function fitLine(raw: readonly Point[], width: number, height: number): Point[] {
  let x = 0;
  const points: Point[] = raw.map(([lon, lat], index) => {
    if (index) x += ((lon - raw[index - 1]![0] + 540) % 360 - 180) * Math.cos(raw[0]![1] * Math.PI / 180);
    return [x, -lat];
  });
  const bounds = points.reduce(([left, top, right, bottom], [x, y]) =>
    [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const [left, top, right, bottom] = bounds as [number, number, number, number];
  const fit = Math.min(width / (right - left || 1e-12), height / (bottom - top || 1e-12));
  return points.map(([x, y]) => [(x - (left + right) / 2) * fit, (y - (top + bottom) / 2) * fit]);
}

export function lineDistances(points: readonly Point[]) {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i]!, [px, py] = points[i - 1]!;
    distances.push(distances[i - 1]! + Math.hypot(x - px, y - py));
  }
  return distances;
}

export function linePosition(points: readonly Point[], distances: readonly number[], fraction: number) {
  const distance = fraction * distances.at(-1)!;
  let lo = 0, hi = distances.length - 1;
  while (lo + 1 < hi) {
    const middle = (lo + hi) >>> 1;
    if (distances[middle]! > distance) hi = middle;
    else lo = middle;
  }
  const a = points[lo]!, b = points[hi]!;
  const t = (distance - distances[lo]!) / (distances[hi]! - distances[lo]! || 1);
  const position: Point = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return { position, segment: lo, slope: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

function simplify(points: Point[]) {
  // Subpixel jitter removal in display coordinates. Both endpoints are pinned.
  const kept = [points[0]!];
  for (const point of points.slice(1, -1)) {
    const prev = kept.at(-1)!;
    if (Math.hypot(point[0] - prev[0], point[1] - prev[1]) >= 0.65) kept.push(point);
  }
  kept.push(points.at(-1)!);
  return kept;
}

export function coverPaths(training: ReturnType<typeof postTraining>, editionKey: string) {
  const routes: { points: Point[]; gps: boolean }[] = [];
  const motifs = new Map<string, { measure: string; magnitude: number }>();
  for (const session of training.sessions) {
    const magnitude = session.movingSec || (Number.isFinite(session.distanceM) ? session.distanceM : 0);
    const points = activityRoute(session);
    if (points) {
      if (routes.length < 5) routes.push({ points: simplify(fitLine(points, 141, 112)), gps: true });
    } else if (magnitude > 0) {
      const measure = `${session.sport}:${session.movingSec > 0 ? "time" : "distance"}`;
      const key = `${measure}:${dayKey(new Date(session.startedAt))}`;
      motifs.set(key, { measure, magnitude: (motifs.get(key)?.magnitude ?? 0) + magnitude });
    }
  }
  for (const day of training.stepDays) {
    if (!motifs.has(`walking:time:${day.date}`) && !motifs.has(`walking:distance:${day.date}`)) {
      motifs.set(`steps:${day.date}`, { measure: "steps", magnitude: day.steps });
    }
  }
  const maximum = new Map<string, number>();
  for (const { measure, magnitude } of motifs.values()) maximum.set(measure, Math.max(magnitude, maximum.get(measure) ?? 0));
  const entries = [...motifs].sort(([a], [b]) => a.localeCompare(b));
  const motifCount = Math.min(entries.length, routes.length ? 3 : 6);
  for (let i = 0; i < motifCount; i++) {
    const [key, { measure, magnitude }] = entries[Math.floor(i * entries.length / motifCount)]!;
    const seed = [...`${editionKey}:${key}`].reduce((acc, char) => (Math.imul(acc, 31) + char.charCodeAt(0)) >>> 0, 0);
    const reach = 95 + 50 * Math.sqrt(magnitude / maximum.get(measure)!);
    const points: Point[] = Array.from({ length: 85 }, (_, j) => {
      const t = j / 84;
      const angle = -0.94 + 1.82 * t;
      const radius = 15 + Math.sin(Math.PI * t) ** 0.8 * (reach - 18 + 8 * Math.sin(t * (3 + seed % 4) * Math.PI));
      return [Math.cos(angle) * radius, Math.sin(angle) * radius * (0.78 + seed % 21 / 100)];
    });
    routes.push({ points, gps: false });
  }
  const arranged = routes.map(({ points, gps }, i) => {
    const angle = i * Math.PI * 2 / routes.length - 0.7;
    const anchor = gps ? points[0]! : [0, 0];
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const positioned = points.map(([x, y]): Point => {
      const xx = x - anchor[0]!;
      const yy = y - anchor[1]!;
      return [150 + xx * cosine - yy * sine, 150 + xx * sine + yy * cosine];
    });
    return { gps, points: positioned };
  });
  const radius = arranged.reduce((max, route) => route.points.reduce((previous, [x, y]) =>
    Math.max(previous, Math.hypot(x - 150, y - 150)), max), 148);
  return arranged.map(({ points, gps }) => {
    const display = points.map(([x, y]): Point => [150 + (x - 150) * 148 / radius, 150 + (y - 150) * 148 / radius]);
    return { gps, points: display, distances: lineDistances(display), path: svgPath(display) };
  });
}

export function postField(state: CompeteState, event: SportChapter, replay: CompetitionReplay | null, hiddenIds: readonly string[], debug: boolean) {
  const timeZone = accountTimeZone(state);
  const days = editionDays(event, timeZone);
  const unit = competeChartUnit(event.sport, state.units);
  const format = (value: number) => {
    const inMinutes = unit === "hrs";
    const displayValue = inMinutes ? value * 60 : value;
    const decimals = inMinutes ? 1 : arenaValueDecimals(unit);
    const minimum = 10 ** -decimals;
    const formatted = displayValue > 0 && displayValue < minimum / 2
      ? `<${minimum.toLocaleString()}` : displayValue.toLocaleString(undefined, { maximumFractionDigits: decimals });
    return `${formatted} ${inMinutes ? "min" : unit}`;
  };
  const athletes = replay?.athletes.filter(athlete => debug || !athlete.synthetic) ?? [];
  const hidden = new Set(hiddenIds);
  const matchingReplay = replay && replay.sport === event.sport && replay.track === event.track &&
    Date.parse(replay.periodStart) === Date.parse(event.periodStart) &&
    Date.parse(replay.periodEnd) === Date.parse(event.periodEnd)
    ? replay : null;
  const rawKey = unit === "steps" ? "effort" : unit === "hrs" ? "movingSec" : "distanceM";
  const divisor = unit === "mi" ? 1609.344 : unit === "km" ? 1000 : unit === "hrs" ? 3600 : 1;
  const totals = new Map<string, number>();
  const events = matchingReplay ? orderedCompetitionReplayEvents({
    ...matchingReplay, athletes, events: matchingReplay.events.filter(entry => debug || !entry.simulated),
  }) : [];
  let cursor = 0;
  const contributions: Map<string, number>[] = [];
  const history = days.map(day => {
    const daily = new Map<string, number>();
    for (; cursor < events.length && Date.parse(events[cursor]!.at) < day.end; cursor++) {
      const { athleteId, [rawKey]: amount } = events[cursor]!;
      totals.set(athleteId, (totals.get(athleteId) ?? 0) + amount);
      if (!hidden.has(athleteId)) daily.set(athleteId, (daily.get(athleteId) ?? 0) + amount);
    }
    contributions.push(new Map([...daily].map(([id, amount]) => [id, amount / divisor])));
    // Rank in source units so display conversions cannot break ties.
    return rankCompetitionRows(athletes.map(athlete => ({ ...athlete, value: totals.get(athlete.id) ?? 0 })))
      .filter(row => row.value > 0 && !hidden.has(row.id))
      .map(row => ({ ...row, value: row.value / divisor }));
  });
  const final = history.at(-1) ?? [];
  const result = event.result;
  const score = result && competeVolumeFromTotals(event.sport, result, state.units);
  const personalValue = score != null && Number.isFinite(score) && score >= 0 ? score : null;
  const personal = final.find(row => row.you);
  const you = athletes.find(athlete => athlete.you);
  const reportedZero = matchingReplay?.scope === "field" &&
    events.some(entry => entry.athleteId === you?.id && !entry.simulated && entry[rawKey] === 0);
  const recorded = result && personalValue != null && (personalValue > 0 || result.movingSec > 0 || result.distanceM > 0 || reportedZero);
  const place = recorded && personalValue != null && personalValue > 0 && result.place > 0 ? result.place : null;
  const evidenceMatches = personal && personalValue === personal.value && place === personal.place;
  const fieldTotal = final.reduce((sum, row) => sum + totals.get(row.id)!, 0) / divisor;
  const complete = matchingReplay?.scope === "field" && Date.parse(matchingReplay.through) >= Date.parse(event.periodEnd);
  const finalCanBeShown = complete && result && (personal ? evidenceMatches : personalValue === 0);
  const podium = finalCanBeShown ? final.filter(row => row.place <= 3) : [];
  const ranks = history.flatMap(rows => rows.filter(row => row.you).map(row => row.place));
  const gain = ranks.length >= 2 ? ranks[0]! - ranks.at(-1)! : 0;
  const close = evidenceMatches && final.some(row => !row.you && Math.abs(row.value - personal.value) / Math.max(row.value, personal.value) <= 0.05);
  const stories: Story[] = ["Together"];
  if (complete && evidenceMatches && ranks.length >= 2 && final.length > 1) stories.push("Field Chronicle");
  if (finalCanBeShown && final.length > 1) stories.push("Finish Spread");
  if (podium.length) stories.push("Podium");
  const defaultStory: Story = evidenceMatches && place === 1 && stories.includes("Podium") ? "Podium"
    : personal && final.at(-1)?.value === personal.value ? "Together"
    : gain > 0 && stories.includes("Field Chronicle") ? "Field Chronicle"
    : close && stories.includes("Finish Spread") ? "Finish Spread"
    : evidenceMatches && place != null && place <= 3 && place < final.length && stories.includes("Podium") ? "Podium"
    : "Together";
  return { days, final, history, contributions, podium, stories, defaultStory, gain, format, fieldTotal, unit,
    place, personalValue: recorded ? personalValue : null, replayAvailable: events.some(entry => entry[rawKey] > 0 && !hidden.has(entry.athleteId)),
    fieldAvailable: complete, fieldSize: result?.fieldSize,
  };
}

/** A sleep contest uses a nonadditive score and the settlement owns the final result. */
export function postSleep(state: CompeteState, event: SleepChapter) {
  const nights = collapseNights(state.sleepNights);
  const days = editionDays(event, APP_TIMEZONE).map(day => ({
    ...day, score: nights.find(night => night.day === day.date)?.score ?? null,
  }));
  const score = event.result.score > 0 || days.some(day => day.score !== null) ? event.result.score : null;
  return { days, score, fieldSize: event.result.fieldSize, place: score !== null ? event.result.place : null };
}

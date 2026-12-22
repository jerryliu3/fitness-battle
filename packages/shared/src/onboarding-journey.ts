import { onboardingDefaultPortraits } from "./onboarding-default-portraits";
import { VITALS_LAB_METRICS, type VitalsLabMetricDisplay } from "./vitals-lab-body";
import { crewWeekRelay, type CrewWeekRelayInput } from "./compete/crew-relay";
import { rankForElo } from "./compete/ranks";
import { freshState } from "./compete/engine";
import {
  formatRecordValue,
  personalRecordHistory,
  recordAttemptValue,
  recordChipLabel,
  recordSpecFor,
} from "./compete/progress";
import { activityFromSample } from "./fitness/samples";
import { SPORTS, SPORT_IDS, type Activity, type ProviderId, type SportId, type UnitSystem } from "./compete/sports";
import type { ActivitySample } from "./types";
import { athleteCardModelForPeer, type AthleteCardHighlightItem, type AthleteCardModel } from "./athlete-card";
import { athleteLocationLine, COUNTRY_OPTIONS } from "./countries";
import { parsePortrait, type Portrait } from "./portraits";
import { type RankSymbolId } from "./rank-symbols";
import { buildSportingWorldModel, sportingWorldEventCity, type SportingWorldModel } from "./sporting-world";
import { APP_TIMEZONE, formatAppDateTime, weeklyPeriodBounds } from "./period";

export const ONBOARDING_PORTRAITS = {
  alex: "https://randomuser.me/api/portraits/men/32.jpg",
  maya: "https://randomuser.me/api/portraits/women/65.jpg",
} as const;

export const ONBOARDING_SPORT_TILES = {
  running: { emoji: "🏃‍♂️", background: "#FCE4DA", mirror: true },
  cycling: { emoji: "🚴‍♀️", background: "#DDEFF3", mirror: true },
  walking: { emoji: "🚶‍♀️", background: "#E5F1DC", mirror: true },
  strength: { emoji: "🏋️‍♂️", background: "#FFF0BE", mirror: false },
};

export const GUEST_INTRO_DRAFT_KEY = "overtaek-guest-intro-draft-v1";
export const GUEST_SIGNUP_PENDING_KEY = "overtaek-guest-signup-email-v1";
export const GUEST_OAUTH_SIGNUP_PENDING = "__oauth_signup_pending__";

export const ONBOARDING_STEPS = ["sport", "rhythm", "look", "overtake", "account"] as const;
export type OnboardingStep = typeof ONBOARDING_STEPS[number];

export const ONBOARDING_SETUP_STEPS = ["studio", "wearables", "calibration", "records", "ticket"] as const;
export type OnboardingSetupStep = typeof ONBOARDING_SETUP_STEPS[number];

export const ONBOARDING_HORIZON_COPY = {
  title: "Train with the world.\nFrom anywhere.",
  subtitle: "Choose a virtual event. Your workouts count toward it wherever you train.",
  cta: "Explore events",
  signIn: "I already have an account",
} as const;

export const ONBOARDING_DISCOVERY_COPY = {
  title: "Pick your sports",
  subtitle: "Join one or more this week — host cities rotate every Monday.",
  rulesPrefix: "Learn how ",
  rulesLink: "virtual events",
  rulesSuffix: " work",
  rulesTitle: "How weekly virtual events work",
  rulesItems: [
    {
      title: "Virtual, from anywhere",
      body: "No travel or live GPS tracking required. Any qualifying workout counts wherever you train.",
    },
    {
      title: "Weekly Eastern window",
      body: "Events run Monday to Monday (America/New_York). Entries confirm once you sign in.",
    },
    {
      title: "Qualifying workouts",
      body: "Running and cycling score distance; Steps counts daily tracker steps; Strength scores session time.",
    },
    {
      title: "Public results, private routes",
      body: "Your athlete alias, sport, and weekly standing are visible in your group. Raw routes stay private.",
    },
  ],
} as const;

export function toggleOnboardingEventSelection(selected: readonly SportId[], sport: SportId): SportId[] {
  return selected.includes(sport)
    ? selected.filter((item) => item !== sport)
    : [...selected, sport];
}

export function onboardingDiscoveryJoinLabel(selectedCount: number): string {
  if (selectedCount <= 0) return "Choose an event";
  return selectedCount === 1 ? "Join 1 event" : `Join ${selectedCount} events`;
}

/** Wrap a continuous horizontal carousel scroll offset to the 0-based leftmost item index. */
export function onboardingCarouselCircularIndex(offsetPx: number, stepSpan: number, count: number): number {
  if (!Number.isFinite(offsetPx) || !Number.isFinite(stepSpan) || stepSpan <= 0 || count <= 0) return 0;
  const raw = Math.round(offsetPx / stepSpan);
  return ((raw % count) + count) % count;
}

export const ONBOARDING_TITLES: Record<OnboardingStep, string> = {
  sport: "What moves you?",
  rhythm: "Your weekly target",
  look: "Set your race look",
  overtake: "Make training fun.",
  account: "Make it official.",
};

export const ONBOARDING_RHYTHM_SUBTITLE = "Set your weekly workout goal to build your profile.";

export const ONBOARDING_SETUP_TITLES = [
  "Finish customizing",
  "Connect your tracker",
  "Calibrating...",
  "Review personal records",
  "Your first event",
] as const;

export const ONBOARDING_RHYTHMS = [
  { id: "casual", label: "1–2 sessions / week", sub: "Casual · Building consistency", score: 850, design: "beginner" as RankSymbolId, recommended: false },
  { id: "regular", label: "3–4 sessions / week", sub: "Regular · Steady weekly climb", score: 1250, design: "rookie" as RankSymbolId, recommended: true },
  { id: "dedicated", label: "5–6 sessions / week", sub: "Dedicated · Race-block volume", score: 2500, design: "active" as RankSymbolId, recommended: false },
  { id: "peak", label: "7+ sessions / week", sub: "High-output · Peak training", score: 3750, design: "challenger" as RankSymbolId, recommended: false },
] as const;

export type OnboardingRhythmId = typeof ONBOARDING_RHYTHMS[number]["id"];
export const ONBOARDING_OVERTAKE_BONUS = 45;

export interface OnboardingLookPreset {
  id: string;
  label: string;
  portrait: Portrait;
}

export const ONBOARDING_LOOK_PRESETS: readonly OnboardingLookPreset[] = [
  { id: "runner", label: "Cap", portrait: { face: 0, tone: 2, activity: 0, color: 0 } },
  { id: "cyclist", label: "Helmet", portrait: { face: 1, tone: 1, activity: 1, color: 1 } },
  { id: "steps", label: "Crew", portrait: { face: 0, tone: 3, activity: 4, color: 2 } },
  { id: "strength", label: "Audio", portrait: { face: 1, tone: 4, activity: 3, color: 3 } },
  { id: "night", label: "Jacket", portrait: { face: 0, tone: 5, activity: 2, color: 4 } },
];

export type GuestIntroDraft = {
  sport?: SportId;
  selectedSports?: SportId[];
  rhythm?: OnboardingRhythmId;
  lookId?: string;
  portrait?: Portrait;
  overtookAlex?: boolean;
  name: string;
  city: string;
  countryCode: string;
  introCompleted?: boolean;
  photo?: string;
};

export const EMPTY_GUEST_INTRO: GuestIntroDraft = {
  sport: "running",
  selectedSports: [],
  rhythm: "regular",
  lookId: "runner",
  overtookAlex: false,
  name: "",
  city: "",
  countryCode: "",
};

export const ONBOARDING_SPORT_EMOJI_SCALE = 4.5 * 0.7 * 0.8 * 0.925;

export function isGuestPhoto(value: unknown): value is string {
  return typeof value === "string" && value.length <= 1_500_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

const RHYTHM_IDS = new Set<string>(ONBOARDING_RHYTHMS.map((r) => r.id));
const LOOK_IDS = new Set<string>(ONBOARDING_LOOK_PRESETS.map((p) => p.id));

/** Device-local profile preparation. Never carries competition facts or permissions. */
export function parseGuestIntroDraft(raw: string | null): GuestIntroDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const draft = value as Partial<GuestIntroDraft>;
    if (draft.sport !== undefined && !SPORT_IDS.includes(draft.sport as SportId)) return null;
    const selectedSports = Array.isArray(draft.selectedSports)
      ? Array.from(new Set(draft.selectedSports.filter((s): s is SportId => SPORT_IDS.includes(s as SportId))))
      : undefined;
    const portrait = parsePortrait(draft.portrait);
    return {
      ...(SPORT_IDS.includes(draft.sport as SportId) ? { sport: draft.sport as SportId } : {}),
      ...(selectedSports !== undefined ? { selectedSports } : {}),
      ...(typeof draft.rhythm === "string" && RHYTHM_IDS.has(draft.rhythm) ? { rhythm: draft.rhythm as OnboardingRhythmId } : {}),
      ...(typeof draft.lookId === "string" && LOOK_IDS.has(draft.lookId) ? { lookId: draft.lookId } : {}),
      ...(portrait ? { portrait } : {}),
      ...(draft.overtookAlex === true ? { overtookAlex: true } : {}),
      name: typeof draft.name === "string" ? draft.name.slice(0, 80) : "",
      ...(isGuestPhoto(draft.photo) ? { photo: draft.photo } : {}),
      city: typeof draft.city === "string" ? draft.city.slice(0, 80) : "",
      ...(draft.introCompleted === true ? { introCompleted: true } : {}),
      countryCode: typeof draft.countryCode === "string" && /^[A-Z]{2}$/.test(draft.countryCode) ? draft.countryCode : "",
    };
  } catch { return null; }
}

export function guestIntroForAccount(draft: GuestIntroDraft | null, pendingEmail: string | null, email?: string | null) {
  return draft && email && pendingEmail?.trim().toLowerCase() === email.trim().toLowerCase() ? draft : null;
}

export function hasCompletedOnboardingIntro(draft: GuestIntroDraft | null, pendingEmail: string | null, email?: string | null) {
  return Boolean(draft?.introCompleted && guestIntroForAccount(draft, pendingEmail, email));
}

export function onboardingPortrait(draft: GuestIntroDraft): string {
  return draft.photo ?? onboardingDefaultPortraits[draft.sport ?? "running"];
}

export function onboardingRhythmScore(rhythm?: OnboardingRhythmId | null): number {
  const match = ONBOARDING_RHYTHMS.find((item) => item.id === rhythm) ?? ONBOARDING_RHYTHMS[1];
  return match.score;
}

export function onboardingRhythmDesign(rhythm?: OnboardingRhythmId | null): RankSymbolId {
  const match = ONBOARDING_RHYTHMS.find((item) => item.id === rhythm) ?? ONBOARDING_RHYTHMS[1];
  return match.design;
}

export function onboardingPreviewScore(rhythm?: OnboardingRhythmId | null, overtookAlex?: boolean): number {
  return onboardingRhythmScore(rhythm) + (overtookAlex ? ONBOARDING_OVERTAKE_BONUS : 0);
}

export function onboardingAthleteCard(
  draft: GuestIntroDraft,
  options?: { previewScore?: number | null; overtakes?: number; rank?: string | null; blank?: boolean; design?: RankSymbolId },
): AthleteCardModel {
  if (options?.blank) {
    return {
      ...athleteCardModelForPeer({
        name: "",
        city: "",
        avatarUrl: null,
        sport: draft.sport ? SPORTS.find(s => s.id === draft.sport)!.name : undefined,
        score: null,
        overtakes: 0,
      }),
      initials: "",
      rank: null,
      ...(options.design ? { design: options.design } : {}),
      records: [],
      personalBests: [],
      lifetime: { distance: "—", activities: "—", time: "—" },
      countryCode: null,
      location: "",
    };
  }
  const score = options?.previewScore === undefined ? null : options.previewScore;
  const rank = options?.rank !== undefined
    ? options.rank
    : score !== null
      ? rankForElo(score).name
      : null;
  return {
    ...athleteCardModelForPeer({
      name: draft.name.trim() || "Athlete",
      city: draft.city,
      avatarUrl: onboardingPortrait(draft),
      sport: draft.sport ? SPORTS.find(s => s.id === draft.sport)!.name : undefined,
      score,
      overtakes: options?.overtakes ?? (draft.overtookAlex ? 1 : 0),
    }),
    rank,
    personalBests: [],
    lifetime: { distance: "—", activities: "—", time: "—" },
    countryCode: draft.countryCode || null,
    location: athleteLocationLine(draft.city, draft.countryCode || null),
  };
}

const KNOWN_COUNTRY_CODES = new Set(COUNTRY_OPTIONS.map((c) => c.code));
const IMPERIAL_COUNTRY_CODES = new Set(["US", "LR", "MM"]);

/** Resolve a supported country code and unit system from device/browser locale hints. */
export function onboardingCountryAndUnitsFromLocale(input?: {
  regionCode?: string | null;
  measurementSystem?: string | null;
  languageTag?: string | null;
}): { countryCode: string; units: UnitSystem } {
  const rawRegion = input?.regionCode?.trim().toUpperCase();
  const tagMatch = input?.languageTag?.match(/[-_]([A-Za-z]{2})\b/);
  const tagRegion = tagMatch?.[1]?.toUpperCase();
  const candidate = (rawRegion && KNOWN_COUNTRY_CODES.has(rawRegion) ? rawRegion : null)
    ?? (tagRegion && KNOWN_COUNTRY_CODES.has(tagRegion) ? tagRegion : null)
    ?? "US";
  const system = input?.measurementSystem?.toLowerCase();
  const units: UnitSystem = system === "us"
    ? "us"
    : system === "metric" || system === "uk"
      ? "metric"
      : IMPERIAL_COUNTRY_CODES.has(candidate)
        ? "us"
        : "metric";
  return { countryCode: candidate, units };
}

/** Current ISO-style competition week number (1–53) in Eastern time. */
export function currentWeekNumber(now: Date = new Date()): number {
  const { startsAt } = weeklyPeriodBounds(now);
  const thursday = new Date(startsAt.getTime() + 3 * 86_400_000);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  return Math.max(1, Math.ceil((((thursday.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7));
}

/** Real weekly host city & pin metadata for Screen 1 globe selection. */
export function onboardingWorldCircuitForSport(sport: SportId, now: Date = new Date()) {
  const dummy = freshState(now);
  const city = sportingWorldEventCity(dummy, sport, now);
  const bounds = weeklyPeriodBounds(now);
  const msLeft = Math.max(0, bounds.endsAt.getTime() - now.getTime());
  const daysLeft = Math.floor(msLeft / 86_400_000);
  const hoursLeft = Math.floor((msLeft % 86_400_000) / 3_600_000);
  const minutesLeft = Math.floor((msLeft % 3_600_000) / 60_000);
  const timeLeftLabel =
    daysLeft >= 1
      ? `${daysLeft}d ${hoursLeft}h left`
      : hoursLeft >= 1
        ? `${hoursLeft}h ${minutesLeft}m left`
        : `${Math.max(1, minutesLeft)}m left`;
  return {
    ...city,
    sportName: SPORTS.find((item) => item.id === sport)?.name ?? "Running",
    timeLeftLabel,
  };
}

export function onboardingAccountSubtitle(selectedCount: number): string {
  return selectedCount <= 1
    ? "Sign in to save your card and confirm your selected event."
    : `Sign in to save your card and confirm your ${selectedCount} selected events.`;
}

export function onboardingAccountRecap(
  selectedSports: readonly SportId[],
  fallbackSport: SportId,
  now: Date = new Date(),
) {
  const rawList = selectedSports.length > 0 ? selectedSports : [fallbackSport];
  const uniqueSports = rawList.filter((sport, idx) => rawList.indexOf(sport) === idx);
  const events = uniqueSports.map((sport) => {
    const circuit = onboardingWorldCircuitForSport(sport, now);
    return {
      sport,
      sportName: circuit.sportName,
      city: circuit.shortLabel,
      location: circuit.location,
    };
  });
  const firstCircuit = onboardingWorldCircuitForSport(uniqueSports[0] ?? fallbackSport, now);
  const waveStart = new Date(now);
  if (waveStart.getHours() >= 6) {
    waveStart.setDate(waveStart.getDate() + 1);
  }
  const waveEnd = new Date(weeklyPeriodBounds(waveStart, APP_TIMEZONE).endsAt.getTime() - 1);
  const dateFmt: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: APP_TIMEZONE };
  const windowLabel = `${waveStart.toLocaleDateString("en-US", dateFmt)} – ${waveEnd.toLocaleDateString("en-US", dateFmt)}`;
  return {
    count: events.length,
    events,
    timeLeftLabel: firstCircuit.timeLeftLabel,
    windowLabel,
  };
}

/** SportingWorldModel scoped to the 4 primary onboarding sports for Screen 1's globe. */
export function onboardingWorldModel(
  selectedSport: SportId,
  now: Date = new Date(),
  selectedSports: readonly SportId[] = [],
): SportingWorldModel {
  const base = freshState(now);
  const model = buildSportingWorldModel({ ...base, primary: selectedSport }, now);
  const selectedSet = new Set(selectedSports);
  const pins = model.pins
    .filter((pin) => SPORT_IDS.includes(pin.sport as SportId))
    .map((pin) => ({
      ...pin,
      registered: selectedSet.has(pin.sport as SportId),
    }));
  const selectedPin = pins.find((pin) => pin.sport === selectedSport) ?? pins[0];
  return {
    ...model,
    focusSport: selectedSport,
    pins,
    defaultSelectedId: selectedPin?.id ?? model.defaultSelectedId,
  };
}

const HORIZON_SHOWCASE_CITIES: ReadonlyArray<{
  id: string;
  shortLabel: string;
  location: string;
  sport: SportId;
  coordinate: [number, number];
}> = [
  { id: "honolulu", shortLabel: "Honolulu", location: "Honolulu, USA", sport: "cycling", coordinate: [-157.8583, 21.3069] },
  { id: "vancouver", shortLabel: "Vancouver", location: "Vancouver, Canada", sport: "running", coordinate: [-123.1207, 49.2827] },
  { id: "denver", shortLabel: "Denver", location: "Denver, USA", sport: "cycling", coordinate: [-104.9903, 39.7392] },
  { id: "mexico-city", shortLabel: "Mexico City", location: "Mexico City, Mexico", sport: "strength", coordinate: [-99.1332, 19.4326] },
  { id: "miami", shortLabel: "Miami", location: "Miami, USA", sport: "running", coordinate: [-80.1918, 25.7617] },
  { id: "sao-paulo", shortLabel: "São Paulo", location: "São Paulo, Brazil", sport: "running", coordinate: [-46.6333, -23.5505] },
  { id: "rio", shortLabel: "Rio", location: "Rio de Janeiro, Brazil", sport: "cycling", coordinate: [-43.1729, -22.9068] },
  { id: "lisbon", shortLabel: "Lisbon", location: "Lisbon, Portugal", sport: "running", coordinate: [-9.1393, 38.7223] },
  { id: "london", shortLabel: "London", location: "London, UK", sport: "running", coordinate: [-0.1276, 51.5072] },
  { id: "paris", shortLabel: "Paris", location: "Paris, France", sport: "walking", coordinate: [2.3522, 48.8566] },
  { id: "berlin", shortLabel: "Berlin", location: "Berlin, Germany", sport: "cycling", coordinate: [13.405, 52.52] },
  { id: "cape-town", shortLabel: "Cape Town", location: "Cape Town, South Africa", sport: "walking", coordinate: [18.4241, -33.9249] },
  { id: "cairo", shortLabel: "Cairo", location: "Cairo, Egypt", sport: "strength", coordinate: [31.2357, 30.0444] },
  { id: "nairobi", shortLabel: "Nairobi", location: "Nairobi, Kenya", sport: "running", coordinate: [36.8219, -1.2921] },
  { id: "dubai", shortLabel: "Dubai", location: "Dubai, UAE", sport: "cycling", coordinate: [55.2708, 25.2048] },
  { id: "mumbai", shortLabel: "Mumbai", location: "Mumbai, India", sport: "running", coordinate: [72.8777, 19.076] },
  { id: "bangkok", shortLabel: "Bangkok", location: "Bangkok, Thailand", sport: "walking", coordinate: [100.5018, 13.7563] },
  { id: "singapore", shortLabel: "Singapore", location: "Singapore", sport: "running", coordinate: [103.8198, 1.3521] },
  { id: "seoul", shortLabel: "Seoul", location: "Seoul, South Korea", sport: "running", coordinate: [126.978, 37.5665] },
  { id: "tokyo", shortLabel: "Tokyo", location: "Tokyo, Japan", sport: "strength", coordinate: [139.6503, 35.6762] },
  { id: "sydney", shortLabel: "Sydney", location: "Sydney, Australia", sport: "cycling", coordinate: [151.2093, -33.8688] },
  { id: "auckland", shortLabel: "Auckland", location: "Auckland, New Zealand", sport: "walking", coordinate: [174.7633, -36.8485] },
];

/** Ambient globe model for Screen 0 combining live weekly events with worldwide showcase pins. */
export function onboardingHorizonWorldModel(realModel: SportingWorldModel): SportingWorldModel {
  const existingCities = new Set(realModel.pins.map((p) => p.shortLabel.toLowerCase()));
  const extraPins = HORIZON_SHOWCASE_CITIES
    .filter((hub) => !existingCities.has(hub.shortLabel.toLowerCase()))
    .map((hub) => {
      const sportName = SPORTS.find((s) => s.id === hub.sport)?.name ?? "Running";
      return {
        id: `horizon-${hub.id}`,
        kind: "gps" as const,
        targetSection: "registration" as const,
        targetKey: hub.sport,
        sport: hub.sport,
        sportName,
        title: `${hub.shortLabel} · ${sportName}`,
        shortLabel: hub.shortLabel,
        location: hub.location,
        coordinate: hub.coordinate,
        status: null,
        activeWeek: false,
        registered: false,
      };
    });
  return {
    ...realModel,
    pins: [...realModel.pins, ...extraPins],
  };
}

/** Hypothetical example values only: do not treat 500 as an account starting score. */
export const ONBOARDING_GROWTH = {
  scores: [500, 620, 780, 990, 1250, 1520, 1770, 2000],
  pointLabels: ["Start", "Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6", "Week 7"],
  labels: ["Start", "Week 3", "Week 7"] as [string, string, string],
};

export const ONBOARDING_FEATURES = [
  { id: "growth", label: "Growth", heading: "See progress" },
  { id: "crews", label: "Crew", heading: "Work together" },
  { id: "vitals", label: "Vitals", heading: "Monitor health" },
] as const;
export type OnboardingFeatureId = typeof ONBOARDING_FEATURES[number]["id"];

export function onboardingCrewPreview(draft: GuestIntroDraft): CrewWeekRelayInput {
  const sport = draft.sport ?? "running";
  const distance = sport === "cycling" ? 18000 : sport === "walking" ? 4000 : 6000;
  return {
    sport, format: "relay", targetSessions: 12,
    contract: sport === "strength" ? { metric: "moving_sec", target: 18000 } : { metric: "distance_m", target: distance * 5 },
    members: [
      { user_id: "you", display_name: draft.name.trim() || "Athlete", avatar_url: draft.photo ?? null },
      { user_id: "alex", display_name: "Alex", avatar_url: ONBOARDING_PORTRAITS.alex }, { user_id: "maya", display_name: "Maya", avatar_url: ONBOARDING_PORTRAITS.maya },
    ],
    entries: [
      { user_id: "you", distance_m: distance, moving_sec: 3600, session_count: 2 },
      { user_id: "alex", distance_m: distance * .8, moving_sec: 3000, session_count: 2 },
      { user_id: "maya", distance_m: distance * 1.2, moving_sec: 4200, session_count: 3 },
    ],
  };
}

/** Presentation values for the guest scan; never merged into health/account state. */
export const ONBOARDING_VITALS_METRICS: VitalsLabMetricDisplay[] = VITALS_LAB_METRICS.map(spec => ({
  ...spec,
  value: ({ hrv: "58", resp: "14", sleep: "7h 42m", rhr: "56", spo2: "98", active: "64" })[spec.id],
  status: "", delta: "", sparkline: [],
}));

export function onboardingGrowthScore(progress: number) {
  const values = ONBOARDING_GROWTH.scores;
  const position = Math.max(0, Math.min(1, progress)) * (values.length - 1);
  const i = Math.floor(position), a = values[i]!, b = values[Math.min(i + 1, values.length - 1)]!;
  return Math.round(a + (b - a) * (position - i));
}

export function onboardingCrewReplay(draft: GuestIntroDraft, progress: number) {
  const preview = onboardingCrewPreview(draft);
  const frame = Math.max(0, Math.min(1, progress));
  return { ...preview, entries: preview.entries.map((entry, i) => {
    const amount = Math.max(0, Math.min(1, frame * 3 - i));
    return { ...entry, distance_m: entry.distance_m * amount, moving_sec: entry.moving_sec * amount, session_count: (entry.session_count ?? 1) * amount };
  }) };
}

export const ONBOARDING_CANVAS = { width: 360, height: 640 };

export function fitOnboardingCanvas(width: number, height: number, contentHeight: number) {
  const scale = Math.max(0, Math.min(1.2, width / ONBOARDING_CANVAS.width, height / Math.max(1, contentHeight)));
  return { scale, width: ONBOARDING_CANVAS.width * scale, height: contentHeight * scale };
}

export interface SyncedPersonalRecordItem {
  id: string;
  sport: SportId;
  activityId: string;
  label: string;
  value: string;
  /** ISO started-at for card dates. */
  date: string;
  dateLabel: string;
}

/** Map synced onboarding records to card face/back highlights (respects review selection). */
export function athleteCardHighlightsFromSyncedRecords(
  records: readonly SyncedPersonalRecordItem[],
  selectedRecordIds: ReadonlySet<string>,
  limit = 3,
): AthleteCardHighlightItem[] {
  return records
    .filter((record) => selectedRecordIds.has(record.id))
    .slice(0, limit)
    .map((record) => ({
      id: record.id,
      kind: "record" as const,
      label: record.label,
      value: record.value,
      date: record.date,
    }));
}

export function onboardingAthleteCardWithSyncedRecords(
  model: AthleteCardModel,
  records: readonly SyncedPersonalRecordItem[],
  selectedRecordIds: ReadonlySet<string>,
): AthleteCardModel {
  const highlights = athleteCardHighlightsFromSyncedRecords(records, selectedRecordIds);
  if (!highlights.length) return { ...model, records: [], personalBests: [] };
  return { ...model, records: highlights, personalBests: highlights };
}

export function isOnboardingHistoryImportLockedError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes("history_locked") || lower.includes("already complete");
}

export function onboardingRecordsFromExistingActivities(
  existingActivities: readonly Activity[],
  units: UnitSystem,
  options: { provider?: ProviderId; now?: Date } = {},
): { foundCount: number; verified: boolean; personalRecords: SyncedPersonalRecordItem[] } {
  const { provider, now = new Date() } = options;
  const scoped = provider
    ? existingActivities.filter((activity) => activity.source === provider)
    : existingActivities;
  const personalRecords = onboardingSyncedPersonalRecords([], scoped, units, now);
  const foundCount = scoped.length;
  return { foundCount, verified: foundCount > 0, personalRecords };
}

/** Drop highlight activities that only back deselected personal records. */
export function filterHighlightSamplesForRecordReview(
  highlightSamples: readonly ActivitySample[],
  records: readonly SyncedPersonalRecordItem[],
  selectedRecordIds: ReadonlySet<string>,
): ActivitySample[] {
  const deselectedActivityIds = new Set(
    records.filter((record) => !selectedRecordIds.has(record.id)).map((record) => record.activityId),
  );
  if (deselectedActivityIds.size === 0) return [...highlightSamples];
  return highlightSamples.filter((sample) => !deselectedActivityIds.has(sample.id));
}

/** Format top real personal records discovered during tracker sync (never fabricates records). */
export function onboardingSyncedPersonalRecords(
  samples: readonly ActivitySample[],
  existingActivities: readonly Activity[],
  units: UnitSystem,
  now: Date = new Date(),
  maxItems = 24,
): SyncedPersonalRecordItem[] {
  const byId = new Map<string, Activity>();
  for (const act of existingActivities) byId.set(act.id, act);
  for (const sample of samples) {
    const converted = activityFromSample(sample, "recorded");
    if (converted && !byId.has(converted.id)) byId.set(converted.id, converted);
  }
  const combined = Array.from(byId.values());
  if (combined.length === 0) return [];

  const history = personalRecordHistory({ ...freshState(now), activities: combined }, now);
  const latestByRecord = new Map<string, (typeof history)[number]>();
  for (const attempt of history) {
    latestByRecord.set(`${attempt.sport}:${attempt.distanceId}`, attempt);
  }

  return Array.from(latestByRecord.values())
    .sort((a, b) => {
      const aDur = a.distanceId === "longest_duration" ? 1 : 0;
      const bDur = b.distanceId === "longest_duration" ? 1 : 0;
      if (aDur !== bDur) return aDur - bDur;
      return b.startedAt.localeCompare(a.startedAt);
    })
    .slice(0, maxItems)
    .flatMap((attempt) => {
      const spec = recordSpecFor(attempt.sport, attempt.distanceId);
      if (!spec) return [];
      return [
        {
          id: `${attempt.sport}:${attempt.distanceId}`,
          sport: attempt.sport,
          activityId: attempt.activityId,
          label: recordChipLabel(attempt.sport, spec.label),
          value: formatRecordValue(recordAttemptValue(attempt), attempt.distanceId, units),
          date: attempt.startedAt,
          dateLabel: formatAppDateTime(new Date(attempt.startedAt), { timeZone: APP_TIMEZONE }),
        },
      ];
    });
}

/** Deterministic list of unique sports/events to join, keeping primary sport first if missing. */
export function resolveOnboardingEventsToJoin(
  primarySport: SportId,
  selectedSports: readonly SportId[],
): SportId[] {
  const unique = selectedSports.filter((item, idx) => selectedSports.indexOf(item) === idx);
  return unique.includes(primarySport) ? unique : [primarySport, ...unique];
}

/** Shared calibration progress rows rendered by both mobile and web post-auth onboarding. */
export function onboardingCalibrationChecklist({
  synced,
  scannedCount,
  foundCount,
  personalRecordCount,
  divisionLabel,
  cityLabel,
  sportLabels = [],
}: {
  synced: boolean;
  scannedCount: number;
  foundCount: number;
  personalRecordCount: number;
  divisionLabel: string;
  cityLabel: string;
  sportLabels?: readonly string[];
}): readonly [string, string][] {
  const uniqueSports = sportLabels.filter((name, idx) => name && sportLabels.indexOf(name) === idx);
  const waveRows: [string, string][] = (uniqueSports.length > 0 ? uniqueSports : [cityLabel]).map((name) => [
    `Joining ${name} wave`,
    "Ready",
  ]);
  if (synced) {
    return [
      ["Scanning workout history", scannedCount > 0 ? `${scannedCount} scanned` : "Checked"],
      ["Personal records synced", personalRecordCount > 0 ? `${personalRecordCount} found` : `${foundCount} workouts`],
      ["Assigned starting division", divisionLabel],
      ...waveRows,
      ["Wearable synced", "Connected"],
    ];
  }
  return [
    ["Applying starting profile", "Done"],
    ["Assigned starting division", divisionLabel],
    ...waveRows,
  ];
}

/** Shared calibration sample normalization + commit/release step for device & cloud providers. */
export async function commitOnboardingCalibrationSamples({
  provider,
  lease,
  baselineSamples,
  highlightSamples,
  existingActivities,
  units,
  scannedCount,
  isAlive,
  onSyncStep,
  commitBaseline,
  commitHighlights,
  releaseLease,
  onVerifiedRefresh,
  deferHighlightCommit = false,
}: {
  provider: string;
  lease: string;
  baselineSamples: readonly ActivitySample[];
  highlightSamples: readonly ActivitySample[];
  existingActivities: readonly Activity[];
  units: UnitSystem;
  scannedCount: number;
  isAlive: () => boolean;
  onSyncStep: () => void;
  commitBaseline: (selectedIds: string[]) => Promise<void>;
  commitHighlights: (provider: string, lease: string, highlights: readonly ActivitySample[]) => Promise<void>;
  releaseLease: (lease: string) => Promise<void>;
  onVerifiedRefresh: () => Promise<unknown>;
  deferHighlightCommit?: boolean;
}): Promise<{
  foundCount: number;
  scannedCount: number;
  verified: boolean;
  personalRecords: SyncedPersonalRecordItem[];
  leaseOpen: boolean;
  deferredHighlights: ActivitySample[];
}> {
  const baselineActivities = baselineSamples.flatMap((sample) => {
    const activity = activityFromSample(sample, "recorded");
    return activity ? [activity] : [];
  });
  const foundCount = baselineActivities.length + highlightSamples.length;
  const totalScanned = Math.max(scannedCount, foundCount);
  const personalRecords = onboardingSyncedPersonalRecords(
    [...baselineSamples, ...highlightSamples],
    existingActivities,
    units,
  );

  if (!isAlive()) {
    return {
      foundCount,
      scannedCount: totalScanned,
      verified: false,
      personalRecords,
      leaseOpen: true,
      deferredHighlights: [...highlightSamples],
    };
  }

  if (baselineActivities.length > 0) {
    onSyncStep();
    await commitBaseline(baselineActivities.map((a) => a.id));
    await onVerifiedRefresh();
    if (highlightSamples.length > 0 && deferHighlightCommit) {
      return {
        foundCount,
        scannedCount: totalScanned,
        verified: true,
        personalRecords,
        leaseOpen: true,
        deferredHighlights: [...highlightSamples],
      };
    }
    return {
      foundCount,
      scannedCount: totalScanned,
      verified: true,
      personalRecords,
      leaseOpen: false,
      deferredHighlights: [],
    };
  }

  if (highlightSamples.length > 0) {
    if (deferHighlightCommit) {
      return {
        foundCount,
        scannedCount: totalScanned,
        verified: false,
        personalRecords,
        leaseOpen: true,
        deferredHighlights: [...highlightSamples],
      };
    }
    onSyncStep();
    await commitHighlights(provider, lease, highlightSamples);
    await onVerifiedRefresh();
    return {
      foundCount,
      scannedCount: totalScanned,
      verified: true,
      personalRecords,
      leaseOpen: false,
      deferredHighlights: [],
    };
  }

  await releaseLease(lease).catch(() => {});
  return {
    foundCount,
    scannedCount: totalScanned,
    verified: false,
    personalRecords,
    leaseOpen: false,
    deferredHighlights: [],
  };
}

export function onboardingCrewGoal(draft: GuestIntroDraft, progress: number) {
  const sport = draft.sport ?? "running";
  const relay = crewWeekRelay(onboardingCrewReplay(draft, progress));
  const format = (value: number) => (value / (sport === "walking" ? 1 : sport === "strength" ? 3600 : 1000)).toLocaleString("en-US", { maximumFractionDigits: sport === "walking" ? 0 : 1 });
  const unit = sport === "walking" ? "steps" : sport === "strength" ? "hrs" : "km";
  return `Weekly goal: ${format(relay.model.total)}/${format(relay.target ?? 0)} ${unit}`;
}

export type OnboardingDestinationPhoto = {
  provider: "unsplash";
  imageUrl: string;
  blurHash: string | null;
  color: string | null;
  photographerName: string;
  photographerUrl: string;
  sourceUrl: string;
};

export type OnboardingCatalogEvent = {
  sport: SportId;
  sportName: string;
  city: string;
  location: string;
  title: string;
  timeLeftLabel: string;
  coordinate: [number, number];
  photo: OnboardingDestinationPhoto | null;
};

export type OnboardingCatalogResponse = {
  weekId: string;
  photoProviderConfigured: boolean;
  events: OnboardingCatalogEvent[];
};

const ALLOWED_UNSPLASH_IMAGE_HOSTS = new Set(["images.unsplash.com"]);
const ALLOWED_UNSPLASH_SITE_HOSTS = new Set(["unsplash.com", "www.unsplash.com"]);

function isAllowedHttpsUrl(raw: unknown, allowedHosts: Set<string>): raw is string {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && allowedHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function parseDestinationPhoto(raw: unknown): OnboardingDestinationPhoto | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.provider !== "unsplash") return null;
  if (!isAllowedHttpsUrl(r.imageUrl, ALLOWED_UNSPLASH_IMAGE_HOSTS)) return null;
  if (!isAllowedHttpsUrl(r.photographerUrl, ALLOWED_UNSPLASH_SITE_HOSTS)) return null;
  if (!isAllowedHttpsUrl(r.sourceUrl, ALLOWED_UNSPLASH_SITE_HOSTS)) return null;
  const photographerName = typeof r.photographerName === "string" ? r.photographerName.trim().slice(0, 120) : "";
  if (!photographerName) return null;
  return {
    provider: "unsplash",
    imageUrl: r.imageUrl,
    blurHash: typeof r.blurHash === "string" && r.blurHash.length <= 120 ? r.blurHash : null,
    color: typeof r.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(r.color) ? r.color : null,
    photographerName,
    photographerUrl: r.photographerUrl,
    sourceUrl: r.sourceUrl,
  };
}

/** Deterministic landscape search query for a weekly host city photo. */
export function onboardingCityPhotoQuery(city: string, location?: string): string {
  const cleanCity = city.trim();
  const region = location?.split(",").slice(1).join(" ").trim();
  const base = region && !region.toLowerCase().includes(cleanCity.toLowerCase())
    ? `${cleanCity} ${region}`
    : cleanCity;
  return `${base} city skyline landscape`.replace(/\s+/g, " ").trim();
}

/** Default weekly onboarding catalog without external photography. */
export function bundledOnboardingCatalog(now: Date = new Date()): OnboardingCatalogResponse {
  const bounds = weeklyPeriodBounds(now);
  const weekId = bounds.startsAt.toISOString().slice(0, 10);
  return {
    weekId,
    photoProviderConfigured: false,
    events: SPORTS.map((sport) => {
      const circuit = onboardingWorldCircuitForSport(sport.id, now);
      return {
        sport: sport.id,
        sportName: sport.name,
        city: circuit.shortLabel,
        location: circuit.location,
        title: circuit.title,
        timeLeftLabel: circuit.timeLeftLabel,
        coordinate: circuit.coordinate,
        photo: null,
      };
    }),
  };
}

/** Validates an untrusted /api/onboarding/catalog JSON payload, rejecting non-Unsplash photo URLs. */
export function parseOnboardingCatalogResponse(raw: unknown): OnboardingCatalogResponse | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.weekId !== "string" || !r.weekId.trim()) return null;
  if (typeof r.photoProviderConfigured !== "boolean") return null;
  if (!Array.isArray(r.events)) return null;

  const events: OnboardingCatalogEvent[] = [];
  for (const item of r.events) {
    if (!item || typeof item !== "object") return null;
    const e = item as Record<string, unknown>;
    if (typeof e.sport !== "string" || !(SPORT_IDS as readonly string[]).includes(e.sport)) return null;
    if (
      typeof e.sportName !== "string" ||
      typeof e.city !== "string" ||
      typeof e.location !== "string" ||
      typeof e.title !== "string" ||
      typeof e.timeLeftLabel !== "string"
    ) {
      return null;
    }
    if (
      !Array.isArray(e.coordinate) ||
      e.coordinate.length !== 2 ||
      typeof e.coordinate[0] !== "number" ||
      !Number.isFinite(e.coordinate[0]) ||
      typeof e.coordinate[1] !== "number" ||
      !Number.isFinite(e.coordinate[1])
    ) {
      return null;
    }
    events.push({
      sport: e.sport as SportId,
      sportName: e.sportName,
      city: e.city,
      location: e.location,
      title: e.title,
      timeLeftLabel: e.timeLeftLabel,
      coordinate: [e.coordinate[0], e.coordinate[1]],
      photo: parseDestinationPhoto(e.photo),
    });
  }
  return {
    weekId: r.weekId,
    photoProviderConfigured: r.photoProviderConfigured,
    events,
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyCompeteOvertakes } from "./server-push";
import {
  computeWeeklyGoalVolume,
  dayKey,
  dispositionOf,
  initializeEffortAccounts,
  settleAccountEffort,
  startAccountEffort,
  weeklyPeriodBounds,
  competitionMoments,
  readArenaBaseline,
  overtakeMomentForUnits,
  competitionMomentSnapshots,
  freshHealthRatings,
  freshState,
  mergeActivities,
  normalizeBestEfforts,
  periodResultId,
  prepareCompeteStateForAccount,
  provenanceOf,
  PROVIDER_IDS,
  PROVIDERS,
  sanitizeCompeteStateForAccount,
  SPORT_IDS,
  withAccountEloBaseline,
  withDerivedPendingReveals,
  type Activity,
  type CompeteState,
  type CompetitionMoment,
  type Duel,
  type GoalDistance,
  type HealthMetricId,
  type HealthPeriodResult,
  type HealthRating,
  type LinkStatus,
  type PeriodResult,
  type ProviderId,
  type Rating,
  type ReadinessMark,
  type SleepNight,
  type SportId,
  type WaveEnrollment,
  type WeeklyGoalSnapshot,
  RANK_SYMBOLS,
} from "@fitness-battle/shared";
import { seatWeekFieldPin } from "./week-field";

type Db = SupabaseClient;

function overtakeView(state: CompeteState): CompeteState {
  return { ...state, units: "metric", enrollments: state.enrollments.filter(e => e.fieldBoard && !e.awaitingField) };
}

/** Reads may advance rival positions, but must hold positive own movement for confirmation. */
function mayAdvanceOvertakeBaseline(snapshot: ReturnType<typeof competitionMomentSnapshots>[number], raw: string | null): boolean {
  const before = readArenaBaseline(raw, snapshot.period, snapshot.unit);
  const you = snapshot.lanes.find(lane => lane.you);
  return !before || !you || you.value <= (before[you.id] ?? you.value) + .001;
}

function overtakeReceiptId(userId: string, revision: string, sport: string) {
  return `overtake:${userId}:${new Date(revision).toISOString()}:${sport}`;
}

function asSport(value: string): SportId | null {
  return (SPORT_IDS as readonly string[]).includes(value)
    ? (value as SportId)
    : null;
}

function asProvider(value: string): ProviderId | null {
  return (PROVIDER_IDS as readonly string[]).includes(value)
    ? (value as ProviderId)
    : null;
}

function asActivitySource(label: string): Activity["source"] {
  const provider = asProvider(label.toLowerCase());
  if (provider) return provider;
  if (label === "history" || label === "manual") return label;
  return "manual";
}

function asProvenance(
  value: unknown,
): NonNullable<Activity["provenance"]> {
  if (
    value === "recorded" ||
    value === "imported" ||
    value === "manual" ||
    value === "demo"
  ) {
    return value;
  }
  return "recorded";
}

function asDisposition(
  value: unknown,
): NonNullable<Activity["disposition"]> {
  if (value === "counted" || value === "pending" || value === "excluded") {
    return value;
  }
  return "counted";
}

function asLinkStatus(value: string): LinkStatus {
  if (value === "connected" || value === "stub" || value === "disconnected") {
    return value;
  }
  return "disconnected";
}

const CLOUD_PROVIDERS = new Set<string>(PROVIDER_IDS);

function splitCompeteKey(activity: Activity): {
  provider: string;
  externalId: string;
  sourceLabel: string;
  competeKey: string;
} {
  const competeKey = activity.id;
  const sourceLabel = String(activity.source);
  if (CLOUD_PROVIDERS.has(sourceLabel)) {
    const prefix = `${sourceLabel}-`;
    const externalId = competeKey.startsWith(prefix)
      ? competeKey.slice(prefix.length)
      : competeKey;
    return {
      provider: sourceLabel,
      externalId: externalId || competeKey,
      sourceLabel,
      competeKey,
    };
  }
  return {
    provider: "mock",
    externalId: competeKey,
    sourceLabel,
    competeKey,
  };
}

/**
 * Activities SoT write — `public.activities` only.
 * Never deletes rows (live sync can race ahead of the compete document).
 */
async function accountActivityRows(
  db: Db,
  userId: string,
  state: CompeteState,
): Promise<Record<string, unknown>[]> {
  const clean = prepareCompeteStateForAccount(state);
  if (clean.activities.length === 0) return [];

  const { data: categories, error: categoryError } = await db
    .from("categories")
    .select("id, slug");
  if (categoryError) throw new Error(categoryError.message);
  const categoryBySlug = new Map(
    (categories ?? []).map((row) => [row.slug as string, row.id as string]),
  );

  // Older imports can use a different provider/external ID for the same
  // compete key. Preserve the existing database identity when saving them.
  const identities = new Map<string, { provider: string; externalId: string }>();
  for (let offset = 0; offset < clean.activities.length; offset += 100) {
    const keys = clean.activities.slice(offset, offset + 100).map(activity => activity.id);
    const { data, error } = await db.from("activities")
      .select("compete_key, provider, external_id")
      .eq("user_id", userId).in("compete_key", keys);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      identities.set(String(row.compete_key), { provider: String(row.provider), externalId: String(row.external_id) });
    }
  }

  const activityRows = clean.activities.flatMap((activity) => {
    const parts = splitCompeteKey(activity);
    const identity = identities.get(activity.id);
    const categoryId = categoryBySlug.get(activity.sport);
    if (!categoryId) return [];
    return [
      {
        user_id: userId,
        provider: identity?.provider ?? parts.provider,
        external_id: identity?.externalId ?? parts.externalId,
        category_id: categoryId,
        started_at: activity.startedAt,
        metric_value:
          activity.sport === "strength" ? activity.movingSec : activity.distanceM,
        moving_sec: activity.movingSec,
        avg_hr: activity.avgHr,
        raw_name: "",
        sport: activity.sport,
        distance_m: activity.distanceM,
        verified: activity.verified,
        journal_only: Boolean(activity.journalOnly),
        provenance: provenanceOf(activity),
        disposition: dispositionOf(activity),
        disposition_reason: activity.dispositionReason ?? null,
        compete_key: parts.competeKey,
        source_label: parts.sourceLabel,
      },
    ];
  });

  return activityRows;
}

/**
 * Readiness is shared with fitness sync — upsert only, never delete-all.
 * Sync can race ahead of the compete document the same way activities do.
 */
function accountReadinessRows(userId: string, marks: ReadinessMark[]) {
  return marks.flatMap((mark) => {
    const provider = asProvider(String(mark.provider));
    return provider ? [{ user_id: userId, provider, external_id: mark.id, day: mark.day, score: mark.score }] : [];
  });

}

/** Persist the full signed-in compete account to relational tables only. */
export async function persistCompeteAccount(
  db: Db,
  userId: string,
  state: CompeteState,
  expectedUpdatedAt: string | null,
  authority?: { db: Db; receipts: number; computedAt: Date; recordOvertakes?: boolean },
): Promise<string> {
  const clean = prepareCompeteStateForAccount(state);
  const baselines = authority ? await authority.db.rpc("read_compete_overtake_baselines", { p_user_id: userId }) : null;
  if (baselines?.error) throw new Error("overtake_baselines_unavailable");
  // Canonical field snapshots must survive presentation until this calculation;
  // they are still stripped from the durable account document as before.
  const canonical = overtakeView(state);
  const previous = (baselines?.data ?? {}) as Record<string, string>;
  const snapshots = authority ? competitionMomentSnapshots(canonical, userId).filter(snapshot =>
    authority.recordOvertakes !== false || mayAdvanceOvertakeBaseline(snapshot, previous[snapshot.key] ?? null)
  ) : [];
  const moments = authority && authority.recordOvertakes !== false ? competitionMoments(canonical, userId, key => previous[key] ?? null).filter(m => m.plan.hasOvertake) : [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const activities = await accountActivityRows(db, userId, clean);
    const { data, error } = await (authority?.db ?? db).rpc(authority ? "save_compete_account_with_overtakes" : "save_compete_account", {
      p_state: clean,
      p_activities: activities,
      p_readiness: accountReadinessRows(userId, clean.readiness),
      p_expected_updated_at: expectedUpdatedAt,
      ...(authority ? { p_user_id: userId, p_expected_receipts: authority.receipts, p_computed_at: authority.computedAt.toISOString(), p_baselines: snapshots.map(s => ({ key: s.key, value: s.value })), p_moments: moments } : {}),
    });
    if (!error) {
      if (authority) {
        if (!data || typeof data.updatedAt !== "string" || typeof data.lifetimeOvertakes !== "number") throw new Error("account_not_saved");
        state.lifetimeOvertakes = data.lifetimeOvertakes;
        const receiptList = Array.isArray(data.receipts) ? data.receipts as Array<{ id?: unknown; sport?: unknown; fieldId?: unknown }> : [];
        const receiptBySport = new Map(receiptList.filter((r): r is { id: string; sport: string; fieldId?: string | null } => typeof r?.id === "string" && typeof r?.sport === "string").map(r => [r.sport, r]));
        const committed = moments.map(moment => {
          const receipt = receiptBySport.get(moment.sport);
          return {
            ...overtakeMomentForUnits(moment, state.units),
            id: overtakeReceiptId(userId, data.updatedAt, moment.sport),
            ...(receipt ? { receiptId: receipt.id, fieldId: receipt.fieldId ?? moment.fieldId } : {}),
          };
        });
        // A following preference save or GET baseline commit must still deliver
        // earlier unacknowledged sports if the first response was lost.
        const retained = (state.committedOvertakeMoments ?? []).filter(moment => state.enrollments.some(enrollment =>
          enrollment.sport === moment.sport && Date.parse(enrollment.waveStart) === Date.parse(moment.periodStart ?? "")
        ));
        state.committedOvertakeMoments = [...new Map([
          ...retained.map(moment => overtakeMomentForUnits(moment, state.units)), ...committed,
        ].map(moment => [moment.id, moment])).values()].slice(-50);
        if (committed.length > 0) {
          void notifyCompeteOvertakes(authority.db, userId, committed);
        }
        return data.updatedAt;
      }
      if (typeof data !== "string") throw new Error("account_not_saved");
      return data;
    }
    // A concurrent sync can insert this compete key after our lookup. The
    // failed RPC is atomic; re-read the identity and retry the same revision.
    if (attempt === 0 && error.code === "23505" && error.message.includes("activities_user_compete_key_uidx")) continue;
    throw new Error(error.message);
  }
  throw new Error("account_not_saved");
}

/**
 * Load or lazily lock the user's per-sport weekly volume goals for the active
 * Eastern Monday week. Best-effort against older/mocked DB clients so account
 * loading never fails if the table is unavailable.
 */
async function ensureWeeklyGoals(
  db: Db,
  userId: string,
  effortAccounts: CompeteState["effortAccounts"],
  units: CompeteState["units"],
  now: Date = new Date(),
): Promise<Partial<Record<SportId, WeeklyGoalSnapshot>> | undefined> {
  if (!effortAccounts) return undefined;
  const weekId = dayKey(weeklyPeriodBounds(now).startsAt);
  const goals: Partial<Record<SportId, WeeklyGoalSnapshot>> = {};
  try {
    const { data, error } = await db
      .from("weekly_goals")
      .select("sport, week_id, target_volume, baseline_volume, is_public")
      .eq("user_id", userId)
      .eq("week_id", weekId);
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const sport = row.sport as SportId;
        const targetVolume = Number(row.target_volume);
        if (SPORT_IDS.includes(sport) && Number.isFinite(targetVolume) && targetVolume > 0) {
          goals[sport] = {
            weekId: String(row.week_id).slice(0, 10),
            targetVolume,
            baselineVolume: row.baseline_volume == null ? null : Number(row.baseline_volume),
            isPublic: Boolean(row.is_public),
          };
        }
      }
    }
    const missing = SPORT_IDS.filter((sport) => !goals[sport]);
    if (missing.length > 0) {
      const toInsert = missing.map((sport) => {
        const baseline = effortAccounts?.[sport]?.state?.baselineWeeklyVolume ?? null;
        const targetVolume = computeWeeklyGoalVolume(sport, baseline, units);
        goals[sport] = { weekId, targetVolume, baselineVolume: baseline, isPublic: false };
        return {
          user_id: userId,
          sport,
          week_id: weekId,
          target_volume: targetVolume,
          baseline_volume: baseline,
          is_public: false,
        };
      });
      await db
        .from("weekly_goals")
        .upsert(toInsert, { onConflict: "user_id,sport,week_id", ignoreDuplicates: true });
    }
  } catch {
    for (const sport of SPORT_IDS) {
      if (!goals[sport]) {
        const baseline = effortAccounts?.[sport]?.state?.baselineWeeklyVolume ?? null;
        goals[sport] = {
          weekId,
          targetVolume: computeWeeklyGoalVolume(sport, baseline, units),
          baselineVolume: baseline,
          isPublic: false,
        };
      }
    }
  }
  return goals;
}

/** Load signed-in compete state entirely from relational tables. */
export async function loadCompeteAccount(
  db: Db,
  userId: string,
): Promise<{ state: CompeteState; updatedAt: string } | null> {
  const { data: prefs, error: prefsError } = await db
    .from("athlete_prefs")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (prefsError) throw new Error(prefsError.message);

  if (!prefs) return null;

  const [
    { data: profile },
    { data: ratingRows },
    { data: resultRows },
    { data: freezeRows },
    { data: enrollmentRows },
    { data: activityRows },
    { data: sleepRows },
    { data: healthRatingRows },
    { data: healthResultRows },
    { data: duelRows },
    { data: readinessRows },
    dailyHealthResult,
    { data: connectionRows },
    effortScoreEvents,
    attempts,
    overtakeResult,
    historyImport,
  ] = await Promise.all([
    db
      .from("profiles")
      .select("display_name, city, primary_sport, avatar_url, lifetime_overtakes, gender, country_code, timezone")
      .eq("id", userId)
      .maybeSingle(),
    db.from("sport_ratings").select("*").eq("user_id", userId),
    db
      .from("period_results")
      .select("*")
      .eq("user_id", userId)
      .order("period_start", { ascending: false }),
    db.from("period_freezes").select("period_start").eq("user_id", userId),
    db.from("wave_enrollments").select("*").eq("user_id", userId),
    loadEffortActivities(db,userId),
    db.from("sleep_nights").select("*").eq("user_id", userId).order("day", {
      ascending: false,
    }),
    db.from("health_ratings").select("*").eq("user_id", userId),
    db
      .from("health_period_results")
      .select("*")
      .eq("user_id", userId)
      .order("period_start", { ascending: false }),
    db.from("compete_duels").select("*").eq("user_id", userId),
    db.from("readiness_marks").select("*").eq("user_id", userId),
    loadEffortDailyHealth(db,userId),
    db.from("fitness_connections").select("provider, status").eq("user_id", userId),
    loadEffortScoreEvents(db, userId),
    loadAllRecordAttempts(db, userId),
    db.from("overtake_receipts").select("id,field_id,account_revision,sport,moment").eq("user_id", userId).order("account_revision", { ascending: false }).limit(50),
    db.from("fitness_history_imports").select("effort_boost").eq("user_id", userId).maybeSingle(),
  ]);

  if (overtakeResult.error) throw new Error("overtake_receipts_unavailable");
  const periodStart =
    prefs.clock_period_start != null
      ? String(prefs.clock_period_start)
      : freshState().clock.periodStart;

  // Account documents always start from the signed-in baseline (1000), not guest 0.
  let state = withAccountEloBaseline(freshState(new Date(periodStart)));
  state = {
    ...state,
    clock: { kind: "weekly", periodStart },
  };

  if (profile) {
    const primary = asSport(String(profile.primary_sport ?? ""));
    state = {
      ...state,
      name: String(profile.display_name ?? state.name).slice(0, 80) || state.name,
      city: String(profile.city ?? state.city).slice(0, 80),
      gender:
        profile.gender === "male" || profile.gender === "female" || profile.gender === "other"
          ? profile.gender
          : state.gender,
      countryCode:
        typeof profile.country_code === "string" && profile.country_code.length === 2
          ? profile.country_code.toUpperCase()
          : state.countryCode,
      primary: primary ?? state.primary,
      avatarUrl: profile.avatar_url ? String(profile.avatar_url) : null,
      lifetimeOvertakes: Math.max(
        0,
        Number(profile.lifetime_overtakes ?? 0) || 0,
      ),
      timezone:
        typeof profile.timezone === "string" && profile.timezone.trim().length > 0
          ? String(profile.timezone).trim()
          : state.timezone,
    };
  }

  const distance = prefs.training_goal_distance as GoalDistance | null;
  const focusFamily =
    prefs.focus_family === "health" || prefs.focus_family === "sport"
      ? prefs.focus_family
      : "sport";
  const focusId = String(prefs.focus_id ?? state.primary);
  state = {
    ...state,
    freezesLeft: Number(prefs.freezes_left ?? state.freezesLeft),
    calibrated: Boolean(prefs.calibrated),
    onboardingCompleted: Boolean(prefs.onboarding_completed),
    lessonDoneOn: prefs.lesson_done_on ? String(prefs.lesson_done_on) : null,
    trainingGoal:
      distance && prefs.training_goal_deadline
        ? { distance, deadline: String(prefs.training_goal_deadline) }
        : null,
    focus:
      focusFamily === "health"
        ? { family: "health", id: focusId as HealthMetricId }
        : { family: "sport", id: (asSport(focusId) ?? state.primary) },
    frozenPeriods: (freezeRows ?? []).map((row) => String(row.period_start)),
    units: prefs.units === "metric" ? "metric" : "us",
    cardHighlights: Array.isArray((prefs as { card_highlights?: unknown }).card_highlights)
      ? ((prefs as { card_highlights?: unknown }).card_highlights as string[]).slice(0, 3)
      : undefined,
    rankSymbol: RANK_SYMBOLS.find((symbol) => symbol.id === (prefs as { rank_symbol?: unknown }).rank_symbol)?.id ?? null,
  };

  if (ratingRows && ratingRows.length > 0) {
    const bySport = new Map<SportId, Rating>();
    for (const row of ratingRows) {
      const sport = asSport(String(row.sport));
      if (!sport) continue;
      bySport.set(sport, {
        sport,
        verifiedElo: Number(row.verified_elo),
        openElo: Number(row.open_elo),
        optedIn: Boolean(row.opted_in),
        lockVerified: Number(row.lock_verified),
        lockOpen: Number(row.lock_open),
        lockPeriod: String(row.lock_period),
      });
    }
    state = {
      ...state,
      ratings: state.ratings.map((rating) => bySport.get(rating.sport) ?? rating),
    };
  }

  const periodResults: PeriodResult[] = (resultRows ?? []).flatMap((row) => {
    const sport = asSport(String(row.sport));
    const track =
      row.track === "verified" || row.track === "open" ? row.track : null;
    if (!sport || !track) return [];
    const start = String(row.period_start);
    return [
      {
        id: periodResultId(start, sport, track),
        periodStart: start,
        periodEnd: String(row.period_end),
        sport,
        track,
        place: Number(row.place),
        fieldSize: Number(row.field_size),
        effort: Number(row.effort),
        distanceM: Number(row.distance_m),
        movingSec: Number(row.moving_sec),
        eloBefore: Number(row.elo_before),
        eloAfter: Number(row.elo_after),
        effortReward: row.effort_reward == null ? undefined : Number(row.effort_reward),
        effortChange: row.effort_change ?? undefined,
        frozen: Boolean(row.frozen),
        settledAt: String(row.settled_at),
        acknowledgedAt: row.acknowledged_at ? String(row.acknowledged_at) : null,
      },
    ];
  });

  const enrollments: WaveEnrollment[] = (enrollmentRows ?? []).flatMap((row) => {
    const sport = asSport(String(row.sport));
    if (!sport) return [];
    return [
      {
        sport,
        // PostgREST may return +00:00 while field pins use ISO Z timestamps.
        // Keep equivalent bounds identical so a read does not create a new revision.
        waveStart: new Date(String(row.wave_start)).toISOString(),
        weekEnd: new Date(String(row.week_end)).toISOString(),
        capacity: Number(row.capacity),
        peerIds: (row.peer_ids as string[]) ?? [],
        syntheticIds: (row.synthetic_ids as string[]) ?? [],
        autoEnrollNext: Boolean(row.auto_enroll_next),
        crewId: row.crew_id ? String(row.crew_id) : null,
        fieldId: row.field_id ? String(row.field_id) : null,
        awaitingField: true,
      },
    ];
  });

  const activities: Activity[] = mergeActivities([], (activityRows ?? []).flatMap((row) => {
    const sport = asSport(String(row.sport ?? ""));
    const competeKey = row.compete_key ? String(row.compete_key) : "";
    if (!sport || !competeKey) return [];
    return [
      {
        id: competeKey,
        summaryPolyline: row.summary_polyline == null ? null : String(row.summary_polyline),
        detailedPolyline: null,
        bestEfforts: normalizeBestEfforts(row.best_efforts, sport) ?? null,
        routeBounds: Array.isArray(row.route_bounds) && row.route_bounds.length === 4 ? row.route_bounds.map(Number) as [number, number, number, number] : null,
        elevationGainM: row.elevation_gain_m == null ? null : Number(row.elevation_gain_m),
        sport,
        startedAt: Number.isNaN(Date.parse(String(row.started_at))) ? String(row.started_at) : new Date(String(row.started_at)).toISOString(),
        distanceM: Number(row.distance_m ?? 0),
        movingSec: Number(row.moving_sec ?? 0),
        avgHr: row.avg_hr == null ? null : Number(row.avg_hr),
        verified: Boolean(row.verified),
        journalOnly: Boolean(row.journal_only),
        ...(row.history_highlight ? { historyHighlight: true } : {}),
        source: asActivitySource(String(row.source_label ?? row.provider ?? "manual")),
        provenance: asProvenance(row.provenance),
        disposition: asDisposition(row.disposition),
        dispositionReason: row.disposition_reason
          ? String(row.disposition_reason)
          : undefined,
      },
    ];
  }));

  const sleepNights: SleepNight[] = (sleepRows ?? []).map((row) => ({
    id: String(row.night_id),
    metric: "sleep" as const,
    day: String(row.day).slice(0, 10),
    score: Number(row.score),
    durationMin: Number(row.duration_min ?? 0),
    efficiency: row.efficiency == null ? null : Number(row.efficiency),
    deepMin: row.deep_min == null ? null : Number(row.deep_min),
    remMin: row.rem_min == null ? null : Number(row.rem_min),
    lightMin: row.light_min == null ? null : Number(row.light_min),
    awakeMin: row.awake_min == null ? null : Number(row.awake_min),
    source: asActivitySource(String(row.source)) as SleepNight["source"],
    verified: Boolean(row.verified),
  }));

  const healthFromDb = (healthRatingRows ?? []).flatMap((row) => {
    if (row.metric !== "sleep") return [];
    return [
      {
        metric: "sleep" as const,
        elo: Number(row.elo),
        optedIn: Boolean(row.opted_in),
        lockElo: Number(row.lock_elo),
        lockPeriod: String(row.lock_period),
        autoEnrollNext: Boolean(row.auto_enroll_next),
      } satisfies HealthRating,
    ];
  });
  const healthRatings =
    healthFromDb.length > 0 ? healthFromDb : freshHealthRatings(periodStart);

  const healthResults: HealthPeriodResult[] = (healthResultRows ?? []).flatMap(
    (row) => {
      if (row.metric !== "sleep") return [];
      return [
        {
          id: String(row.result_id),
          metric: "sleep",
          periodStart: String(row.period_start),
          periodEnd: String(row.period_end),
          place: Number(row.place),
          fieldSize: Number(row.field_size),
          score: Number(row.score),
          eloBefore: Number(row.elo_before),
          eloAfter: Number(row.elo_after),
          settledAt: String(row.settled_at),
        },
      ];
    },
  );

  const duels: Duel[] = (duelRows ?? []).flatMap((row) => {
    const sport = asSport(String(row.sport));
    if (!sport) return [];
    if (row.source !== "auto" && row.source !== "invite") return [];
    return [
      {
        id: String(row.duel_id),
        sport,
        periodStart: String(row.period_start),
        rivalId: String(row.rival_id),
        rivalName: String(row.rival_name),
        rivalElo: Number(row.rival_elo),
        source: row.source,
      },
    ];
  });

  const readiness: ReadinessMark[] = (readinessRows ?? []).flatMap((row) => {
    const provider = asProvider(String(row.provider));
    if (!provider) return [];
    return [
      {
        id: String(row.external_id),
        provider,
        day: String(row.day).slice(0, 10),
        score: Number(row.score),
      },
    ];
  });

  const statusByProvider = new Map(
    (connectionRows ?? []).map((row) => [
      String(row.provider),
      asLinkStatus(String(row.status)),
    ]),
  );
  const links = PROVIDERS.map((provider) => {
    const status = statusByProvider.get(provider.id) ?? "disconnected";
    return {
      provider: provider.id,
      linked: status === "connected" || status === "stub",
      status,
    };
  });

  const rawEffortAccounts =
    prefs.effort_accounts && typeof prefs.effort_accounts === "object" && !Array.isArray(prefs.effort_accounts)
      ? (prefs.effort_accounts as CompeteState["effortAccounts"])
      : undefined;
  const effortAccounts =
    rawEffortAccounts && Object.values(rawEffortAccounts).some((entry) => Boolean(entry && typeof entry === "object" && (entry as { state?: unknown }).state))
      ? rawEffortAccounts
      : undefined;

  const weeklyGoals = await ensureWeeklyGoals(db, userId, effortAccounts, state.units);

  state = withDerivedPendingReveals({
    ...state,
    requiresCanonicalFields: true,
    effortAccounts,
    weeklyGoals,
    periodResults,
    recordAttempts: attempts,
    effortScoreEvents,
    committedOvertakeMoments: (overtakeResult.data ?? []).filter(row =>
      enrollments.some(enrollment => enrollment.sport === row.sport && Date.parse(enrollment.waveStart) === Date.parse(row.moment?.periodStart ?? ""))
    ).map(row => ({
      ...overtakeMomentForUnits(row.moment as CompetitionMoment, state.units),
      id: overtakeReceiptId(userId, row.account_revision, row.sport),
      receiptId: row.id ? String(row.id) : undefined,
      fieldId: row.field_id ? String(row.field_id) : undefined,
    })),
    enrollments,
    activities,
    sleepNights,
    healthRatings,
    healthResults,
    duels,
    readiness,
    dailyHealth: (dailyHealthResult.data ?? []).map(r => ({ provider: r.provider, day: String(r.day).slice(0,10), steps: r.steps, restingHr: r.resting_hr, hrv: r.hrv })),
    links,
    demoNow: null,
    crewBoard: null,
    pendingRevealIds: [],
  });

  return {
    state: sanitizeCompeteStateForAccount(historyImport.data?.effort_boost
      ? startAccountEffort(state, historyImport.data.effort_boost) : state),
    updatedAt: String(prefs.updated_at ?? new Date().toISOString()),
  };
}

/** Seat/read every enrolled sport; keep Crew's preferred board for existing consumers. */
export async function hydrateFieldBoard(
  db: Db,
  userId: string,
  state: CompeteState,
  now: Date = new Date(),
): Promise<CompeteState> {
  const preferred = state.enrollments.find(isCrewEnrollment) ??
    state.enrollments.find(item => item.sport === state.primary) ?? state.enrollments[0];
  if (!preferred) return state.crewBoard ? { ...state, crewBoard: null } : state;

  const pins = await Promise.all(state.enrollments.map(async enrollment => {
    if (Date.parse(enrollment.waveStart) > now.getTime()) return null;
    const pin = await seatWeekFieldPin(db, {
          sport: enrollment.sport,
          waveStart: enrollment.waveStart,
          weekEnd: enrollment.weekEnd,
          capacity: enrollment.capacity,
          crewId: enrollment.crewId,
          syntheticIds: enrollment.syntheticIds,
        });
    if (pin.sport !== enrollment.sport || Date.parse(pin.waveStart) !== Date.parse(enrollment.waveStart) || Date.parse(pin.weekEnd) !== Date.parse(enrollment.weekEnd) || !pin.memberIds.includes(userId)) {
      throw new Error("field_assignment_mismatch");
    }
    return pin ? { ...pin, waveStart: new Date(pin.waveStart).toISOString(), weekEnd: new Date(pin.weekEnd).toISOString() } : null;
  }));

  return {
    ...state,
    crewBoard: pins[state.enrollments.indexOf(preferred)] ?? null,
    enrollments: state.enrollments.map((enrollment, index) => {
      const pin = pins[index];
      const { fieldBoard: _previous, ...base } = enrollment;
      return pin ? {
        ...base,
        fieldBoard: pin,
        crewId: pin.crewId === "solo" ? null : pin.crewId,
        capacity: pin.capacity,
        peerIds: pin.memberIds.filter(id => id !== userId),
        syntheticIds: pin.syntheticIds,
        waveStart: pin.waveStart,
        weekEnd: pin.weekEnd,
        fieldId: pin.fieldId,
        awaitingField: false,
      } : { ...base, awaitingField: true, peerIds: [], syntheticIds: [] };
    }),
  };
}

/** Resolve each closing field before scoring; never settle an invented sparse-pool roster. */
export async function settleAccountFields(
  db: Db,
  userId: string,
  state: CompeteState,
  now = new Date(),
  acceptedFacts = false,
  scoreOpenPeriod = true,
): Promise<CompeteState> {
  const { settleSportRound, rollClock, weeklyWaveWindowAt, settleSleepWeeks, weekEndAfter } = await import("@fitness-battle/shared");
  let next = settleAccountEffort(initializeEffortAccounts(state,now),now);
  if (acceptedFacts) {
    for (let guard = 0; guard < 12; guard++) {
      const sleep = next.healthRatings.find(r => r.metric === "sleep" && r.optedIn);
      if (!sleep) break;
      const end = weekEndAfter(new Date(sleep.lockPeriod));
      if (end > now) break;
      const { data, error } = await db.rpc("competition_own_facts", { p_sport: "sleep", p_start: sleep.lockPeriod, p_end: end.toISOString() });
      if (error || !Array.isArray(data)) throw new Error("accepted_facts_unavailable");
      const nights = next.sleepNights;
      const settled = settleSleepWeeks({ ...next, sleepNights: data.map(row => ({ ...row, id: row.night_id, durationMin: Number(row.duration_min), deepMin: row.deep_min, remMin: row.rem_min, lightMin: row.light_min, awakeMin: row.awake_min })) }, end, now.toISOString());
      next = { ...settled, sleepNights: nights };
    }
  }
  if (acceptedFacts) {
    const sleep = next.healthRatings.find(r => r.metric === "sleep" && r.optedIn);
    if (sleep && weekEndAfter(new Date(sleep.lockPeriod)) <= now) {
      const window = weeklyWaveWindowAt(now);
      next = { ...next, healthRatings: next.healthRatings.map(r => r.metric === "sleep" ? { ...r, lockPeriod: window.waveStart.toISOString(), lockElo: r.elo, optedIn: r.autoEnrollNext } : r) };
    }
  }
  for (let guard = 0; guard < 12; guard++) {
    next = await hydrateFieldBoard(db, userId, next, now);
    if (acceptedFacts) {
      const enrollments = await Promise.all(next.enrollments.map(async enrollment => {
        if (Date.parse(enrollment.weekEnd) > now.getTime()) return enrollment;
        const { data, error } = await db.rpc("competition_own_facts", { p_sport: enrollment.sport, p_start: enrollment.waveStart, p_end: enrollment.weekEnd });
        if (error || !Array.isArray(data)) throw new Error("accepted_facts_unavailable");
        return { ...enrollment, scoringActivities: data.map(row => ({
          id: row.compete_key, sport: row.sport, startedAt: Number.isNaN(Date.parse(String(row.started_at))) ? String(row.started_at) : new Date(String(row.started_at)).toISOString(), distanceM: Number(row.distance_m ?? 0), movingSec: Number(row.moving_sec ?? 0),
          avgHr: row.avg_hr == null ? null : Number(row.avg_hr), verified: row.verified, provenance: row.provenance, disposition: row.disposition,
          source: row.source_label ?? row.provider,
        })) };
      }));
      next = { ...next, enrollments };
    }
    const due = next.enrollments.find(row => Date.parse(row.weekEnd) <= now.getTime());
    if (!due) return scoreOpenPeriod ? rollClock(next, now) : next;
    next = settleSportRound(next, due.sport, now);
  }
  // Retain the engine's bounded catch-up policy after a long absence. Skipped
  // weeks receive no invented result; renewing sports resolve this week's field.
  const window = weeklyWaveWindowAt(now);
  const overdue = new Set(next.enrollments.filter(e => Date.parse(e.weekEnd) <= now.getTime()).map(e => e.sport));
  const stopped = new Set(next.enrollments.filter(e => Date.parse(e.weekEnd) <= now.getTime() && !e.autoEnrollNext).map(e => e.sport));
  next = { ...next, crewBoard: null,
    enrollments: next.enrollments.filter(e => !stopped.has(e.sport)).map(e => Date.parse(e.weekEnd) <= now.getTime()
      ? { ...e, waveStart: window.waveStart.toISOString(), weekEnd: window.weekEnd.toISOString(), peerIds: [], syntheticIds: [], fieldId: null, fieldBoard: undefined, awaitingField: true } : e),
    ratings: next.ratings.map(r => stopped.has(r.sport) ? { ...r, optedIn: false } : overdue.has(r.sport) ? { ...r, lockOpen: r.openElo, lockVerified: r.verifiedElo, lockPeriod: window.waveStart.toISOString() } : r),
  };
  const hydrated = await hydrateFieldBoard(db, userId, next, now);
  return scoreOpenPeriod ? rollClock(hydrated, now) : hydrated;
}

/** A device may cross Sunday close using an old peer snapshot. Recompute those
 * closing rounds against the stored registration and fresh database field. */
export async function reconcileAccountSettlement(db: Db, userId: string, incoming: CompeteState, stored: CompeteState | null, now = new Date()): Promise<CompeteState> {
  const due = stored?.enrollments.filter(e => Date.parse(e.weekEnd) <= now.getTime()) ?? [];
  if (!stored || !due.length) return incoming;
  const sports = new Set(due.map(e => e.sport));
  const closing = {
    ...incoming,
    requiresCanonicalFields: true,
    enrollments: [...incoming.enrollments.filter(e => !sports.has(e.sport)), ...due.map(e => ({ ...e, awaitingField: true }))],
    ratings: incoming.ratings.map(r => sports.has(r.sport) ? stored.ratings.find(old => old.sport === r.sport)! : r),
    effortMilestones: [...(incoming.effortMilestones ?? []).filter(r => !sports.has(r.sport)), ...(stored.effortMilestones ?? []).filter(r => sports.has(r.sport))],
    periodResults: incoming.periodResults.filter(r => !due.some(e => e.sport === r.sport && e.waveStart === r.periodStart)),
  };
  let settled = await settleAccountFields(db, userId, closing, now);
  for (const old of due) {
    const requested = incoming.enrollments.find(e => e.sport === old.sport);
    const current = settled.enrollments.find(e => e.sport === old.sport);
    if (!requested && current) {
      if (Date.parse(current.waveStart) <= now.getTime()) throw new Error("week_still_open");
      settled = { ...settled, enrollments: settled.enrollments.filter(e => e.sport !== old.sport), ratings: settled.ratings.map(r => r.sport === old.sport ? { ...r, optedIn: false } : r) };
    } else if (requested && current) {
      settled = { ...settled, enrollments: settled.enrollments.map(e => e.sport === old.sport ? { ...e, autoEnrollNext: requested.autoEnrollNext } : e) };
    } else if (requested && !current && requested.waveStart !== old.waveStart) {
      // A previously stopped sport can be registered again after its old close.
      settled = { ...settled, enrollments: [...settled.enrollments, requested], ratings: settled.ratings.map(r => r.sport === old.sport ? { ...r, optedIn: true, lockOpen: r.openElo, lockVerified: r.verifiedElo, lockPeriod: requested.waveStart } : r) };
    }
  }
  return withDerivedPendingReveals(settled);
}

function isCrewEnrollment(enrollment: WaveEnrollment): boolean {
  return Boolean(enrollment.crewId && enrollment.crewId !== "solo" && !enrollment.crewId.startsWith("field:"));
}

/** Keyset-independent stable pagination retains old records beyond the activity window. */
async function loadAllRecordAttempts(db: Db, userId: string): Promise<NonNullable<CompeteState["recordAttempts"]>> {
  const attempts: NonNullable<CompeteState["recordAttempts"]> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("personal_record_attempts").select("*").eq("user_id", userId).order("started_at").order("activity_id").order("distance_id").range(offset, offset + 999);
    if (error) throw new Error("record_history_unavailable");
    attempts.push(...(data ?? []).map(r => ({
      activityId: r.activity_key,
      sport: r.sport,
      distanceId: r.distance_id,
      startedAt: r.started_at,
      seconds: Number(r.seconds),
      value: r.record_value == null ? Number(r.seconds) : Number(r.record_value),
      source: r.source,
      verified: r.verified,
    })));
    if ((data?.length ?? 0) < 1000) return attempts;
  }
}

/** Append-only score history; stable pagination keeps same-time events distinct. */
export async function loadEffortScoreEvents(db: Db, userId: string): Promise<NonNullable<CompeteState["effortScoreEvents"]>> {
  const events: NonNullable<CompeteState["effortScoreEvents"]> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("effort_score_events").select("*").eq("user_id", userId)
      .order("occurred_at").order("id").range(offset, offset + 999);
    if (error) throw new Error("score_history_unavailable");
    events.push(...(data ?? []).map(row => ({ id: String(row.id), sport: row.sport, track: row.track,
      occurredAt: row.occurred_at, scoreBefore: Number(row.score_before), scoreAfter: Number(row.score_after) })));
    if ((data?.length ?? 0) < 1000) return events;
  }
}

/** Sync may already have ingested activities before account GET. Compare server
 * baselines too, so that read commits the same atomic receipt as an explicit save. */
export async function overtakeSnapshotChanged(db: Db, userId: string, state: CompeteState): Promise<boolean> {
  const { data, error } = await db.rpc("read_compete_overtake_baselines", { p_user_id: userId });
  if (error) throw new Error("overtake_baselines_unavailable");
  const canonical = overtakeView(state);
  return competitionMomentSnapshots(canonical, userId).some(snapshot =>
    mayAdvanceOvertakeBaseline(snapshot, data?.[snapshot.key] ?? null) && data?.[snapshot.key] !== snapshot.value
  );
}

async function loadEffortActivities(db: Db,userId:string) {
  const rows: Record<string, any>[]=[];
  for(let offset=0;;offset+=1000){
    const result=await db
      .from("activities")
      .select(
        "compete_key, sport, started_at, distance_m, moving_sec, avg_hr, verified, provenance, disposition, disposition_reason, source_label, provider, summary_polyline, route_bounds, elevation_gain_m, journal_only, history_highlight, best_efforts",
      )
      .eq("user_id", userId)
      .not("compete_key", "is", null)
      .order("started_at", { ascending: false }).order("compete_key", { ascending: true })
      .range(offset, offset + 999);
    if(result.error)throw new Error(result.error.message);
    rows.push(...(result.data??[]));
    if((result.data?.length??0)<1000)return {data:rows};
  }
}

async function loadEffortDailyHealth(db:Db,userId:string){
 const rows: Record<string,any>[]=[];
 for(let offset=0;;offset+=1000){
  const result=await db.from("daily_health_readings").select("*").eq("user_id",userId).order("day",{ascending:false}).order("provider",{ascending:true}).range(offset,offset+999);
  if(result.error)throw new Error(result.error.message);
  rows.push(...(result.data??[]));
  if((result.data?.length??0)<1000)return {data:rows,error:null};
 }
}

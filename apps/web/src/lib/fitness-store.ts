import type { HistoryEffortAward } from "@fitness-battle/shared";
import {
  activityFromSample,
  filterActivitiesForSyncNotification,
  mergeActivities,
  normalizeBestEfforts,
  normalizeRouteReplay,
  type Activity,
} from "@fitness-battle/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivitySample,
  FitnessConnection,
  FitnessProviderId,
  ReadinessSample,
  StravaStore,
  StravaTokenSet,
} from "@fitness-battle/shared";
import { serverEnv } from "./env";
import {
  notifyBattleRankChanges,
  notifySyncedActivities,
  snapshotBattleRanks,
} from "./server-push";
import { getSupabaseConfig } from "./supabase/config";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CLOUD_PROVIDERS = new Set<FitnessProviderId>([
  "strava",
  "garmin",
  "apple_health",
  "google_health",
  "whoop",
  "oura",
  "mock",
]);

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function serviceDb(): SupabaseClient | null {
  const { configured, supabaseUrl } = getSupabaseConfig();
  if (!configured || !serverEnv.supabaseServiceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const demoConnections = new Map<string, FitnessConnection>();
const demoTokens = new Map<string, StravaTokenSet>();

function demoKey(provider: FitnessProviderId, userId: string): string {
  return `${provider}:${userId}`;
}

function rowToConnection(
  userId: string,
  provider: FitnessProviderId,
  row: {
    status: FitnessConnection["status"];
    connected_at: string | null;
    last_sync_at: string | null;
    last_activity_at: string | null;
  },
): FitnessConnection {
  return {
    userId,
    provider,
    status: row.status,
    connectedAt: row.connected_at,
    lastSyncAt: row.last_sync_at,
    lastActivityAt: row.last_activity_at,
  };
}

/** Durable tokens + connection rows for one provider. Demo ids stay in memory. */
export function createProviderStore(provider: FitnessProviderId): StravaStore | undefined {
  const db = serviceDb();
  if (!db) return undefined;

  return {
    async getConnection(userId) {
      if (!isUuid(userId)) return demoConnections.get(demoKey(provider, userId)) ?? null;
      const { data, error } = await db
        .from("fitness_connections")
        .select("status, connected_at, last_sync_at, last_activity_at")
        .eq("user_id", userId)
        .eq("provider", provider)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return rowToConnection(userId, provider, data);
    },
    async setConnection(connection) {
      if (!isUuid(connection.userId)) {
        demoConnections.set(demoKey(provider, connection.userId), connection);
        return;
      }
      const { error } = await db.from("fitness_connections").upsert(
        {
          user_id: connection.userId,
          provider,
          status: connection.status,
          connected_at: connection.connectedAt,
          last_sync_at: connection.lastSyncAt ?? null,
          last_activity_at: connection.lastActivityAt ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,provider" },
      );
      if (error) throw new Error(error.message);
    },
    async deleteConnection(userId) {
      if (!isUuid(userId)) {
        demoConnections.delete(demoKey(provider, userId));
        return;
      }
      const { error } = await db
        .from("fitness_connections")
        .delete()
        .eq("user_id", userId)
        .eq("provider", provider);
      if (error) throw new Error(error.message);
    },
    async getTokens(userId) {
      if (!isUuid(userId)) return demoTokens.get(demoKey(provider, userId)) ?? null;
      const { data, error } = await db.rpc("read_fitness_tokens", {
        p_user_id: userId,
        p_provider: provider,
      });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.access_token || !row.refresh_token || !row.expires_at) return null;
      return {
        accessToken: row.access_token as string,
        refreshToken: row.refresh_token as string,
        expiresAt: Math.floor(new Date(row.expires_at as string).getTime() / 1000),
        athleteId: (row.athlete_external_id as string | null) ?? undefined,
      };
    },
    async setTokens(userId, tokens) {
      if (!isUuid(userId)) {
        demoTokens.set(demoKey(provider, userId), tokens);
        return;
      }
      const { error } = await db.rpc("store_fitness_tokens", {
        p_user_id: userId,
        p_provider: provider,
        p_access_token: tokens.accessToken,
        p_refresh_token: tokens.refreshToken,
        p_expires_at: new Date(tokens.expiresAt * 1000).toISOString(),
        p_athlete_external_id:
          tokens.athleteId != null ? String(tokens.athleteId) : null,
      });
      if (error) throw new Error(error.message);
    },
    async deleteTokens(userId) {
      if (!isUuid(userId)) {
        demoTokens.delete(demoKey(provider, userId));
        return;
      }
      const { error } = await db.rpc("delete_fitness_tokens", {
        p_user_id: userId,
        p_provider: provider,
      });
      if (error) throw new Error(error.message);
    },
  };
}

export function createDurableStravaStore(): StravaStore | undefined {
  return createProviderStore("strava");
}

export async function userIdForAthlete(
  provider: FitnessProviderId,
  athleteExternalId: string,
): Promise<string | null> {
  const db = serviceDb();
  if (!db) return null;
  const { data, error } = await db.rpc("user_id_for_fitness_athlete", {
    p_provider: provider,
    p_athlete_external_id: athleteExternalId,
  });
  if (error) throw new Error(error.message);
  return typeof data === "string" ? data : null;
}

export async function userIdForAccessToken(
  provider: FitnessProviderId,
  accessToken: string,
): Promise<string | null> {
  const db = serviceDb();
  if (!db) {
    for (const [key, tokens] of demoTokens) {
      if (key.startsWith(`${provider}:`) && tokens.accessToken === accessToken) {
        return key.slice(provider.length + 1);
      }
    }
    return null;
  }
  const { data, error } = await db.rpc("user_id_for_fitness_access_token", {
    p_provider: provider,
    p_access_token: accessToken,
  });
  if (error) throw new Error(error.message);
  return typeof data === "string" ? data : null;
}

async function recomputeMemberships(
  db: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data: memberships, error: memberError } = await db
    .from("battle_memberships")
    .select("battle_id")
    .eq("user_id", userId);
  if (memberError) throw new Error(memberError.message);
  for (const membership of memberships ?? []) {
    const beforeRanks = await snapshotBattleRanks(db, membership.battle_id);
    const { error: scoreError } = await db.rpc("recompute_battle_standings_internal", {
      p_battle_id: membership.battle_id,
    });
    if (scoreError) throw new Error(scoreError.message);
    const afterRanks = await snapshotBattleRanks(db, membership.battle_id);
    await notifyBattleRankChanges(db, userId, beforeRanks, afterRanks);
  }
}

async function buildActivityRows(
  db: SupabaseClient,
  userId: string,
  activities: ActivitySample[],
  provenance: "recorded" | "imported",
) {
  const { data: categories, error: categoryError } = await db
    .from("categories")
    .select("id, slug");
  if (categoryError) throw new Error(categoryError.message);
  const bySlug = new Map(
    (categories ?? []).map((row) => [row.slug as string, row.id as string]),
  );

  const table = db.from("activities") as unknown as {
    select?: (cols: string) => {
      eq: (col: string, val: string) => PromiseLike<{ data: Record<string, string | null>[] | null }> & {
        in?: (col: string, vals: string[]) => PromiseLike<{ data: Record<string, string | null>[] | null }>;
      };
    };
  };
  let existingRows: Record<string, string | null>[] = [];
  if (typeof table.select === "function") {
    const byUser = table.select("provider, external_id, disposition, disposition_reason").eq("user_id", userId);
    const externalIds = activities.map((a) => a.externalId);
    const query =
      typeof byUser.in === "function" && externalIds.length > 0 && externalIds.length <= 200
        ? byUser.in("external_id", externalIds)
        : byUser;
    existingRows = (await query).data ?? [];
  }
  const existingByKey = new Map(
    existingRows.map((r) => [`${r.provider}:${r.external_id}`, r]),
  );
  const mergedById = new Map(
    mergeActivities(
      [],
      activities.flatMap((a) => {
        const act = activityFromSample(a, provenance);
        return act ? [act] : [];
      }),
    ).map((a) => [a.id, a]),
  );

  const rows = activities.flatMap((activity) => {
    if (!CLOUD_PROVIDERS.has(activity.provider) || activity.provider === "mock") return [];
    const categoryId = bySlug.get(activity.categorySlug);
    if (!categoryId) return [];
    const sport = activity.categorySlug;
    const existing = existingByKey.get(`${activity.provider}:${activity.externalId}`);
    const merged = mergedById.get(activity.id);
    const disposition =
      existing?.disposition === "excluded" || merged?.disposition === "excluded"
        ? "excluded"
        : (existing?.disposition as "counted" | "pending" | undefined) ??
          (provenance === "imported" ? "pending" : "counted");
    const dispositionReason = existing?.disposition_reason ?? merged?.dispositionReason;
    const verified =
      disposition !== "excluded" &&
      provenance === "recorded" &&
      sport !== "strength" &&
      (activity.verified ?? activity.provider !== "garmin");
    return [
      {
        user_id: userId,
        provider: activity.provider,
        external_id: activity.externalId,
        category_id: categoryId,
        started_at: activity.startedAt,
        metric_value: activity.metricValue,
        moving_sec: activity.movingSec ?? null,
        avg_hr: activity.avgHr ?? null,
        raw_name: activity.rawName,
        summary_polyline: activity.summaryPolyline ?? null,
        detailed_polyline: activity.detailedPolyline ?? null,
        route_replay: activity.routeReplay == null ? null : normalizeRouteReplay(activity.routeReplay),
        best_efforts: activity.bestEfforts == null ? null : (normalizeBestEfforts(activity.bestEfforts, sport) ?? null),
        route_bounds: activity.routeBounds ?? null,
        elevation_gain_m: activity.elevationGainM ?? null,
        sport,
        distance_m: sport === "strength" ? 0 : Number(activity.metricValue ?? 0),
        verified: verified && !activity.journalOnly,
        journal_only: Boolean(activity.journalOnly),
        history_highlight: Boolean(activity.historyHighlight),
        history_imported: false,
        provenance,
        disposition,
        ...(dispositionReason ? { disposition_reason: dispositionReason } : {}),
        compete_key: activity.id,
        source_label: activity.provider,
      },
    ];
  });

  return { rows, existingByKey };
}

/** Persist repeatable highlight-only archive records without modifying Effort or standings. */
export async function persistHighlightActivities(
  userId: string,
  provider: FitnessProviderId,
  lease: string,
  activities: ActivitySample[],
): Promise<boolean> {
  const db = serviceDb();
  if (!db || !isUuid(userId)) return false;
  const normalized = activities.map((a) => ({ ...a, historyHighlight: true }));
  const { rows } = normalized.length
    ? await buildActivityRows(db, userId, normalized, "recorded")
    : { rows: [] };
  const { data, error } = await db.rpc("persist_highlight_activities", {
    p_user: userId,
    p_provider: provider,
    p_lease: lease,
    p_rows: rows,
  });
  if (error) throw new Error(error.message);
  return Boolean(data);
}

/** Persist one chunked batch of full-history workouts during an active initial import lease. */
export async function persistHistoryBatch(
  userId: string,
  provider: FitnessProviderId,
  lease: string,
  activities: ActivitySample[],
  baselineSince?: string,
): Promise<boolean> {
  const db = serviceDb();
  if (!db || !isUuid(userId)) return false;
  const normalized = activities.map((a) => ({ ...a, historyHighlight: false }));
  const { rows } = normalized.length
    ? await buildActivityRows(db, userId, normalized, "recorded")
    : { rows: [] };
  const mappedRows = rows.map((row) => ({
    ...row,
    history_imported: Boolean(baselineSince && row.started_at < baselineSince),
  }));
  const { data, error } = await db.rpc("upsert_fitness_history_batch", {
    p_user: userId,
    p_provider: provider,
    p_lease: lease,
    p_rows: mappedRows,
  });
  if (error) throw new Error(error.message);
  return Boolean(data);
}

/** Finalize a chunked full-history import and compute the 90-day Effort Boost. */
export async function completeHistoryImport(
  userId: string,
  lease: string,
  dailyHealth: { day: string; steps?: number | null }[] = [],
): Promise<false | HistoryEffortAward> {
  const db = serviceDb();
  if (!db || !isUuid(userId)) return false;
  const { data, error } = await db.rpc("complete_fitness_history_import", {
    p_user: userId,
    p_lease: lease,
    p_daily_health: dailyHealth,
  });
  if (error) throw new Error(error.message);
  if (data) await recomputeMemberships(db, userId).catch(console.error);
  return data ?? false;
}

/** Write synced samples and refresh battle scores. Returns false when skipped. */
export function persistSyncedActivities(
  userId: string, activities: ActivitySample[], provenance?: "recorded" | "imported",
): Promise<boolean>;
export function persistSyncedActivities(
  userId: string, activities: ActivitySample[], provenance: "recorded" | "imported", historyReviewLease: string,
): Promise<false | HistoryEffortAward>;
export async function persistSyncedActivities(
  userId: string,
  activities: ActivitySample[],
  provenance: "recorded" | "imported" = "recorded",
  historyReviewLease?: string,
): Promise<boolean | HistoryEffortAward> {
  const db = serviceDb();
  if (!db || !isUuid(userId) || activities.length === 0) return false;

  const { rows, existingByKey } = await buildActivityRows(db, userId, activities, provenance);
  if (rows.length === 0) return false;

  if (historyReviewLease) {
    const { data, error } = await db.rpc("confirm_fitness_history_with_boost", {
      p_user: userId, p_lease: historyReviewLease, p_rows: rows,
    });
    if (error) throw new Error(error.message);
    if (data) await recomputeMemberships(db, userId).catch(console.error);
    return data ?? false;
  }

  const { error } = await db.from("activities").upsert(rows, {
    onConflict: "user_id,provider,external_id",
  });
  if (error) throw new Error(error.message);
  await recomputeMemberships(db, userId);

  if (provenance === "recorded") {
    const freshKeys = new Set<string>();
    const newlySynced = rows
      .filter((row) => {
        if (row.disposition === "excluded") return false;
        const key = `${row.provider}:${row.external_id}`;
        if (existingByKey.has(key)) return false;
        freshKeys.add(key);
        return true;
      })
      .map((row) => ({
        provider: row.provider,
        externalId: row.external_id,
        sport: row.sport,
        startedAt: row.started_at,
        journalOnly: row.journal_only,
        distanceM: row.sport === "strength" ? 0 : Number(row.distance_m ?? 0),
        movingSec: Number(row.moving_sec ?? 0),
      }));
    if (newlySynced.length > 0) {
      const boardCutoff = new Date(
        Date.now() - 48 * 60 * 60 * 1000,
      ).toISOString();
      const { data: boardRows } = await db
        .from("activities")
        .select(
          "provider, external_id, sport, started_at, distance_m, moving_sec, compete_key, disposition",
        )
        .eq("user_id", userId)
        .gte("started_at", boardCutoff)
        .neq("disposition", "excluded");
      const priorBoard: Activity[] = [];
      for (const row of boardRows ?? []) {
        const key = `${row.provider}:${row.external_id}`;
        if (freshKeys.has(key)) continue;
        const activity = activityFromSample({
          id: String(row.compete_key ?? `${row.provider}-${row.external_id}`),
          provider: row.provider as ActivitySample["provider"],
          externalId: String(row.external_id),
          categorySlug: row.sport as ActivitySample["categorySlug"],
          startedAt: String(row.started_at),
          metricValue:
            row.sport === "strength"
              ? Number(row.moving_sec ?? 0)
              : Number(row.distance_m ?? 0),
          movingSec: Number(row.moving_sec ?? 0),
          rawName: String(row.sport),
        });
        if (activity) priorBoard.push(activity);
      }
      const toNotify = filterActivitiesForSyncNotification(
        newlySynced,
        priorBoard,
      );
      if (toNotify.length > 0) {
        await notifySyncedActivities(db, userId, toNotify);
      }
    }
  }
  return true;
}

export async function persistReadiness(
  userId: string,
  marks: ReadinessSample[],
): Promise<boolean> {
  const db = serviceDb();
  if (!db || !isUuid(userId) || marks.length === 0) return false;
  const rows = marks
    .filter((mark) => CLOUD_PROVIDERS.has(mark.provider) && mark.provider !== "mock")
    .map((mark) => ({
      user_id: userId,
      provider: mark.provider,
      external_id: mark.externalId,
      day: mark.day,
      score: mark.score,
    }));
  if (rows.length === 0) return false;
  const { error } = await db.from("readiness_marks").upsert(rows, {
    onConflict: "user_id,provider,external_id",
  });
  if (error) throw new Error(error.message);
  return true;
}

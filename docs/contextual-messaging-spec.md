# Contextual Messaging — Architecture & Schema Spec

**Status:** Implemented (Phases 1–3 stacked in PRs #1405, #1406, #1407)  
**Date:** December 24, 2026  
**Scope:** Platform-wide contextual user messaging, starting with post-sync Compete overtake phrases and designed so Crew messaging, general feed broadcasts, reactions, free-text, and moderation land cleanly via small additive migrations later.

---

## 1. Product Principles & Boundaries

1. **Always contextual — no DM inbox.** Messages belong to a product scope (`week_field` in v1; later `crew`, `special_event_*`, or `global`). There is no standalone 1-on-1 chat tab or friends list.
2. **Public to the scope.** Even when directed at specific rival(s), messages render publicly in that scope's shared feed showing the full phrase.
3. **Full synthetic-athlete parity.** Synthetic peers (`synth:<sport>:<n>` — deterministic and stable across weeks/fields in [synthetic-bank.ts](file:///Users/jerryliu/.gemini/antigravity/worktrees/fitness-battle/contextual_messaging_schema_design/packages/shared/src/matching/synthetic-bank.ts)) are treated identically to real users across schema, validation, deduplication, and feed rendering. Nullable `*_user_id` UUID columns exist strictly for Postgres FK integrity, live profile hydration, and push routing — never for business-logic branching.
4. **Feed always, push reciprocal (designed to address App Store 5.1.1(v)).** Push notification permission is **never** a prerequisite for sending a message. Anyone can send an overtake phrase and have it appear in the Compete feed. A push notification is dispatched **only when both sender and recipient** meet live push eligibility. Senders are never told whether a push notification was delivered.
5. **Gamified one-way loop in v1.** Receiving an overtake phrase does not open a reply box — the way to talk back is to overtake them back. Threading (`parent_id`) is deferred until two-way replies are an actual product requirement.
6. **Dedicated in-moment overtake trigger.** In v1, the overtake phrase picker lives exclusively inside the post-sync overtake reveal (`FloatingCoreMoment`). Dismissing the reveal removes the UI prompt (a UX restriction backed by per-event deduplication and a receipt expiry window on the backend).
7. **Presets only in v1.** Client submits only `{ overtakeReceiptId, presetKey }`. The server resolves canonical phrase text from `@fitness-battle/shared`. Dedicated reporting (`message_reports`) and free-text moderation are deferred until free-text (or store review) requires them; existing app-level blocking and administrative soft-delete (`deleted_at`) remain active.
8. **Reactions stay separate.** 1-tap cheers/reactions remain distinct tables from chronological `contextual_messages`.

---

## 2. Database Schema (v1)

All migrations are **additive-only** under `supabase/migrations/`.

### 2.1 Additive Column on `public.overtake_receipts`

Bind every newly created overtake receipt directly to its `week_fields.id` (populated in `save_compete_account_with_overtakes`) so messaging never fuzzy-matches on `(sport, periodStart)`:

```sql
alter table public.overtake_receipts
  add column if not exists field_id uuid references public.week_fields(id) on delete set null;
```

### 2.2 `public.contextual_messages`

One row per sent message (supports targeted 1-to-1, multi-overtake, and future 0-recipient broadcasts):

```sql
create table public.contextual_messages (
  id uuid primary key default gen_random_uuid(),

  -- Scope (container & RLS boundary; v1 supports 'week_field' only)
  scope_type text not null
    check (scope_type in ('week_field', 'crew', 'special_event_heat', 'special_event_edition')),
  scope_id uuid not null,

  -- Sender (canonical athlete ID for business logic; nullable FK for Postgres integrity/joins)
  sender_athlete_id text not null check (char_length(trim(sender_athlete_id)) between 1 and 120),
  sender_user_id uuid references public.profiles(id) on delete cascade,

  -- Event anchor & server-derived structural context (no PII display names)
  trigger_type text not null
    check (trigger_type in ('overtake', 'crew_activity', 'manual')),
  trigger_ref_id text,
  context jsonb not null default '{}'::jsonb,

  -- Content (nullable preset_key distinguishes presets from future free-text; body stores snapshot)
  preset_key text,
  body text not null check (char_length(trim(body)) between 1 and 500),

  -- Soft-delete (enables admin or future user removal without losing dedupe history)
  deleted_at timestamptz,
  created_at timestamptz not null default now(),

  constraint contextual_messages_sender_consistency check (
    sender_user_id is null or sender_athlete_id = sender_user_id::text
  )
);

-- Primary feed read path per scope
create index contextual_messages_scope_feed_idx
  on public.contextual_messages (scope_type, scope_id, created_at desc)
  where deleted_at is null;

-- Fast idempotency lookup on overtake receipt retries
create index contextual_messages_trigger_ref_idx
  on public.contextual_messages (trigger_ref_id)
  where trigger_ref_id is not null;
```

**Why keep `context jsonb` (server-derived, no PII)?**
- `overtake_receipts` RLS is `user_id = auth.uid()` — other athletes in the field cannot read your receipts.
- Storing a minimal server-derived snapshot `{ sport, fromPlace, toPlace }` on `contextual_messages` lets `GET /api/messages` render the feed for every member of the field in one query without joining `overtake_receipts` under `service_role`.
- Display names and avatars are **never** stored in `context`; they are hydrated at read time from `profiles` and the synthetic bank (falling back to `"Former athlete"` if a recipient account is deleted).

### 2.3 `public.contextual_message_recipients`

Zero, one, or many recipients per message:
- **0 rows:** Scope-wide broadcast / general feed post (Phase 2+).
- **1 row:** Single overtake or future per-rival overtake phrase.
- **N rows:** Multi-overtake phrase tagging all overtaken rivals at once (v1 default).

```sql
create table public.contextual_message_recipients (
  message_id uuid not null references public.contextual_messages(id) on delete cascade,
  recipient_athlete_id text not null check (char_length(trim(recipient_athlete_id)) between 1 and 120),
  recipient_user_id uuid references public.profiles(id) on delete set null,
  trigger_dedupe_key text,
  created_at timestamptz not null default now(),

  primary key (message_id, recipient_athlete_id),
  constraint contextual_message_recipients_consistency check (
    recipient_user_id is null or recipient_athlete_id = recipient_user_id::text
  )
);

-- Guarantees at most 1 message per overtaken athlete per overtake event,
-- whether sent as 1 combined message tagging N rivals OR N individual messages.
create unique index contextual_message_recipients_trigger_dedupe_idx
  on public.contextual_message_recipients (trigger_dedupe_key, recipient_athlete_id)
  where trigger_dedupe_key is not null;

-- Supports FK maintenance and future recipient-scoped queries
create index contextual_message_recipients_user_idx
  on public.contextual_message_recipients (recipient_user_id, created_at desc)
  where recipient_user_id is not null;
```

**Soft-delete vs. dedupe:** Setting `deleted_at` on `contextual_messages` intentionally leaves `trigger_dedupe_key` intact on `contextual_message_recipients`, preventing delete-and-resend push spam on the same overtake.

### 2.4 Explicitly Deferred to Future Additive Migrations

None of these require rewriting the two core tables when added later (nullable or `DEFAULT` column additions in Postgres are instant metadata-only operations):
- `visibility`, `parent_id`, `edited_at`, `read_at`, `contextual_messages_sender_idx`
- `message_reports` & `moderation_status` (add when free-text or a UI report action launches)
- `message_reactions` table (separate sibling table when reactions launch)
- `scope_type = 'global'` (small `ALTER CONSTRAINT` when global feed posts launch)
- Cursor pagination (`before=<iso>`) & realtime subscriptions

---

## 3. Security, RLS & Blocking

### 3.1 Single Clear Trust Boundary

```
Client ({ overtakeReceiptId, presetKey })
  → POST /api/messages (auth, approved preset lookup)
  → service_role RPC: send_contextual_message (receipt ownership, field membership, block filtering, idempotent dedupe)
  → Existing deliverNotificationToUser (sender+recipient push reciprocity, outbox + dedupe, concurrent Expo Push)
```

Direct client `INSERT`/`UPDATE`/`DELETE` are revoked on both tables.

### 3.2 Bidirectional Block Helper & Inline `SELECT` RLS

Because `public.athlete_blocks` RLS only lets a user read rows where `blocker_id = auth.uid()`, an inline RLS policy querying `athlete_blocks` directly would miss the reverse direction (`blocked_id = auth.uid()`). A tiny `SECURITY DEFINER` helper solves this cleanly without exposing block rows:

```sql
create or replace function private.is_blocked_with_viewer(p_other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.athlete_blocks b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_other_id)
       or (b.blocker_id = p_other_id and b.blocked_id = (select auth.uid()))
  );
$$;

revoke all on function private.is_blocked_with_viewer(uuid) from public, anon;
grant execute on function private.is_blocked_with_viewer(uuid) to authenticated;
```

```sql
alter table public.contextual_messages enable row level security;
alter table public.contextual_message_recipients enable row level security;

revoke all on public.contextual_messages from anon, authenticated;
revoke all on public.contextual_message_recipients from anon, authenticated;
grant select on public.contextual_messages to authenticated;
grant select on public.contextual_message_recipients to authenticated;

create policy contextual_messages_select on public.contextual_messages
  for select to authenticated
  using (
    deleted_at is null
    and scope_type = 'week_field'
    and exists (
      select 1
      from public.week_fields f
      where f.id = contextual_messages.scope_id
        and (select auth.uid()) = any(f.member_ids)
        and (f.crew_id is null or private.is_active_crew_member(f.crew_id))
    )
    and (
      sender_user_id is null
      or sender_user_id = (select auth.uid())
      or not private.is_blocked_with_viewer(sender_user_id)
    )
  );

create policy contextual_message_recipients_select on public.contextual_message_recipients
  for select to authenticated
  using (
    exists (
      select 1
      from public.contextual_messages m
      where m.id = contextual_message_recipients.message_id
    )
  );
```

**Blocking behavior (write-time + read-time):**
- **Write-time (`send_contextual_message`):** Exclude any overtaken recipient who has a live bidirectional `athlete_blocks` row with the sender. If no eligible recipients remain, do not publish the message and return a neutral `'unavailable'` error without identifying who blocked whom. This prevents publicly targeting a blocked athlete to third parties.
- **Read-time (RLS):** Live bidirectional `private.is_blocked_with_viewer()` hides messages between blocked users. *(If a user blocks a sender after a message was already published, third parties can still see the historical message — accepted for v1 rather than adding retroactive recipient filtering.)*

---

## 4. Push Reciprocity & Delivery

### 4.1 Feed-Always, Push-Reciprocal Matrix

| Sender push eligible | Recipient push eligible | Appears in feed | Push sent |
| --- | --- | --- | --- |
| On | On | Yes | Yes |
| On | Off | Yes | No |
| Off | On | Yes | No |
| Off | Off | Yes | No |

- **No hard send gate:** Users with notifications disabled can still send phrases to the Compete feed.
- **Reciprocity check at push dispatch:** Before fanning out pushes in `POST /api/messages`, check whether the **sender** is reachable via live push using the exact same helper as `deliverNotificationToUser(..., { requireLive: true })` (`loadRemoteNotificationState` → `canDeliverNotification(prefs, "rival_moves")` AND `liveTokens(devices, prefs).length > 0`, which checks `stub = false` and live Expo token). If the sender is not live-push eligible, skip dispatching pushes and return `201 { message }` normally.
- **Client token self-healing:** Reuse the existing mobile push registration lifecycle — whenever OS notification permission is `'granted'` on a physical device, keep `push_devices` refreshed automatically on app open.

### 4.2 Concurrent Best-Effort Push Dispatch

- When the sender is live-push eligible and a **new** message was created (not an idempotent retry), `POST /api/messages` resolves `senderName` from `profiles` (fallback `"A rival"`) and fans out `deliverNotificationToUser(serviceDb, recipientUserId, payload, { requireLive: true, dedupeKey })` across all real recipients concurrently via `Promise.allSettled(...)`.
- **Category:** Reuses `rival_moves` (shared toggle in `notification_preferences` and `notification_outbox`).
- **Dedupe key:** `"msg:" + message.id + ":" + recipientUserId` (uses existing `notification_outbox_user_dedupe_key_idx`).
- **Payload:**
  - `category`: `"rival_moves"`
  - `title`: `"{senderName} passed you"`
  - `body`: `"{presetBody}"`
  - `path`: `"/(tabs)/arena?sport={sport}"` *(include `fieldId` param if arena route supports it)*
- **Best-effort:** Wrap the entire post-commit notification block (sender eligibility check, `profiles` name lookup, and `Promise.allSettled` Expo dispatch) in a `try/catch` so no notification failure can ever turn a created message into an API error, and delivery status is never exposed to the sender.

---

## 5. RPC & API Contracts

### 5.1 Database RPC: `public.send_contextual_message(...)`

`SECURITY INVOKER` (matching `save_compete_account_with_overtakes`), `set search_path = ''`, revoked from `public`, `anon`, and `authenticated`, granted **strictly to `service_role`**.

**Signature:**
```sql
create or replace function public.send_contextual_message(
  p_sender_user_id uuid,
  p_overtake_receipt_id uuid,
  p_preset_key text,
  p_body text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
```

**Atomic validation, idempotency & writes:**
1. Verify `current_user in ('service_role', 'postgres')`.
2. Verify `p_preset_key` and `p_body` are non-empty.
3. Load `public.overtake_receipts` by `p_overtake_receipt_id` **`for update`** (serializing concurrent double-taps against the idempotency check):
   - Must belong to `p_sender_user_id` and have `field_id is not null`.
4. Load `public.week_fields` by `receipt.field_id`:
   - Sender must be an active member (`p_sender_user_id = any(member_ids)` and departed-crew guard).
   - Eligibility window: `week_end + interval '24 hours' > statement_timestamp()` *(intentional v1 trade-off paired with UI-only reveal dismissal)*.
5. **Idempotent retry check:** Check if a non-deleted message already exists for `(trigger_type = 'overtake', trigger_ref_id = receipt.id::text, sender_user_id = p_sender_user_id)`:
   - If found with the **same `p_preset_key`**: return `{ created: false, message, recipients }` (no error, no duplicate push).
   - If found with a **different `p_preset_key`**: raise `'already_sent'` (mapped to `409 Conflict` by the API).
   - Also catch `unique_violation` (`23505`) on `contextual_message_recipients_trigger_dedupe_idx` and map it to `'already_sent'` (handles retries on a receipt whose prior message was soft-deleted).
6. Extract deduplicated overtaken athlete IDs from `receipt.moment->'plan'->'overtakenIds'`, filtering to:
   - Valid field roster members (`member_ids` as text OR `synthetic_ids`)
   - Not equal to `p_sender_user_id::text`
   - Not bidirectionally blocked in `public.athlete_blocks` with `p_sender_user_id`
   - If zero eligible recipients remain, raise `'unavailable'` (neutral error, no block leakage).
7. Derive structural `context` JSONB from `receipt.moment` (`sport`, `fromPlace`, `toPlace`).
8. Insert into `public.contextual_messages` (`scope_type = 'week_field'`, `scope_id = receipt.field_id`, `trigger_type = 'overtake'`, `trigger_ref_id = receipt.id::text`, `preset_key = p_preset_key`, `body = p_body`).
9. Insert into `public.contextual_message_recipients` with `recipient_user_id = case when athlete_id = any(member_ids_text) then athlete_id::uuid else null end` and `trigger_dedupe_key = 'overtake:' || receipt.id::text || ':' || p_sender_user_id::text`.
10. Return `{ created: true, message, recipients }`.

### 5.2 Web API Routes (`apps/web/src/app/api/messages/route.ts`)

- **`GET /api/messages?scopeType=week_field&scopeId=<uuid>&limit=50`**
  - Authenticates caller and queries `contextual_messages` + `contextual_message_recipients` under the caller's Supabase client (enforcing RLS; single `limit=50` query, no cursor pagination needed for an 8-person weekly field).
  - Hydrates sender and recipient display names/avatars from `profiles` (verify `profiles` RLS allows reading co-field members; otherwise project `id, display_name, avatar_url` via `service_role` strictly for IDs already returned by the RLS-filtered messages) + `@fitness-battle/shared` synthetic bank (`"Former athlete"` fallback if deleted).
- **`POST /api/messages`**
  - Request body: `{ overtakeReceiptId: string, presetKey: string }`
  - Authenticates caller (`resolveRequestUserId`).
  - Validates `presetKey` against `@fitness-battle/shared` (`trigger === "overtake"`) and resolves canonical `body`.
  - Calls `serviceDb.rpc("send_contextual_message", { p_sender_user_id: userId, p_overtake_receipt_id, p_preset_key, p_body })`.
    - Maps `'already_sent'` → `409 Conflict`; `'unavailable'` / invalid receipt → `400`/`404`.
  - If `result.created === true` and sender is live-push eligible (`canDeliverNotification` + `liveTokens`), fans out `deliverNotificationToUser` concurrently via `Promise.allSettled(...)` to all real recipients.
  - Returns `201 { message }` on create, or `200 { message }` on idempotent retry (no push delivery metadata).

---

## 6. Shared Preset Catalog (`@fitness-battle/shared`)

Platform-agnostic module (`packages/shared/src/contextual-messages.ts`):

```ts
export type MessageScopeType =
  | "week_field"
  | "crew"
  | "special_event_heat"
  | "special_event_edition";

export type MessageTriggerType = "overtake" | "crew_activity" | "manual";

export type MessageTone = "motivate" | "tease" | "respect";

export interface MessagePreset {
  key: string;
  trigger: MessageTriggerType;
  tone: MessageTone;
  label: string;
  body: string;
}
```

**Final v1 Overtake Presets (4 playful competitive + 2 encouraging/respectful, sport- and day-agnostic):**

| `key` | `tone` | `body` |
| --- | --- | --- |
| `overtake_catch_me` | `tease` | "Catch me if you can." |
| `overtake_on_your_left` | `tease` | "On your left." |
| `overtake_your_move` | `tease` | "Your move." |
| `overtake_chase_is_on` | `tease` | "The chase is on." |
| `overtake_keep_pushing` | `motivate` | "Keep pushing!" |
| `overtake_respect` | `respect` | "Tough one to pass. Respect." |

---

## 7. End-to-End UX & Feed Integration (v1)

### 7.1 Post-Sync Overtake Reveal (`FloatingCoreMoment`)
1. Workout syncs → `save_compete_account_with_overtakes` creates an `overtake_receipts` row with exact `field_id`.
2. User opens the app and watches `FloatingCoreMoment`.
3. **UI eligibility guard:** Show the 6 preset phrase chips inside `FloatingCoreMoment` only when:
   - `receipt.fieldId != null` *(guards pre-migration receipts)*
   - `overtakenIds.length > 0`
   - `week_end + 24h > now()`
4. Tapping a phrase posts `{ overtakeReceiptId, presetKey }` to `POST /api/messages` (idempotent on retry) and shows a clean sent confirmation; dismissing `FloatingCoreMoment` closes the opportunity without leaving any prompt behind on the Compete feed.

### 7.2 Compete Feed Integration
- Render `GET /api/messages?scopeType=week_field&scopeId=<fieldId>` as **standalone chronological feed items** merged by timestamp alongside `competitionActivityLog()` in [competition-activity-log.ts](file:///Users/jerryliu/.gemini/antigravity/worktrees/fitness-battle/contextual_messaging_schema_design/packages/shared/src/competition-activity-log.ts).
- **Presentation:** Show the full preset phrase publicly (e.g., `Alex · To Maya & Leo · 2m ago — "Your move." — After gaining 2 positions`).

---

## 8. Phased Roadmap

| Phase | Capabilities | Additive Changes |
| --- | --- | --- |
| **Phase 1 (MVP)** | Overtake preset phrases inside `FloatingCoreMoment` (1 phrase tagging all eligible overtaken rivals); public to `week_field` feed showing full phrase; feed-always + reciprocal live push via `deliverNotificationToUser` (`rival_moves` toggle); full synthetic parity; live bidirectional `athlete_blocks` on write and read; idempotent retries. | 1 small migration (`overtake_receipts.field_id`, `contextual_messages`, `contextual_message_recipients`, `private.is_blocked_between`, inline RLS, `send_contextual_message`); 1 API route file (`GET`/`POST /api/messages`); shared preset module. |
| **Phase 2 (Expansion)** | Optional per-rival selection (`recipientAthleteIds` param); general Compete feed broadcasts (`recipient = []`, `trigger_type = 'manual'`); Crew page wall & event-triggered messages (`scope_type = 'crew'`); optional dedicated `messages` notification toggle; optional `message_reactions` table. | Enable `'crew'` in RLS & API; optional additive `message_reactions` table & `notification_preferences.messages` column. Zero core table rewrites. |
| **Phase 3 (Free-Text & Two-Way)** | Free-text messages (`preset_key = null`) with `message_reports`, `moderation_status`, profanity/rate-limit filtering, and admin review; optional `parent_id` threaded replies; optional `global` scope. | Additive columns/table (`message_reports`, `moderation_status`, `parent_id`). Zero core table rewrites. |

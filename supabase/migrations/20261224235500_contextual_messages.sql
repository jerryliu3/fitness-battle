-- Contextual Messaging v1:
-- - Bind overtake_receipts directly to week_fields via field_id
-- - Two core tables: contextual_messages + contextual_message_recipients
-- - 1-arg bidirectional block helper + non-recursive inline SELECT RLS
-- - service_role-only send_contextual_message RPC with FOR UPDATE idempotency

alter table public.overtake_receipts
  add column if not exists field_id uuid references public.week_fields(id) on delete set null;

create or replace function public.save_compete_account_with_overtakes(
  p_user_id uuid,
  p_state jsonb,
  p_activities jsonb,
  p_readiness jsonb,
  p_expected_updated_at timestamptz,
  p_expected_receipts bigint,
  p_computed_at timestamptz,
  p_baselines jsonb,
  p_moments jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  committed timestamptz;
  m jsonb;
  awarded integer := 0;
  total integer;
  v_field_id uuid;
  v_receipt_id uuid;
  v_receipts jsonb := '[]'::jsonb;
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'server_required';
  end if;
  -- Same account lock and revision check as the existing save. A competing writer
  -- invalidates the entire transaction, including receipts and lifetime changes.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  committed := public.save_compete_account_server(
    p_user_id, p_state, p_activities, p_readiness,
    p_expected_updated_at, p_expected_receipts, p_computed_at
  );
  for m in select value from jsonb_array_elements(p_moments) loop
    if jsonb_array_length(m->'plan'->'overtakenIds') > 0 then
      v_field_id := case
        when (m->>'fieldId') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          then (m->>'fieldId')::uuid
        else null
      end;
      insert into public.overtake_receipts (user_id, account_revision, sport, count, moment, field_id)
      values (
        p_user_id,
        committed,
        m->>'sport',
        jsonb_array_length(m->'plan'->'overtakenIds'),
        m,
        v_field_id
      )
      returning id into v_receipt_id;
      v_receipts := v_receipts || jsonb_build_array(
        jsonb_build_object('id', v_receipt_id, 'sport', m->>'sport', 'fieldId', v_field_id)
      );
      awarded := awarded + jsonb_array_length(m->'plan'->'overtakenIds');
    end if;
  end loop;
  update public.profiles
  set lifetime_overtakes = lifetime_overtakes + awarded
  where id = p_user_id
  returning lifetime_overtakes into total;
  insert into private.compete_overtake_baselines (user_id, baseline_key, value)
  select p_user_id, b->>'key', b->>'value'
  from jsonb_array_elements(p_baselines) b
  on conflict (user_id, baseline_key) do update set value = excluded.value;
  return jsonb_build_object(
    'updatedAt', committed,
    'lifetimeOvertakes', total,
    'overtakes', awarded,
    'receipts', v_receipts
  );
end;
$$;

revoke all on function public.save_compete_account_with_overtakes(uuid, jsonb, jsonb, jsonb, timestamptz, bigint, timestamptz, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_compete_account_with_overtakes(uuid, jsonb, jsonb, jsonb, timestamptz, bigint, timestamptz, jsonb, jsonb) to service_role;

create table public.contextual_messages (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null
    check (scope_type in ('week_field', 'crew', 'special_event_heat', 'special_event_edition')),
  scope_id uuid not null,
  sender_athlete_id text not null check (char_length(trim(sender_athlete_id)) between 1 and 120),
  sender_user_id uuid references public.profiles(id) on delete cascade,
  trigger_type text not null
    check (trigger_type in ('overtake', 'crew_activity', 'manual')),
  trigger_ref_id text,
  context jsonb not null default '{}'::jsonb,
  preset_key text,
  body text not null check (char_length(trim(body)) between 1 and 500),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint contextual_messages_sender_consistency check (
    sender_user_id is null or sender_athlete_id = sender_user_id::text
  )
);

create index contextual_messages_scope_feed_idx
  on public.contextual_messages (scope_type, scope_id, created_at desc)
  where deleted_at is null;

create index contextual_messages_trigger_ref_idx
  on public.contextual_messages (trigger_ref_id)
  where trigger_ref_id is not null;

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

create unique index contextual_message_recipients_trigger_dedupe_idx
  on public.contextual_message_recipients (trigger_dedupe_key, recipient_athlete_id)
  where trigger_dedupe_key is not null;

create index contextual_message_recipients_user_idx
  on public.contextual_message_recipients (recipient_user_id, created_at desc)
  where recipient_user_id is not null;

-- 1-arg helper pinned to auth.uid() so clients cannot probe arbitrary user pairs.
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

alter table public.contextual_messages enable row level security;
alter table public.contextual_message_recipients enable row level security;

revoke all on public.contextual_messages from anon, authenticated;
revoke all on public.contextual_message_recipients from anon, authenticated;
grant select on public.contextual_messages to authenticated;
grant select on public.contextual_message_recipients to authenticated;
grant all on public.contextual_messages to service_role;
grant all on public.contextual_message_recipients to service_role;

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
as $$
declare
  v_receipt public.overtake_receipts;
  v_field public.week_fields;
  v_existing public.contextual_messages;
  v_existing_recipients jsonb;
  v_member_texts text[];
  v_recipient_ids text[];
  v_context jsonb;
  v_message public.contextual_messages;
  v_dedupe_key text;
  v_recipients jsonb;
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'server_required';
  end if;
  if p_sender_user_id is null or p_overtake_receipt_id is null then
    raise exception 'invalid_request';
  end if;
  if p_preset_key is null or char_length(trim(p_preset_key)) = 0
     or p_body is null or char_length(trim(p_body)) = 0 then
    raise exception 'invalid_preset';
  end if;

  select *
  into v_receipt
  from public.overtake_receipts
  where id = p_overtake_receipt_id
    and user_id = p_sender_user_id
  for update;

  if not found or v_receipt.field_id is null then
    raise exception 'receipt_not_found';
  end if;

  select *
  into v_field
  from public.week_fields
  where id = v_receipt.field_id;

  if not found or not (p_sender_user_id = any(v_field.member_ids)) then
    raise exception 'not_in_field';
  end if;

  if v_field.crew_id is not null and not exists (
    select 1
    from public.crew_members cm
    where cm.crew_id = v_field.crew_id
      and cm.user_id = p_sender_user_id
      and cm.status = 'active'
  ) then
    raise exception 'not_in_field';
  end if;

  if v_field.week_end + interval '24 hours' <= statement_timestamp() then
    raise exception 'receipt_expired';
  end if;

  -- Idempotent retry check (serialized by FOR UPDATE above)
  select *
  into v_existing
  from public.contextual_messages
  where trigger_type = 'overtake'
    and trigger_ref_id = v_receipt.id::text
    and sender_user_id = p_sender_user_id
    and deleted_at is null
  limit 1;

  if found then
    if v_existing.preset_key is distinct from p_preset_key then
      raise exception 'already_sent';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'athleteId', r.recipient_athlete_id,
      'userId', r.recipient_user_id
    ) order by r.created_at, r.recipient_athlete_id), '[]'::jsonb)
    into v_existing_recipients
    from public.contextual_message_recipients r
    where r.message_id = v_existing.id;

    return jsonb_build_object(
      'created', false,
      'message', jsonb_build_object(
        'id', v_existing.id,
        'scopeType', v_existing.scope_type,
        'scopeId', v_existing.scope_id,
        'senderAthleteId', v_existing.sender_athlete_id,
        'senderUserId', v_existing.sender_user_id,
        'triggerType', v_existing.trigger_type,
        'triggerRefId', v_existing.trigger_ref_id,
        'presetKey', v_existing.preset_key,
        'body', v_existing.body,
        'context', v_existing.context,
        'createdAt', v_existing.created_at
      ),
      'recipients', v_existing_recipients
    );
  end if;

  select coalesce(array_agg(m::text), '{}'::text[])
  into v_member_texts
  from unnest(v_field.member_ids) m;

  -- Extract ordered, deduplicated, eligible overtaken athletes (real + synthetic),
  -- excluding self and any bidirectionally blocked real users.
  with raw_ids as (
    select val as athlete_id, min(ord) as first_ord
    from jsonb_array_elements_text(coalesce(v_receipt.moment->'plan'->'overtakenIds', '[]'::jsonb))
      with ordinality as t(val, ord)
    where val is not null and char_length(trim(val)) > 0
    group by val
  )
  select coalesce(array_agg(r.athlete_id order by r.first_ord), '{}'::text[])
  into v_recipient_ids
  from raw_ids r
  where r.athlete_id <> p_sender_user_id::text
    and (r.athlete_id = any(v_member_texts) or r.athlete_id = any(v_field.synthetic_ids))
    and (
      not (r.athlete_id = any(v_member_texts))
      or not exists (
        select 1
        from public.athlete_blocks b
        where (b.blocker_id = p_sender_user_id and b.blocked_id = r.athlete_id::uuid)
           or (b.blocker_id = r.athlete_id::uuid and b.blocked_id = p_sender_user_id)
      )
    );

  if cardinality(v_recipient_ids) = 0 then
    raise exception 'unavailable';
  end if;

  v_context := jsonb_strip_nulls(jsonb_build_object(
    'sport', v_receipt.sport,
    'fromPlace', (v_receipt.moment->'plan'->>'rankBefore')::integer,
    'toPlace', (v_receipt.moment->'plan'->>'rankAfter')::integer
  ));

  v_dedupe_key := 'overtake:' || v_receipt.id::text || ':' || p_sender_user_id::text;

  begin
    insert into public.contextual_messages (
      scope_type, scope_id, sender_athlete_id, sender_user_id,
      trigger_type, trigger_ref_id, context, preset_key, body
    )
    values (
      'week_field', v_receipt.field_id, p_sender_user_id::text, p_sender_user_id,
      'overtake', v_receipt.id::text, v_context, trim(p_preset_key), trim(p_body)
    )
    returning * into v_message;

    insert into public.contextual_message_recipients (
      message_id, recipient_athlete_id, recipient_user_id, trigger_dedupe_key
    )
    select
      v_message.id,
      rid,
      case when rid = any(v_member_texts) then rid::uuid else null end,
      v_dedupe_key
    from unnest(v_recipient_ids) rid;
  exception
    when unique_violation then
      raise exception 'already_sent';
  end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'athleteId', r.recipient_athlete_id,
    'userId', r.recipient_user_id
  ) order by r.created_at, r.recipient_athlete_id), '[]'::jsonb)
  into v_recipients
  from public.contextual_message_recipients r
  where r.message_id = v_message.id;

  return jsonb_build_object(
    'created', true,
    'message', jsonb_build_object(
      'id', v_message.id,
      'scopeType', v_message.scope_type,
      'scopeId', v_message.scope_id,
      'senderAthleteId', v_message.sender_athlete_id,
      'senderUserId', v_message.sender_user_id,
      'triggerType', v_message.trigger_type,
      'triggerRefId', v_message.trigger_ref_id,
      'presetKey', v_message.preset_key,
      'body', v_message.body,
      'context', v_message.context,
      'createdAt', v_message.created_at
    ),
    'recipients', v_recipients
  );
end;
$$;

revoke all on function public.send_contextual_message(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.send_contextual_message(uuid, uuid, text, text) to service_role;

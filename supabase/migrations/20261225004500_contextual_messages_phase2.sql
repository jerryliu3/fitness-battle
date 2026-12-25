-- Contextual Messaging Phase 2:
-- - Enable 'crew' scope in contextual_messages SELECT RLS
-- - Add optional p_recipient_athlete_ids filtering on send_contextual_message
-- - Add service_role-only send_scope_broadcast_message for week_field & crew presets
-- - Add sibling message_reactions table + authenticated toggle_message_reaction RPC

drop policy if exists contextual_messages_select on public.contextual_messages;
create policy contextual_messages_select on public.contextual_messages
  for select to authenticated
  using (
    deleted_at is null
    and (
      (
        scope_type = 'week_field'
        and exists (
          select 1
          from public.week_fields f
          where f.id = contextual_messages.scope_id
            and (select auth.uid()) = any(f.member_ids)
            and (f.crew_id is null or private.is_active_crew_member(f.crew_id))
        )
      )
      or (
        scope_type = 'crew'
        and private.is_active_crew_member(scope_id)
      )
    )
    and (
      sender_user_id is null
      or sender_user_id = (select auth.uid())
      or not private.is_blocked_with_viewer(sender_user_id)
    )
  );

-- Extend send_contextual_message with optional p_recipient_athlete_ids (default null = all overtaken).
drop function if exists public.send_contextual_message(uuid, uuid, text, text);
create or replace function public.send_contextual_message(
  p_sender_user_id uuid,
  p_overtake_receipt_id uuid,
  p_preset_key text,
  p_body text,
  p_recipient_athlete_ids text[] default null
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
  v_existing_ids text[];
  v_requested_sorted text[];
  v_existing_recipients jsonb;
  v_member_texts text[];
  v_requested text[];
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

  select coalesce(array_agg(m::text), '{}'::text[])
  into v_member_texts
  from unnest(v_field.member_ids) m;

  if p_recipient_athlete_ids is not null and cardinality(p_recipient_athlete_ids) > 0 then
    select coalesce(array_agg(distinct trim(x)), '{}'::text[])
    into v_requested
    from unnest(p_recipient_athlete_ids) x
    where x is not null and char_length(trim(x)) > 0;
  else
    v_requested := null;
  end if;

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
    and (v_requested is null or r.athlete_id = any(v_requested))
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

  -- Idempotent retry check: only return existing message when preset AND exact recipient set match.
  -- Partial overlap or mismatched preset raises 'already_sent'.
  select m.*
  into v_existing
  from public.contextual_messages m
  where m.trigger_type = 'overtake'
    and m.trigger_ref_id = v_receipt.id::text
    and m.sender_user_id = p_sender_user_id
    and m.deleted_at is null
    and exists (
      select 1
      from public.contextual_message_recipients r
      where r.message_id = m.id
        and r.recipient_athlete_id = any(v_recipient_ids)
    )
  order by m.created_at desc
  limit 1;

  if found then
    select coalesce(array_agg(r.recipient_athlete_id order by r.recipient_athlete_id), '{}'::text[])
    into v_existing_ids
    from public.contextual_message_recipients r
    where r.message_id = v_existing.id;

    select coalesce(array_agg(x order by x), '{}'::text[])
    into v_requested_sorted
    from unnest(v_recipient_ids) x;

    if v_existing.preset_key is distinct from trim(p_preset_key)
       or v_existing_ids is distinct from v_requested_sorted then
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

revoke all on function public.send_contextual_message(uuid, uuid, text, text, text[]) from public, anon, authenticated;
grant execute on function public.send_contextual_message(uuid, uuid, text, text, text[]) to service_role;

-- Broadcast preset message to a week_field or crew (0 recipients, manual trigger).
create or replace function public.send_scope_broadcast_message(
  p_sender_user_id uuid,
  p_scope_type text,
  p_scope_id uuid,
  p_preset_key text,
  p_body text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field public.week_fields;
  v_crew_name text;
  v_context jsonb := '{}'::jsonb;
  v_message public.contextual_messages;
  v_notify_user_ids uuid[] := '{}'::uuid[];
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'server_required';
  end if;
  if p_sender_user_id is null or p_scope_id is null or p_scope_type not in ('week_field', 'crew') then
    raise exception 'invalid_request';
  end if;
  if p_preset_key is null or char_length(trim(p_preset_key)) = 0
     or p_body is null or char_length(trim(p_body)) = 0 then
    raise exception 'invalid_preset';
  end if;

  if p_scope_type = 'week_field' then
    select * into v_field from public.week_fields where id = p_scope_id;
    if not found or not (p_sender_user_id = any(v_field.member_ids)) then
      raise exception 'not_in_scope';
    end if;
    if v_field.crew_id is not null and not exists (
      select 1 from public.crew_members cm
      where cm.crew_id = v_field.crew_id and cm.user_id = p_sender_user_id and cm.status = 'active'
    ) then
      raise exception 'not_in_scope';
    end if;
    if v_field.week_end <= statement_timestamp() then
      raise exception 'scope_closed';
    end if;
    v_context := jsonb_build_object('sport', v_field.sport);
  else
    if not exists (
      select 1 from public.crew_members cm
      where cm.crew_id = p_scope_id and cm.user_id = p_sender_user_id and cm.status = 'active'
    ) then
      raise exception 'not_in_scope';
    end if;
    select c.name into v_crew_name from public.crews c where c.id = p_scope_id;
    select coalesce(array_agg(cm.user_id), '{}'::uuid[])
    into v_notify_user_ids
    from public.crew_members cm
    where cm.crew_id = p_scope_id
      and cm.status = 'active'
      and cm.user_id <> p_sender_user_id
      and not exists (
        select 1 from public.athlete_blocks b
        where (b.blocker_id = p_sender_user_id and b.blocked_id = cm.user_id)
           or (b.blocker_id = cm.user_id and b.blocked_id = p_sender_user_id)
      );
  end if;

  -- Lightweight cooldown: at most 1 manual broadcast per sender per scope every 5 minutes.
  perform pg_advisory_xact_lock(hashtextextended(p_sender_user_id::text || ':' || p_scope_id::text, 91025));
  if exists (
    select 1
    from public.contextual_messages m
    where m.scope_type = p_scope_type
      and m.scope_id = p_scope_id
      and m.sender_user_id = p_sender_user_id
      and m.trigger_type = 'manual'
      and m.deleted_at is null
      and m.created_at > statement_timestamp() - interval '5 minutes'
  ) then
    raise exception 'rate_limited';
  end if;

  insert into public.contextual_messages (
    scope_type, scope_id, sender_athlete_id, sender_user_id,
    trigger_type, trigger_ref_id, context, preset_key, body
  )
  values (
    p_scope_type, p_scope_id, p_sender_user_id::text, p_sender_user_id,
    'manual', null, v_context, trim(p_preset_key), trim(p_body)
  )
  returning * into v_message;

  return jsonb_build_object(
    'created', true,
    'crewName', v_crew_name,
    'notifyUserIds', to_jsonb(v_notify_user_ids),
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
    'recipients', '[]'::jsonb
  );
end;
$$;

revoke all on function public.send_scope_broadcast_message(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.send_scope_broadcast_message(uuid, text, uuid, text, text) to service_role;

-- Sibling message_reactions table (1-tap idempotent toggle sets, separate from chronological messages).
create table public.message_reactions (
  message_id uuid not null references public.contextual_messages(id) on delete cascade,
  actor_athlete_id text not null check (char_length(trim(actor_athlete_id)) between 1 and 120),
  actor_user_id uuid references public.profiles(id) on delete cascade,
  reaction_key text not null check (reaction_key in ('fire', 'clap', 'eyes', 'muscle')),
  created_at timestamptz not null default now(),
  primary key (message_id, actor_athlete_id, reaction_key),
  constraint message_reactions_actor_consistency check (
    actor_user_id is null or actor_athlete_id = actor_user_id::text
  )
);

create index message_reactions_message_idx
  on public.message_reactions (message_id, reaction_key);

alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select on public.message_reactions to authenticated;
grant all on public.message_reactions to service_role;

create policy message_reactions_select on public.message_reactions
  for select to authenticated
  using (
    exists (
      select 1
      from public.contextual_messages m
      where m.id = message_reactions.message_id
    )
    and (
      actor_user_id is null
      or actor_user_id = (select auth.uid())
      or not private.is_blocked_with_viewer(actor_user_id)
    )
  );

create or replace function public.toggle_message_reaction(
  p_message_id uuid,
  p_reaction_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_msg public.contextual_messages;
  v_deleted integer := 0;
  v_reacted boolean := false;
  v_summary jsonb;
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;
  if p_message_id is null or p_reaction_key not in ('fire', 'clap', 'eyes', 'muscle') then
    raise exception 'invalid_reaction';
  end if;

  select * into v_msg
  from public.contextual_messages m
  where m.id = p_message_id
    and m.deleted_at is null
    and (
      (
        m.scope_type = 'week_field'
        and exists (
          select 1 from public.week_fields f
          where f.id = m.scope_id
            and uid = any(f.member_ids)
            and (f.crew_id is null or private.is_active_crew_member(f.crew_id))
        )
      )
      or (
        m.scope_type = 'crew'
        and private.is_active_crew_member(m.scope_id)
      )
    )
    and (
      m.sender_user_id is null
      or m.sender_user_id = uid
      or not private.is_blocked_with_viewer(m.sender_user_id)
    );

  if not found then
    raise exception 'message_not_found';
  end if;

  delete from public.message_reactions
  where message_id = p_message_id
    and actor_athlete_id = uid::text
    and reaction_key = p_reaction_key;
  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    insert into public.message_reactions (message_id, actor_athlete_id, actor_user_id, reaction_key)
    values (p_message_id, uid::text, uid, p_reaction_key)
    on conflict (message_id, actor_athlete_id, reaction_key) do nothing;
    v_reacted := true;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'key', grouped.reaction_key,
    'count', grouped.cnt,
    'reacted', grouped.viewer_reacted
  ) order by grouped.reaction_key), '[]'::jsonb)
  into v_summary
  from (
    select
      r.reaction_key,
      count(*)::integer as cnt,
      bool_or(r.actor_user_id = uid) as viewer_reacted
    from public.message_reactions r
    where r.message_id = p_message_id
    group by r.reaction_key
  ) grouped;

  return jsonb_build_object('reacted', v_reacted, 'reactions', v_summary);
end;
$$;

revoke all on function public.toggle_message_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_message_reaction(uuid, text) to authenticated;

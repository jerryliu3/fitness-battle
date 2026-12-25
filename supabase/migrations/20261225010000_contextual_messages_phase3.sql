-- Contextual Messaging Phase 3:
-- - Free-text messages (nullable preset_key) + optional single-level parent_id replies
-- - moderation_status + message_reports table (App Store Guideline 1.2 / Play UGC compliance)
-- - Authenticated report_contextual_message & soft_delete_contextual_message RPCs

alter table public.contextual_messages
  add column if not exists parent_id uuid references public.contextual_messages(id) on delete set null,
  add column if not exists moderation_status text not null default 'approved'
    check (moderation_status in ('approved', 'flagged', 'hidden', 'removed'));

create index if not exists contextual_messages_parent_idx
  on public.contextual_messages (parent_id, created_at asc)
  where parent_id is not null and deleted_at is null;

create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.contextual_messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('harassment', 'spam', 'inappropriate', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open'
    check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

create index if not exists message_reports_open_idx
  on public.message_reports (status, created_at asc)
  where status = 'open';

alter table public.message_reports enable row level security;
revoke all on public.message_reports from anon, authenticated;
grant select on public.message_reports to authenticated;
grant all on public.message_reports to service_role;

-- Reporters retain read access to their own reports even after the message is hidden/removed.
drop policy if exists message_reports_select_own on public.message_reports;
create policy message_reports_select_own on public.message_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));

-- Update contextual_messages_select RLS to enforce moderation_status and immediate per-reporter hiding.
drop policy if exists contextual_messages_select on public.contextual_messages;
create policy contextual_messages_select on public.contextual_messages
  for select to authenticated
  using (
    deleted_at is null
    and (
      moderation_status = 'approved'
      or (moderation_status = 'flagged' and sender_user_id = (select auth.uid()))
    )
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
    and not exists (
      select 1
      from public.message_reports mr
      where mr.message_id = contextual_messages.id
        and mr.reporter_id = (select auth.uid())
    )
  );

-- Extend send_scope_broadcast_message to support free-text (p_preset_key = null) and replies (p_parent_id).
drop function if exists public.send_scope_broadcast_message(uuid, text, uuid, text, text);
create or replace function public.send_scope_broadcast_message(
  p_sender_user_id uuid,
  p_scope_type text,
  p_scope_id uuid,
  p_preset_key text default null,
  p_body text default null,
  p_parent_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_field public.week_fields;
  v_parent public.contextual_messages;
  v_crew_name text;
  v_context jsonb := '{}'::jsonb;
  v_message public.contextual_messages;
  v_notify_user_ids uuid[] := '{}'::uuid[];
  v_body text := trim(coalesce(p_body, ''));
  v_preset text := nullif(trim(coalesce(p_preset_key, '')), '');
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'server_required';
  end if;
  if p_sender_user_id is null or p_scope_id is null or p_scope_type not in ('week_field', 'crew') then
    raise exception 'invalid_request';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 280 then
    raise exception 'invalid_body';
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

  if p_parent_id is not null then
    select * into v_parent
    from public.contextual_messages m
    where m.id = p_parent_id
      and m.scope_type = p_scope_type
      and m.scope_id = p_scope_id
      and m.deleted_at is null
      and m.moderation_status = 'approved';
    if not found then
      raise exception 'parent_not_found';
    end if;
    -- For week_field replies, notify the parent author if real and not blocked.
    if p_scope_type = 'week_field'
       and v_parent.sender_user_id is not null
       and v_parent.sender_user_id <> p_sender_user_id
       and not exists (
         select 1 from public.athlete_blocks b
         where (b.blocker_id = p_sender_user_id and b.blocked_id = v_parent.sender_user_id)
            or (b.blocker_id = v_parent.sender_user_id and b.blocked_id = p_sender_user_id)
       ) then
      v_notify_user_ids := array[v_parent.sender_user_id];
    end if;
  end if;

  -- Lightweight anti-spam cooldown (30 seconds per sender per scope).
  perform pg_advisory_xact_lock(hashtextextended(p_sender_user_id::text || ':' || p_scope_id::text, 91025));
  if exists (
    select 1
    from public.contextual_messages m
    where m.scope_type = p_scope_type
      and m.scope_id = p_scope_id
      and m.sender_user_id = p_sender_user_id
      and m.trigger_type = 'manual'
      and m.deleted_at is null
      and m.created_at > statement_timestamp() - interval '30 seconds'
  ) then
    raise exception 'rate_limited';
  end if;

  insert into public.contextual_messages (
    scope_type, scope_id, sender_athlete_id, sender_user_id,
    trigger_type, trigger_ref_id, context, preset_key, body, parent_id
  )
  values (
    p_scope_type, p_scope_id, p_sender_user_id::text, p_sender_user_id,
    'manual', null, v_context, v_preset, v_body, p_parent_id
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
      'parentId', v_message.parent_id,
      'createdAt', v_message.created_at
    ),
    'recipients', '[]'::jsonb
  );
end;
$$;

revoke all on function public.send_scope_broadcast_message(uuid, text, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.send_scope_broadcast_message(uuid, text, uuid, text, text, uuid) to service_role;

create or replace function public.soft_delete_contextual_message(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  updated integer := 0;
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;
  update public.contextual_messages
  set deleted_at = now()
  where id = p_message_id
    and sender_user_id = uid
    and deleted_at is null;
  get diagnostics updated = row_count;
  return updated > 0;
end;
$$;

revoke all on function public.soft_delete_contextual_message(uuid) from public, anon;
grant execute on function public.soft_delete_contextual_message(uuid) to authenticated;

create or replace function public.report_contextual_message(
  p_message_id uuid,
  p_reason text,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_msg public.contextual_messages;
  v_report_id uuid;
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;
  if p_reason is null or p_reason not in ('harassment', 'spam', 'inappropriate', 'other') then
    raise exception 'invalid_reason';
  end if;

  select * into v_msg
  from public.contextual_messages m
  where m.id = p_message_id
    and m.deleted_at is null
    and m.moderation_status = 'approved'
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
    );

  if not found then
    raise exception 'message_not_found';
  end if;
  if v_msg.sender_user_id = uid then
    raise exception 'cannot_report_own_message';
  end if;

  insert into public.message_reports (message_id, reporter_id, reason, details, status)
  values (
    p_message_id,
    uid,
    p_reason,
    nullif(left(trim(coalesce(p_details, '')), 500), ''),
    'open'
  )
  on conflict (message_id, reporter_id) do update
    set reason = excluded.reason,
        details = coalesce(excluded.details, public.message_reports.details)
  returning id into v_report_id;

  return v_report_id;
end;
$$;

revoke all on function public.report_contextual_message(uuid, text, text) from public, anon;
grant execute on function public.report_contextual_message(uuid, text, text) to authenticated;

-- An opaque, single-use code lets athletes form a pair without an athlete directory.
create table private.weekly_team_partner_invites (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.special_event_editions(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid references public.profiles(id) on delete cascade,
  unique (edition_id, inviter_id),
  check (partner_id is distinct from inviter_id)
);
alter table private.weekly_team_partner_invites enable row level security;
revoke all on private.weekly_team_partner_invites from public, anon, authenticated;

create function private.enforce_partner_pair_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.special_event_editions e
    where e.id = new.edition_id and e.config->'grouping'->>'attr' = 'partner_pair'
  ) then return new; end if;

  if new.status = 'registered' and exists (
    select 1 from public.special_event_editions e
    where e.id = new.edition_id and clock_timestamp() >= e.registration_closes_at
  ) then raise exception 'registration_closed'; end if;

  if new.status = 'registered' and not exists (
    select 1 from private.weekly_team_partner_invites i
    where i.id::text = new.group_snapshot->>'partner_pair' and i.edition_id = new.edition_id
      and i.partner_id is not null and new.user_id in (i.inviter_id, i.partner_id)
  ) then raise exception 'partner_acceptance_required'; end if;

  if new.status = 'cancelled' and exists (
    select 1 from private.weekly_team_partner_invites i
    where i.edition_id = new.edition_id and i.partner_id is not null
      and new.user_id in (i.inviter_id, i.partner_id)
  ) then raise exception 'withdraw_pair_required'; end if;

  return new;
end;
$$;
revoke all on function private.enforce_partner_pair_entry() from public, anon, authenticated;
create trigger enforce_partner_pair_entry
before insert or update of status, group_snapshot on public.special_event_entries
for each row execute function private.enforce_partner_pair_entry();

create function public.weekly_team_partner_invite(
  p_edition_id uuid, p_action text, p_code uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  edition public.special_event_editions;
  invite private.weekly_team_partner_invites;
  now_at timestamptz;
begin
  if uid is null then raise exception 'authentication_required'; end if;
  if p_action is null or p_action not in ('status', 'create', 'accept', 'withdraw') then
    raise exception 'invalid_action';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('special-event:' || p_edition_id::text, 71001));
  now_at := clock_timestamp();
  select * into edition from public.special_event_editions e
  where e.id = p_edition_id and e.published and not e.demo_only
    and e.series_key like 'weekly-team-%' and e.config->'grouping'->>'attr' = 'partner_pair'
    and e.config->'grouping'->>'kind' = 'profile_attr'
    and e.config->'grouping'->>'minSquadSize' = '2' and e.config->'grouping'->>'targetSquadSize' = '2'
    and e.config->'grouping'->>'leftoverPolicy' = 'spectate'
    and e.config->'match'->>'kind' = 'single_round'
    and e.config->'match'->>'minHeatSize' = '2' and e.config->'match'->>'targetHeatSize' = '2'
    and e.config->'cadence'->>'unit' = 'single_week'
    and e.config->'scoring'->>'mode' = 'total_volume';
  if edition.id is null then raise exception 'edition_not_found'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'profile_required'; end if;
  if p_action <> 'status' and (now_at < edition.registration_opens_at
    or now_at >= edition.registration_closes_at or edition.finalized_at is not null) then
    raise exception 'registration_closed';
  end if;

  select * into invite from private.weekly_team_partner_invites i
  where i.edition_id = edition.id and uid in (i.inviter_id, i.partner_id);

  if p_action = 'create' and invite.id is null then
    insert into private.weekly_team_partner_invites (edition_id, inviter_id)
    values (edition.id, uid) returning * into invite;
  elsif p_action = 'accept' then
    if invite.id is distinct from p_code or invite.partner_id is null then
      if invite.id is not null then raise exception 'partner_invite_conflict'; end if;
      update private.weekly_team_partner_invites i set partner_id = uid
      where i.id = p_code and i.edition_id = edition.id and i.partner_id is null and i.inviter_id <> uid
      returning * into invite;
      if invite.id is null then raise exception 'partner_invite_unavailable'; end if;

      insert into public.special_event_entries (edition_id, user_id, group_snapshot, entry_rating, registered_at)
      select edition.id, member, jsonb_build_object('partner_pair', invite.id),
        coalesce(case when edition.sport in ('running','cycling') then r.verified_elo else r.open_elo end, 0), now_at
      from unnest(array[invite.inviter_id, invite.partner_id]) as roster(member)
      left join public.sport_ratings r on r.user_id = member and r.sport = edition.sport
      on conflict (edition_id, user_id) do update set
        group_snapshot = excluded.group_snapshot, entry_rating = excluded.entry_rating,
        registered_at = excluded.registered_at, cancelled_at = null, status = 'registered';
    end if;
  elsif p_action = 'withdraw' and invite.id is not null then
    delete from private.weekly_team_partner_invites where id = invite.id;
    if invite.partner_id is not null then
      update public.special_event_entries set status = 'cancelled', cancelled_at = now_at
      where edition_id = edition.id and user_id in (invite.inviter_id, invite.partner_id) and status = 'registered';
    end if;
    invite := null;
  end if;

  return jsonb_build_object(
    'state', case when invite.partner_id is not null then 'confirmed'
      when invite.id is not null and now_at < edition.registration_closes_at then 'pending' else 'none' end,
    'code', case when invite.inviter_id = uid and invite.partner_id is null and now_at < edition.registration_closes_at
      then invite.id else null end
  );
end;
$$;
revoke all on function public.weekly_team_partner_invite(uuid, text, uuid) from public, anon;
grant execute on function public.weekly_team_partner_invite(uuid, text, uuid) to authenticated;

-- A strict head-to-head edition seats only an even number of complete sides.
alter function private.seed_special_event_rounds(public.special_event_editions, uuid[])
  rename to seed_event_rounds_unpaired;

create function private.seed_special_event_rounds(p_edition public.special_event_editions, p_side_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  side_count integer := coalesce(cardinality(p_side_ids), 0);
  unmatched uuid;
begin
  if p_edition.config->'grouping'->>'attr' = 'partner_pair' then
    if mod(side_count, 2) = 1 then
      unmatched := p_side_ids[side_count];
      update public.special_event_entries set status = 'completed', side_id = null
      where edition_id = p_edition.id and side_id = unmatched;
      delete from public.special_event_sides where id = unmatched;
      p_side_ids := p_side_ids[1:side_count - 1];
    end if;

    update public.special_event_sides side
    set display_name = roster.label, group_value = null
    from (
      select entry.side_id, left(string_agg(coalesce(nullif(trim(p.display_name), ''), 'Athlete'), ' & '
        order by entry.registered_at, entry.user_id), 80) as label
      from public.special_event_entries entry
      join public.profiles p on p.id = entry.user_id
      where entry.edition_id = p_edition.id and entry.side_id = any(p_side_ids)
      group by entry.side_id
    ) roster
    where side.id = roster.side_id;
  end if;
  perform private.seed_event_rounds_unpaired(p_edition, p_side_ids);
end;
$$;
revoke all on function private.seed_special_event_rounds(public.special_event_editions, uuid[]) from public, anon, authenticated;

-- Surface the viewer's pending action in Compete without including the invite code.
alter function public.list_special_events() set schema private;
revoke all on function private.list_special_events() from public, anon, authenticated;

create function public.list_special_events()
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    case when invite.id is null then item else item || '{"partnerInvitePending":true}'::jsonb end
    order by position
  ), '[]'::jsonb)
  from jsonb_array_elements(private.list_special_events()) with ordinality as edition(item, position)
  left join private.weekly_team_partner_invites invite
    on invite.edition_id = (item->>'id')::uuid and invite.inviter_id = auth.uid()
    and invite.partner_id is null and clock_timestamp() < (item->>'registrationClosesAt')::timestamptz;
$$;
revoke all on function public.list_special_events() from public, anon;
grant execute on function public.list_special_events() to authenticated;

-- Run after migrations inside a rollback-only transaction.
do $$
declare
  athletes uuid[] := array(select gen_random_uuid() from generate_series(1, 7));
  athlete uuid;
  event_id uuid;
  code uuid;
  result jsonb;
  selected_side uuid;
  event_start timestamptz;
  now_at timestamptz := clock_timestamp();
begin
  foreach athlete in array athletes loop
    insert into auth.users(id, email) values (athlete, athlete::text || '@test.invalid');
    insert into public.profiles(id, display_name) values (athlete, 'Runner') on conflict do nothing;
  end loop;

  insert into public.special_event_editions (
    slug, series_key, sport, title, config, registration_opens_at, registration_closes_at, starts_at, ends_at, published
  ) values (
    'pairs-test-' || substr(athletes[1]::text, 1, 8), 'weekly-team-pairs', 'running', 'Pairs Showdown',
    '{"version":1,"grouping":{"kind":"profile_attr","attr":"partner_pair","minSquadSize":2,"targetSquadSize":2,"leftoverPolicy":"spectate"},"match":{"kind":"single_round","minHeatSize":2,"targetHeatSize":2},"cadence":{"unit":"single_week","roundCount":1,"scoreMode":"round_window"},"scoring":{"mode":"total_volume"},"divisionMode":"none"}',
    now_at - interval '1 day', now_at + interval '1 day', now_at + interval '1 day', now_at + interval '8 days', true
  ) returning id into event_id;

  for i in 0..2 loop
    perform set_config('request.jwt.claim.sub', athletes[i * 2 + 1]::text, true);
    result := public.weekly_team_partner_invite(event_id, 'create');
    code := (result->>'code')::uuid;
    if result->>'state' <> 'pending' or code is null then raise exception 'Expected pending invite'; end if;
    if not exists (select 1 from jsonb_array_elements(public.list_special_events()) item
      where (item->>'id')::uuid = event_id and item->>'partnerInvitePending' = 'true'
    ) then raise exception 'Inviter did not see pending action'; end if;

    perform set_config('request.jwt.claim.sub', athletes[i * 2 + 2]::text, true);
    if exists (select 1 from jsonb_array_elements(public.list_special_events()) item
      where (item->>'id')::uuid = event_id and item ? 'partnerInvitePending'
    ) then raise exception 'Pending action leaked to another athlete'; end if;

    begin
      perform public.register_special_event(event_id, null, code::text);
      raise exception 'Unconfirmed direct registration succeeded';
    exception when others then
      if sqlerrm <> 'partner_acceptance_required' then raise; end if;
    end;

    result := public.weekly_team_partner_invite(event_id, 'accept', code);
    if result->>'state' <> 'confirmed' or result->>'code' is not null then raise exception 'Expected confirmed pair'; end if;
    perform public.weekly_team_partner_invite(event_id, 'accept', code);
    if i = 0 then
      perform public.weekly_team_partner_invite(event_id, 'withdraw');
      if (select count(*) from public.special_event_entries where edition_id = event_id and status = 'cancelled') <> 2 then
        raise exception 'Withdrawal must cancel both entries';
      end if;
      perform set_config('request.jwt.claim.sub', athletes[1]::text, true);
      code := (public.weekly_team_partner_invite(event_id, 'create')->>'code')::uuid;
      perform set_config('request.jwt.claim.sub', athletes[2]::text, true);
      perform public.weekly_team_partner_invite(event_id, 'accept', code);
    end if;
  end loop;

  perform set_config('request.jwt.claim.sub', athletes[7]::text, true);
  perform public.weekly_team_partner_invite(event_id, 'create');
  begin
    perform public.weekly_team_partner_invite(event_id, 'accept', code);
    raise exception 'Conflicting invite was accepted';
  exception when others then
    if sqlerrm <> 'partner_invite_conflict' then raise; end if;
  end;
  if (select count(*) from public.special_event_entries where edition_id = event_id) <> 6 then
    raise exception 'Expected entries for exactly six confirmed athletes';
  end if;

  update public.special_event_editions set starts_at = now_at - interval '1 hour', registration_closes_at = now_at - interval '1 hour'
  where id = event_id;
  perform private.finalize_special_event(event_id, false);
  if (select count(*) from public.special_event_heats h join public.special_event_rounds r on r.id = h.round_id
    where r.edition_id = event_id and cardinality(h.side_ids) = 2) <> 1 then raise exception 'Expected one 2v2 heat'; end if;
  if (select count(*) from public.special_event_entries where edition_id = event_id and status = 'completed' and side_id is null) <> 2 then
    raise exception 'Expected one unmatched pair without a result';
  end if;

  select e.user_id, e.side_id into athlete, selected_side
  from public.special_event_entries e where e.edition_id = event_id and e.status = 'active' limit 1;
  select starts_at into event_start from public.special_event_editions where id = event_id;
  insert into public.activities(user_id, provider, external_id, category_id, started_at, metric_value,
    sport, distance_m, moving_sec, verified, provenance, disposition, compete_key)
  values (athlete, 'strava', event_id::text,
    (select id from public.categories where slug = 'running' limit 1),
    now_at - interval '30 minutes', 2400, 'running', 2400, 900, true, 'recorded', 'counted', event_id::text);
  perform set_config('request.jwt.claim.sub', athlete::text, true);
  if not exists (
    select 1 from jsonb_array_elements(public.competition_own_facts('running', event_start, event_start + interval '7 days')) fact
    where (fact->>'distance_m')::numeric = 2400
  ) then raise exception 'Individual activity source did not contain the run'; end if;
  result := public.special_event_standings(event_id);
  if not exists (
    select 1 from jsonb_array_elements(result->'rounds'->0->'heats'->0->'sides') side
    where (side->>'sideId')::uuid = selected_side and (side->>'score')::numeric = 2400
  ) then raise exception 'The same run did not increase the Team standings'; end if;
  perform set_config('request.jwt.claim.sub', athletes[1]::text, true);
  begin
    perform public.weekly_team_partner_invite(event_id, 'withdraw');
    raise exception 'Withdraw after lock succeeded';
  exception when others then
    if sqlerrm <> 'registration_closed' then raise; end if;
  end;
end;
$$;

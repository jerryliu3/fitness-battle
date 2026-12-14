-- Standalone regression fixture; no rows survive execution.
begin;
do $$
declare
  athlete uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  starts timestamptz := statement_timestamp() + interval '370 days';
  ends timestamptz := statement_timestamp() + interval '377 days';
  week_start timestamptz;
  assigned_running jsonb; assigned_cycling jsonb; assigned_strength jsonb;
  route_ids text[] := '{}';
  id text;
begin
  select b.starts_at into week_start
  from public.period_bounds('weekly', starts, null, null, 'America/New_York') b;
  insert into auth.users(id,email) values
    (athlete, athlete::text || '@test.invalid'),
    (outsider, outsider::text || '@test.invalid');
  insert into public.week_fields(sport,wave_start,week_end,member_ids) values
    ('running',starts,ends,array[athlete]),
    ('cycling',starts,ends,array[athlete]),
    ('strength',starts,ends,array[athlete]);
  insert into public.health_ratings(user_id,metric,elo,opted_in) values (athlete,'sleep',0,true);
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.competition_route('running',starts,ends);
    raise exception 'Outsider accepted';
  exception when insufficient_privilege then null; end;
  if exists(select 1 from public.weekly_event_venues where period_start=week_start) then
    raise exception 'Unauthorized read created an assignment';
  end if;
  perform set_config('request.jwt.claim.sub',athlete::text,true);
  assigned_running := public.competition_route('running',starts,ends);
  assigned_cycling := public.competition_route('cycling',starts,ends);
  assigned_strength := public.competition_route('strength',starts,ends);
  if assigned_running->>'id' = assigned_cycling->>'id' or assigned_running->>'id' = assigned_strength->>'id' then
    raise exception 'Same-week events received overlapping routes';
  end if;
  if (select count(*) from public.weekly_event_venues where period_start=week_start) <> 3 then
    raise exception 'Expected three frozen rows for the week';
  end if;
  route_ids := array[assigned_running->>'id', assigned_cycling->>'id', assigned_strength->>'id'];
  insert into public.week_fields(sport,wave_start,week_end,member_ids)
    values('running',starts+interval '7 days',ends+interval '7 days',array[athlete]);
  assigned_running := public.competition_route('running',starts+interval '7 days',ends+interval '7 days');
  if (select count(*) from public.race_routes where is_active) > 1
     and assigned_running->>'id' = route_ids[1] then
    raise exception 'Consecutive weeks did not rotate';
  end if;
  update public.race_routes set name='Later catalog name', coordinates='[[0,0],[0.02,0]]'::jsonb
    where id = assigned_running->>'id';
  if public.competition_route('running',starts,ends) <> assigned_running then
    raise exception 'Catalog edit changed an active competition';
  end if;
  if has_function_privilege('anon','public.competition_route(text,timestamptz,timestamptz)','EXECUTE') then
    raise exception 'Anonymous execute granted';
  end if;
  if not has_function_privilege('authenticated','public.competition_route(text,timestamptz,timestamptz)','EXECUTE') then
    raise exception 'Authenticated route read not granted';
  end if;
  if has_table_privilege('authenticated','public.race_routes','INSERT')
     or has_table_privilege('authenticated','public.weekly_event_venues','UPDATE') then
    raise exception 'Athlete route write granted';
  end if;
  update public.race_routes set is_active=false;
  insert into public.week_fields(sport,wave_start,week_end,member_ids)
    values('running',starts+interval '14 days',ends+interval '14 days',array[athlete]);
  begin
    perform public.competition_route('running',starts+interval '14 days',ends+interval '14 days');
    raise exception 'Empty catalog silently substituted a route';
  exception when raise_exception then
    if sqlerrm <> 'competition_route_unavailable' then raise; end if;
  end;
  update public.race_routes set is_active=true where id = any(route_ids);
end;
$$;
rollback;
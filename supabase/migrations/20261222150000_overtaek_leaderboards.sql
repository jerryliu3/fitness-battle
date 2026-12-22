-- Return ranked aggregates to signed-in athletes. Keep activity and event rows private.
create function public.overtaek_leaderboard(
  p_sport text, p_scope text, p_window text, p_metric text
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  viewer_level text;
  demo_viewer boolean;
  start_at timestamptz;
  end_at timestamptz := statement_timestamp();
  previous_start timestamptz;
  boundary timestamp;
  window_length interval;
  score_track text := case when p_sport in ('running','cycling') then 'verified' else 'open' end;
begin
  if viewer is null then raise exception 'authentication_required'; end if;
  if p_sport is null or p_sport not in ('running','cycling','walking','strength')
    or p_scope is null or p_scope not in ('global','level')
    or p_window is null or p_window not in ('week','month','all')
    or p_metric is null or p_metric not in ('effort','distance')
    or (p_sport = 'strength' and p_metric = 'distance')
  then raise exception 'invalid_leaderboard_filter'; end if;

  demo_viewer := private.is_demo_athlete(viewer);
  if p_scope = 'level' then
    select effort_accounts -> p_sport -> 'state' ->> 'officialRankIndex'
      into viewer_level from public.athlete_prefs where user_id = viewer;
    if viewer_level is null then return jsonb_build_object('unavailable', true); end if;
  end if;

  if p_window <> 'all' then
    boundary := date_trunc(p_window, end_at at time zone 'America/New_York');
    window_length := case p_window when 'week' then interval '1 week' else interval '1 month' end;
    end_at := boundary at time zone 'America/New_York';
    start_at := (boundary - window_length) at time zone 'America/New_York';
    previous_start := (boundary - 2 * window_length) at time zone 'America/New_York';
  end if;

  return (
    with cohort as materialized (
      select p.id, p.display_name, case when trim(p.country_code) ~ '^[A-Za-z]{2}$' then upper(trim(p.country_code)) end as country
      from public.profiles p
      where (p_scope = 'global' or exists (
        select 1 from public.athlete_prefs pref where pref.user_id = p.id
          and pref.effort_accounts -> p_sport -> 'state' ->> 'officialRankIndex' = viewer_level
      ))
      and private.is_demo_athlete(p.id) = demo_viewer
      and not exists (
        select 1 from public.athlete_blocks b where
          (b.blocker_id = viewer and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = viewer)
      )
    ),
    crewmates as (
      select distinct peer.user_id from public.crew_members m
      join public.crew_members peer on peer.crew_id = m.crew_id and peer.status = 'active' and peer.user_id <> viewer
      join cohort c on c.id = peer.user_id
      where m.user_id = viewer and m.status = 'active'
    ),
    windows as (
      select false as previous, start_at as starts, end_at as ends
      union all
      select true, previous_start, start_at where previous_start is not null
    ),
    scores as (
      select c.id, w.previous, sum(a.distance_m) as value
      from windows w cross join cohort c join public.activities a on a.user_id = c.id
      where p_metric = 'distance' and a.sport = p_sport and a.distance_m > 0
        and (w.starts is null or a.started_at >= w.starts) and a.started_at < w.ends
        and a.disposition = 'counted' and a.provenance <> 'demo' and not coalesce(a.journal_only, false)
        and coalesce(a.source_label, a.provider::text) <> 'history'
        and coalesce(a.compete_key, '') !~ '^(strava-stub-|garmin-stub-|whoop-stub-|oura-stub-|mock-)'
      group by c.id, w.previous
      union all
      select c.id, w.previous, coalesce(score.score_after,
        case score_track when 'verified' then rating.verified_elo else rating.open_elo end)
      from windows w cross join cohort c
      left join lateral (
        select e.score_after from public.effort_score_events e
        where p_metric = 'effort' and e.user_id = c.id and e.sport = p_sport
          and e.track = score_track and e.occurred_at < w.ends
        order by e.occurred_at desc, e.id desc limit 1
      ) score on true
      -- New effort accounts can have a committed starting rating before the first update event.
      left join public.sport_ratings rating on p_window = 'all' and score.score_after is null
        and rating.user_id = c.id and rating.sport = p_sport and exists (
          select 1 from public.athlete_prefs pref where pref.user_id = c.id
            and jsonb_typeof(pref.effort_accounts -> p_sport -> 'state') = 'object'
        )
      where p_metric = 'effort' and (score.score_after is not null or rating.user_id is not null)
    ),
    ranked as materialized (
      select s.*, rank() over (partition by previous order by value desc) as place,
        row_number() over (partition by previous order by value desc, id) as position,
        trunc(100 * (cume_dist() over (partition by previous order by value))::numeric, 1) as percentile,
        min(value) over (partition by previous) as low,
        max(value) over (partition by previous) as high
      from scores s
    ),
    current_field as materialized (
      select r.*, case when r.high = r.low then 0
        else least(9, floor(10 * (r.value - r.low) / (r.high - r.low))::int) end as bin,
        jsonb_build_object('id', c.id, 'name', c.display_name, 'place', r.place,
          'value', r.value, 'country', c.country, 'delta', prior.place - r.place) as payload,
        cm.user_id is not null as crewmate
      from ranked r
      join cohort c on c.id = r.id
      left join ranked prior on prior.id = r.id and prior.previous
      left join crewmates cm on cm.user_id = r.id
      where not r.previous
    ),
    personal as (select * from current_field where id = viewer),
    histogram as (select bin, count(*) as size from current_field group by bin)
    select jsonb_build_object(
      'level', viewer_level, 'total', (select count(*) from current_field),
      'low', (select min(low) from current_field), 'high', (select max(high) from current_field),
      'bins', (select jsonb_agg(coalesce(h.size, 0) order by n)
        from generate_series(0, 9) n left join histogram h on h.bin = n),
      'me', (select jsonb_build_object('place', place, 'position', position, 'value', value,
        'percentile', percentile, 'bin', bin) from personal),
      'leaders', coalesce(jsonb_agg(payload order by position) filter (where position <= 3), '[]'::jsonb),
      'nearby', coalesce(jsonb_agg(payload order by position) filter (
        where p_scope = 'global' and position > 3
          and abs(position - (select position from personal)) <= 3), '[]'::jsonb),
      'levelRows', coalesce(jsonb_agg(payload order by position) filter (where p_scope = 'level'), '[]'::jsonb),
      'crewmates', coalesce(jsonb_agg(payload order by position) filter (
        where crewmate or (id = viewer and exists (select 1 from crewmates))), '[]'::jsonb)
    ) from current_field
  );
end;
$$;

revoke all on function public.overtaek_leaderboard(text, text, text, text) from public, anon;
grant execute on function public.overtaek_leaderboard(text, text, text, text) to authenticated;

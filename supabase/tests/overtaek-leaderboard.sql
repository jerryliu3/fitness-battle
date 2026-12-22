-- Run against a disposable migrated database; fixtures roll back.
begin;
do $$
declare
  viewer uuid := gen_random_uuid();
  board jsonb;
begin
  insert into auth.users(id, email) values (viewer, viewer::text || '@test.invalid');
  insert into public.athlete_prefs(user_id, effort_accounts)
    values (viewer, '{"running":{"state":{"officialRankIndex":8}}}')
    on conflict (user_id) do update set effort_accounts = excluded.effort_accounts;
  insert into public.sport_ratings(user_id, sport, verified_elo, lock_period)
    values (viewer, 'running', 51000, statement_timestamp());

  perform set_config('request.jwt.claim.sub', viewer::text, true);
  board := public.overtaek_leaderboard('running', 'level', 'all', 'effort');
  if (board -> 'me' ->> 'value')::numeric is distinct from 51000::numeric then
    raise exception 'All time omitted a committed starting rating';
  end if;
  board := public.overtaek_leaderboard('running', 'level', 'week', 'effort');
  if board -> 'me' is distinct from 'null'::jsonb then
    raise exception 'Current rating leaked into a historical window';
  end if;
end;
$$;
rollback;

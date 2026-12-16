-- Extra verified running/cycling sessions for alice@example.com's current-week fields
-- so competition replay scrubbers show many gold (gain) and gray (loss) ticks locally.
do $$
declare
  v_week_start timestamptz := date_trunc('week', clock_timestamp() at time zone 'America/New_York') at time zone 'America/New_York';
  v_alice uuid := '11111111-1111-4111-8111-111111111111';
  v_bob uuid := '22222222-2222-4222-8222-222222222222';
  v_carla uuid := '33333333-3333-4333-8333-333333333333';
  v_elena uuid := '55555555-5555-4555-8555-555555555555';
  v_test uuid;
  v_priya uuid := '77777777-7777-4777-8777-777777777777';
  v_cat_running uuid;
  v_cat_cycling uuid;
begin
  if not exists (select 1 from auth.users where id = v_alice and email = 'alice@example.com') then
    return;
  end if;
  select id into v_test from auth.users where email = 'test@test.com' limit 1;
  if v_test is null then return; end if;
  select id into v_cat_running from public.categories where slug = 'running' limit 1;
  select id into v_cat_cycling from public.categories where slug = 'cycling' limit 1;
  if v_cat_running is null or v_cat_cycling is null then return; end if;

  insert into public.activities (
    id, user_id, provider, external_id, category_id, started_at, metric_value, raw_name, moving_sec, sport, distance_m, avg_hr, verified, provenance, disposition, compete_key, source_label
  ) values
    -- Running: interleaved surges so Alice's rank yo-yos through the week.
    ('f1111111-1111-4111-8111-111111110001', v_alice, 'strava', 'strava-act-alice-replay-fix-run-01', v_cat_running, v_week_start + interval '1 day 5 hours', 14000, 'Replay fixture · Tuesday surge', 4200, 'running', 14000, 158, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-run-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110002', v_elena, 'strava', 'strava-act-elena-replay-fix-run-01', v_cat_running, v_week_start + interval '1 day 12 hours', 16500, 'Replay fixture · Elena answer', 4800, 'running', 16500, 160, true, 'recorded', 'counted', 'strava-act-elena-replay-fix-run-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110003', v_alice, 'strava', 'strava-act-alice-replay-fix-run-02', v_cat_running, v_week_start + interval '2 days 4 hours', 9800, 'Replay fixture · Wednesday climb', 3100, 'running', 9800, 154, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-run-02', 'Strava'),
    ('f1111111-1111-4111-8111-111111110004', v_carla, 'strava', 'strava-act-carla-replay-fix-run-01', v_cat_running, v_week_start + interval '2 days 20 hours', 18200, 'Replay fixture · Carla push', 5200, 'running', 18200, 168, true, 'recorded', 'counted', 'strava-act-carla-replay-fix-run-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110005', v_alice, 'strava', 'strava-act-alice-replay-fix-run-03', v_cat_running, v_week_start + interval '3 days 11 hours', 21500, 'Replay fixture · Thursday hammer', 6400, 'running', 21500, 166, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-run-03', 'Strava'),
    ('f1111111-1111-4111-8111-111111110006', v_bob, 'strava', 'strava-act-bob-replay-fix-run-01', v_cat_running, v_week_start + interval '4 days 6 hours', 19800, 'Replay fixture · Bob Friday tempo', 5600, 'running', 19800, 162, true, 'recorded', 'counted', 'strava-act-bob-replay-fix-run-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110007', v_test, 'strava', 'strava-act-test-replay-fix-run-01', v_cat_running, v_week_start + interval '4 days 15 hours', 22400, 'Replay fixture · Test athlete flyer', 6600, 'running', 22400, 170, true, 'recorded', 'counted', 'strava-act-test-replay-fix-run-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110008', v_alice, 'strava', 'strava-act-alice-replay-fix-run-04', v_cat_running, v_week_start + interval '5 days 4 hours', 12800, 'Replay fixture · Saturday opener', 3800, 'running', 12800, 156, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-run-04', 'Strava'),
    ('f1111111-1111-4111-8111-111111110009', v_carla, 'strava', 'strava-act-carla-replay-fix-run-02', v_cat_running, v_week_start + interval '5 days 11 hours', 24600, 'Replay fixture · Carla Saturday raid', 7000, 'running', 24600, 172, true, 'recorded', 'counted', 'strava-act-carla-replay-fix-run-02', 'Strava'),
    ('f1111111-1111-4111-8111-111111110010', v_alice, 'strava', 'strava-act-alice-replay-fix-run-05', v_cat_running, v_week_start + interval '5 days 18 hours', 15200, 'Replay fixture · Closing kick', 4500, 'running', 15200, 159, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-run-05', 'Strava'),
    -- Cycling (Brooklyn Dawn Patrol field): same idea for Alice vs Bob / Priya / Test.
    ('f1111111-1111-4111-8111-111111110101', v_alice, 'strava', 'strava-act-alice-replay-fix-bike-01', v_cat_cycling, v_week_start + interval '1 day 7 hours', 19000, 'Replay fixture · Tuesday spin', 3000, 'cycling', 19000, 138, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-bike-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110102', v_bob, 'strava', 'strava-act-bob-replay-fix-bike-01', v_cat_cycling, v_week_start + interval '1 day 16 hours', 36000, 'Replay fixture · Bob tempo blocks', 4600, 'cycling', 36000, 144, true, 'recorded', 'counted', 'strava-act-bob-replay-fix-bike-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110103', v_alice, 'strava', 'strava-act-alice-replay-fix-bike-02', v_cat_cycling, v_week_start + interval '2 days 8 hours', 22000, 'Replay fixture · Wednesday bridges', 3400, 'cycling', 22000, 140, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-bike-02', 'Strava'),
    ('f1111111-1111-4111-8111-111111110104', v_priya, 'strava', 'strava-act-priya-replay-fix-bike-01', v_cat_cycling, v_week_start + interval '2 days 18 hours', 41000, 'Replay fixture · Priya endurance', 5200, 'cycling', 41000, 146, true, 'recorded', 'counted', 'strava-act-priya-replay-fix-bike-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110105', v_alice, 'strava', 'strava-act-alice-replay-fix-bike-03', v_cat_cycling, v_week_start + interval '3 days 9 hours', 28000, 'Replay fixture · Thursday long spin', 4200, 'cycling', 28000, 142, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-bike-03', 'Strava'),
    ('f1111111-1111-4111-8111-111111110106', v_test, 'strava', 'strava-act-test-replay-fix-bike-01', v_cat_cycling, v_week_start + interval '4 days 8 hours', 45000, 'Replay fixture · Test century chunk', 5600, 'cycling', 45000, 148, true, 'recorded', 'counted', 'strava-act-test-replay-fix-bike-01', 'Strava'),
    ('f1111111-1111-4111-8111-111111110107', v_alice, 'strava', 'strava-act-alice-replay-fix-bike-04', v_cat_cycling, v_week_start + interval '4 days 20 hours', 26000, 'Replay fixture · Friday opener', 3900, 'cycling', 26000, 141, true, 'recorded', 'counted', 'strava-act-alice-replay-fix-bike-04', 'Strava'),
  on conflict (user_id, provider, external_id) do nothing;
end;
$$;
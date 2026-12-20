-- Persist the selected Athlete Card design (rank symbol). Unlock rules (peak
-- official rank in effort_accounts) are enforced by the shared reducer.
alter table public.athlete_prefs add column if not exists rank_symbol text
  check (rank_symbol in ('beginner','rookie','active','challenger','athlete','elite','master','olympian','champion'));

alter function public.save_compete_account(jsonb,jsonb,jsonb,timestamptz) rename to save_compete_account_before_card_design;
revoke all on function public.save_compete_account_before_card_design(jsonb,jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.save_compete_account_before_card_design(jsonb,jsonb,jsonb,timestamptz) to service_role;

create function public.save_compete_account(p_state jsonb,p_activities jsonb,p_readiness jsonb,p_expected_updated_at timestamptz) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  committed timestamptz;
  symbol text := p_state->>'rankSymbol';
begin
  if uid is null then raise exception 'authentication_required'; end if;
  committed := public.save_compete_account_before_card_design(p_state, p_activities, p_readiness, p_expected_updated_at);
  if symbol is not null and symbol not in ('beginner','rookie','active','challenger','athlete','elite','master','olympian','champion') then
    symbol := null;
  end if;
  update public.athlete_prefs set rank_symbol = symbol where user_id = uid;
  return committed;
end; $$;
revoke all on function public.save_compete_account(jsonb,jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.save_compete_account(jsonb,jsonb,jsonb,timestamptz) to service_role;

-- Demo: Marcus (marcus@example.com) holds Champion in running so every card
-- design is unlocked. A settled 52-week import state from the shared scorer;
-- later weeks settle normally like any account.
do $$
declare
  v_marcus uuid := '66666666-6666-4666-8666-666666666666'::uuid;
  v_week date := (date_trunc('week', now() at time zone 'America/New_York'))::date;
begin
  if not exists (select 1 from public.athlete_prefs where user_id = v_marcus) then return; end if;
  update public.athlete_prefs set effort_accounts = coalesce(effort_accounts, '{}'::jsonb) || jsonb_build_object('running', jsonb_build_object(
    'nextWeek', to_char(v_week, 'YYYY-MM-DD'),
    'state', jsonb_build_object(
      'scoringVersion', 'effort-v2.3-live-down20-2026-11-16',
      'baselineWeeklyVolume', 257495.04,
      'peakObservedBaselineWeeklyVolume', 257495.04,
      'calibrationSamples', 7,
      'cumulativeNormalizedVolume', 416,
      'competitionOffsetPoints', 0,
      'officialRankIndex', 8,
      'peakRankIndex', 8,
      'consecutiveBelowRankWeeks', 0,
      'lastSettledWeekId', to_char(v_week - 7, 'YYYY-MM-DD'))))
  where user_id = v_marcus;
  update public.sport_ratings set open_elo = 12948, verified_elo = 12948, lock_open = 12948, lock_verified = 12948
  where user_id = v_marcus and sport = 'running';
end $$;

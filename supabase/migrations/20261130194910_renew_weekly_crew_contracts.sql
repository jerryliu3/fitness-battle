-- Settle and renew together on the first authorized passport read of the week.
create or replace function public.crew_passport(p_crew_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  current_contract public.crew_contracts;
  prior_contract public.crew_contracts;
  current_value numeric;
  current_contributors integer;
  result jsonb;
  current_sport text;
  roster uuid[];
  season uuid;
  starts timestamptz;
  ends timestamptz;
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  select sport into current_sport from public.crews where id = p_crew_id for update;
  if not private.is_active_crew_member(p_crew_id) then raise exception 'not_a_member'; end if;
  perform private.settle_crew_contracts(p_crew_id);
  starts := date_trunc('week', clock_timestamp() at time zone 'America/New_York') at time zone 'America/New_York';
  ends := ((starts at time zone 'America/New_York') + interval '7 days') at time zone 'America/New_York';
  select * into current_contract from public.crew_contracts where crew_id = p_crew_id
    and starts_at = starts and cancelled_at is null;

  if current_contract.id is null then
    select * into prior_contract from public.crew_contracts where crew_id = p_crew_id
      and starts_at < starts and settled_at is not null and cancelled_at is null
    order by starts_at desc limit 1;
    if found and (prior_contract.metric <> 'distance_m' or current_sport not in ('strength', 'all')) then
      select array_agg(user_id order by user_id) into roster from public.crew_members
        where crew_id = p_crew_id and status = 'active';
      if prior_contract.metric <> 'contributors' or prior_contract.target <= cardinality(roster) then
        select id into season from public.crew_seasons
          where crew_id = p_crew_id and starts_at <= starts and ends_at >= ends;
        insert into public.crew_contracts(crew_id, season_id, title, sport, metric, target, starts_at, ends_at, member_ids)
          values (p_crew_id, season, prior_contract.title, current_sport, prior_contract.metric, prior_contract.target, starts, ends, roster)
          returning * into current_contract;
      end if;
    end if;
  end if;

  if current_contract.id is not null then select value, contributors into current_value, current_contributors from private.crew_contract_progress(current_contract); end if;
  select jsonb_build_object(
    'contract', case when current_contract.id is null then null else to_jsonb(current_contract) - 'member_ids'
      || jsonb_build_object('value', current_value, 'contributors', current_contributors, 'roster_size', cardinality(current_contract.member_ids)) end,
    'seasons', coalesce((select jsonb_agg(to_jsonb(s) order by s.starts_at desc) from public.crew_seasons s where s.crew_id = p_crew_id), '[]'::jsonb),
    'stamps', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('crew_id', c.crew_id, 'season_id', c.season_id) order by s.earned_at desc, s.id)
      from public.crew_passport_stamps s join public.crew_contracts c on c.id = s.contract_id where c.crew_id = p_crew_id), '[]'::jsonb)
  ) into result;
  return result;
end; $$;

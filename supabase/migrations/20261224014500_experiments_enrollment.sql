-- Additive per-user experiment enrollment flag (defaults to false).
-- Allows opting in/out of in-progress features directly from mobile Settings
-- without touching environment variables or redeploying.

alter table public.athlete_prefs
  add column if not exists experiments_enrolled boolean not null default false;

comment on column public.athlete_prefs.experiments_enrolled is
  'When true, opts the user into experimental features gated by isExperimentEnabled.';

create or replace function public.set_experiments_enrolled(p_enabled boolean)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  next_value boolean := coalesce(p_enabled, false);
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;

  insert into public.athlete_prefs (user_id, experiments_enrolled, updated_at)
  values (uid, next_value, clock_timestamp())
  on conflict (user_id) do update
    set experiments_enrolled = excluded.experiments_enrolled,
        updated_at = excluded.updated_at;

  return next_value;
end;
$$;

grant execute on function public.set_experiments_enrolled(boolean) to authenticated;

-- Backfill athlete_prefs.rank_symbol to each existing user's highest official
-- rank across all sports in effort_accounts (only when no choice is saved yet).
with peaks as (
  select
    p.user_id,
    max(
      greatest(
        coalesce((sport.value->'state'->>'peakRankIndex')::int, 0),
        coalesce((sport.value->'state'->>'officialRankIndex')::int, 0)
      )
    ) as peak_idx
  from public.athlete_prefs p,
       lateral jsonb_each(coalesce(p.effort_accounts, '{}'::jsonb)) as sport(key, value)
  where p.rank_symbol is null
  group by p.user_id
)
update public.athlete_prefs p
set rank_symbol = (
  array['beginner','rookie','active','challenger','athlete','elite','master','olympian','champion']
)[least(greatest(peaks.peak_idx, 0), 8) + 1]
from peaks
where p.user_id = peaks.user_id
  and p.rank_symbol is null;

-- Locked per-user, per-sport weekly volume goals for each Monday-Monday Eastern week.
-- Strictly private by default (RLS scoped to auth.uid()).

create table if not exists public.weekly_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  sport text not null check (sport in ('running', 'cycling', 'walking', 'strength')),
  week_id date not null,
  target_volume double precision not null check (target_volume > 0),
  baseline_volume double precision,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, sport, week_id)
);

alter table public.weekly_goals enable row level security;

create policy "weekly_goals_select_own"
  on public.weekly_goals
  for select
  using (auth.uid() = user_id);

create policy "weekly_goals_insert_own"
  on public.weekly_goals
  for insert
  with check (auth.uid() = user_id);

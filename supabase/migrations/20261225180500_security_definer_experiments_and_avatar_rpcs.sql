-- Both `public.athlete_prefs` and `public.profiles` revoke direct INSERT/UPDATE
-- from `authenticated` (all writes must go through hardened SECURITY DEFINER RPCs).
-- Switch `set_experiments_enrolled` and `set_avatar_recipe` to SECURITY DEFINER
-- with `set search_path = ''` and explicit `auth.uid()` enforcement.

create or replace function public.set_experiments_enrolled(p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  next_value boolean := coalesce(p_enabled, false);
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;

  insert into public.athlete_prefs (user_id, experiments_enrolled)
  values (uid, next_value)
  on conflict (user_id) do update
    set experiments_enrolled = excluded.experiments_enrolled;

  return next_value;
end;
$$;

revoke all on function public.set_experiments_enrolled(boolean) from public;
grant execute on function public.set_experiments_enrolled(boolean) to authenticated;

create or replace function public.set_avatar_recipe(p_recipe jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  colors jsonb;
begin
  if uid is null then
    raise exception 'authentication_required';
  end if;

  if p_recipe is null then
    update public.profiles set avatar_recipe = null, updated_at = clock_timestamp() where id = uid;
    return;
  end if;

  if jsonb_typeof(p_recipe) <> 'object'
    or coalesce(p_recipe->'schema', '1'::jsonb) <> '1'::jsonb
    or (p_recipe ? 'cap' and jsonb_typeof(p_recipe->'cap') <> 'boolean')
    or (p_recipe ? 'glasses' and jsonb_typeof(p_recipe->'glasses') <> 'boolean')
    or (p_recipe->>'build') not in ('regular', 'broad')
    or (p_recipe->>'hair') not in ('short', 'crop', 'tail', 'long')
    or (p_recipe->>'top') not in ('tee', 'long', 'jacket')
    or (p_recipe->>'bottom') not in ('shorts', 'tights', 'joggers')
    or jsonb_typeof(p_recipe->'colors') <> 'object'
  then
    raise exception 'invalid_avatar_recipe';
  end if;

  colors := p_recipe->'colors';
  if not (
    (colors->>'skin') ~ '^#[0-9a-fA-F]{6}$'
    and (colors->>'hair') ~ '^#[0-9a-fA-F]{6}$'
    and (colors->>'kit') ~ '^#[0-9a-fA-F]{6}$'
    and (colors->>'kit2') ~ '^#[0-9a-fA-F]{6}$'
    and (colors->>'shoe') ~ '^#[0-9a-fA-F]{6}$'
  ) then
    raise exception 'invalid_avatar_recipe_colors';
  end if;

  update public.profiles
     set avatar_recipe = jsonb_build_object(
           'schema', 1,
           'build', p_recipe->>'build',
           'hair', p_recipe->>'hair',
           'cap', coalesce((p_recipe->>'cap')::boolean, false),
           'glasses', coalesce((p_recipe->>'glasses')::boolean, false),
           'top', p_recipe->>'top',
           'bottom', p_recipe->>'bottom',
           'colors', jsonb_build_object(
             'skin', lower(colors->>'skin'),
             'hair', lower(colors->>'hair'),
             'kit', lower(colors->>'kit'),
             'kit2', lower(colors->>'kit2'),
             'shoe', lower(colors->>'shoe')
           )
         ),
         updated_at = clock_timestamp()
   where id = uid;
end;
$$;

revoke all on function public.set_avatar_recipe(jsonb) from public;
grant execute on function public.set_avatar_recipe(jsonb) to authenticated;

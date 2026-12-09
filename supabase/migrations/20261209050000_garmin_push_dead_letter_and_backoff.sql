-- Stop infinite 5-minute retries on dead or unrecoverable Garmin push deliveries.
alter table private.garmin_push_inbox add column if not exists dead_lettered_at timestamptz;

-- Park any deliveries already stuck past the retry cap so wake_garmin_inbox stops returning 503s.
update private.garmin_push_inbox
set completed_at = coalesce(completed_at, now()),
    dead_lettered_at = coalesce(dead_lettered_at, now()),
    lease_id = null,
    lease_until = null
where completed_at is null and attempts >= 10;

create or replace function public.claim_garmin_push()
returns table(id bigint, payload jsonb, lease_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  return query
  with candidate as (
    select q.id from private.garmin_push_inbox q
    where q.completed_at is null and q.dead_lettered_at is null and q.attempts < 10
      and q.available_at <= now()
      and (q.lease_until is null or q.lease_until < now())
    order by q.received_at for update skip locked limit 1
  )
  update private.garmin_push_inbox q
  set lease_id = gen_random_uuid(), lease_until = now() + interval '5 minutes', attempts = q.attempts + 1
  from candidate c where q.id = c.id
  returning q.id, q.payload, q.lease_id;
end $$;

create or replace function public.finish_garmin_push(p_id bigint, p_lease uuid, p_success boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update private.garmin_push_inbox q
  set completed_at = case when p_success or q.attempts >= 10 then now() else null end,
      dead_lettered_at = case when not p_success and q.attempts >= 10 then now() else null end,
      payload = case when p_success then null else q.payload end,
      available_at = case
        when p_success or q.attempts >= 10 then q.available_at
        else now() + (interval '5 minutes' * least(64, power(2, greatest(0, q.attempts - 1))))
      end,
      lease_id = null, lease_until = null
  where q.id = p_id and q.lease_id = p_lease;
end $$;

create or replace function public.dead_letter_garmin_push(p_id bigint, p_lease uuid, p_error text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  update private.garmin_push_inbox q
  set completed_at = now(),
      dead_lettered_at = now(),
      last_error = left(p_error, 120),
      lease_id = null,
      lease_until = null
  where q.id = p_id and q.lease_id = p_lease;
end $$;

revoke all on function public.dead_letter_garmin_push(bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.dead_letter_garmin_push(bigint, uuid, text) to service_role;

create or replace function private.wake_garmin_inbox()
returns void language plpgsql security definer set search_path = '' as $$
declare destination text; token text;
begin
  if not exists(
    select 1 from private.garmin_push_inbox
    where completed_at is null and dead_lettered_at is null and attempts < 10
      and available_at <= now() and (lease_until is null or lease_until < now())
  ) then return; end if;
  select decrypted_secret into destination from vault.decrypted_secrets where name = 'garmin_inbox_retry_url';
  select decrypted_secret into token from vault.decrypted_secrets where name = 'garmin_inbox_retry_token';
  if destination is null or token is null then return; end if;
  perform net.http_get(url := destination, headers := jsonb_build_object('Authorization', 'Bearer ' || token), timeout_milliseconds := 60000);
end $$;

-- Run inside a rollback transaction after applying migrations.
do $$
declare job record; second_job record;
begin
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform public.enqueue_garmin_push('inbox-test-hash', '{"activities":[]}'::jsonb);
  perform public.enqueue_garmin_push('inbox-test-hash', '{"activities":[]}'::jsonb);
  if (select count(*) from private.garmin_push_inbox where payload_hash = 'inbox-test-hash') <> 1 then
    raise exception 'duplicate push was not deduplicated';
  end if;
  select * into job from public.claim_garmin_push();
  if job.id is null then raise exception 'job was not claimed'; end if;
  select * into second_job from public.claim_garmin_push();
  if second_job.id is not null then raise exception 'leased job was claimed twice'; end if;
  perform public.finish_garmin_push(job.id, gen_random_uuid(), true);
  if (select completed_at from private.garmin_push_inbox where id = job.id) is not null then
    raise exception 'wrong lease completed a job';
  end if;
  perform public.finish_garmin_push(job.id, job.lease_id, false);
  if (select payload from private.garmin_push_inbox where id = job.id) is null then
    raise exception 'failed payload was lost';
  end if;
  update private.garmin_push_inbox set available_at = now() where id = job.id;
  select * into job from public.claim_garmin_push();
  perform public.finish_garmin_push(job.id, job.lease_id, true);
  if (select completed_at is null or payload is not null from private.garmin_push_inbox where id = job.id) then
    raise exception 'successful payload was not cleared';
  end if;

  -- Permanent dead-letter parks the delivery and keeps payload/last_error for inspection.
  perform public.enqueue_garmin_push('inbox-dead-letter', '{"activities":[]}'::jsonb);
  select * into job from public.claim_garmin_push();
  perform public.dead_letter_garmin_push(job.id, job.lease_id, 'invalid_activity_file_sessions');
  if (select completed_at is null or dead_lettered_at is null or payload is null or last_error <> 'invalid_activity_file_sessions' from private.garmin_push_inbox where id = job.id) then
    raise exception 'dead-letter did not park delivery cleanly';
  end if;
  select * into second_job from public.claim_garmin_push();
  if second_job.id is not null then raise exception 'dead-lettered job was claimed again'; end if;

  -- Retry cap dead-letters after 10 attempts.
  perform public.enqueue_garmin_push('inbox-retry-cap', '{"activities":[]}'::jsonb);
  update private.garmin_push_inbox set attempts = 9 where payload_hash = 'inbox-retry-cap';
  select * into job from public.claim_garmin_push();
  perform public.finish_garmin_push(job.id, job.lease_id, false);
  if (select completed_at is null or dead_lettered_at is null from private.garmin_push_inbox where id = job.id) then
    raise exception 'exhausted job was not dead-lettered';
  end if;
end $$;

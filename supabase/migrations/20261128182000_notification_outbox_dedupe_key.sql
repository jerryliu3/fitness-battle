-- Stable dedupe keys for activity_synced (Garmin multi-feed / cross-provider).

alter table public.notification_outbox
  add column if not exists dedupe_key text;

create unique index if not exists notification_outbox_user_dedupe_key_idx
  on public.notification_outbox (user_id, dedupe_key)
  where dedupe_key is not null and status in ('sent', 'queued');
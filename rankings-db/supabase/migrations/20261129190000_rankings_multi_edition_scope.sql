-- Support filtering All-Time / Overview standings by an arbitrary subset of race editions (p_edition_ids).

drop function if exists private.rankings_cohort_counts(text, text, integer, date, date, bigint, boolean);

create or replace function private.rankings_cohort_counts(
  p_distance text, p_sex text, p_year integer, p_from date, p_until date, p_edition_id bigint,
  p_include_wheelchair boolean default false,
  p_edition_ids bigint[] default null
) returns setof private.rankings_time_counts
language sql stable
set search_path = ''
as $$
  with cache as (
    select not exists (select 1 from private.rankings_time_counts_dirty) as ready
  )
  select c.* from private.rankings_time_counts c
  where (select ready from cache)
    and c.distance_slug = p_distance and (p_sex = 'all' or c.sex = p_sex)
    and (p_include_wheelchair or c.competition_class = 'open')
    and (p_edition_id is null or c.event_edition_id = p_edition_id)
    and (p_edition_ids is null or cardinality(p_edition_ids) = 0 or c.event_edition_id = any(p_edition_ids))
    and (p_year is null or c.edition_year = p_year)
    and (p_from is null or c.result_date >= p_from)
    and (p_until is null or c.result_date < p_until)
  union all
  select c.* from private.rankings_live_time_counts c
  where not (select ready from cache)
    and c.distance_slug = p_distance and (p_sex = 'all' or c.sex = p_sex)
    and (p_include_wheelchair or c.competition_class = 'open')
    and (p_edition_id is null or c.event_edition_id = p_edition_id)
    and (p_edition_ids is null or cardinality(p_edition_ids) = 0 or c.event_edition_id = any(p_edition_ids))
    and (p_year is null or c.edition_year = p_year)
    and (p_from is null or c.result_date >= p_from)
    and (p_until is null or c.result_date < p_until)
$$;

revoke all on function private.rankings_cohort_counts(text, text, integer, date, date, bigint, boolean, bigint[])
  from public, anon, authenticated;

drop function if exists public.rankings_page_scoped(text, text, integer, text, integer, date, date, bigint, text, boolean);

create or replace function public.rankings_page_scoped(
  p_distance text, p_sex text, p_year integer, p_query text, p_page integer,
  p_from date, p_until date, p_edition_id bigint, p_percentile text,
  p_include_wheelchair boolean default false,
  p_edition_ids bigint[] default null
) returns jsonb
language plpgsql stable security definer
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $$
declare
  term text := btrim(coalesce(p_query, ''));
  tier text := coalesce(p_percentile, 'all');
  name_pattern text := '%' || replace(replace(replace(lower(left(term, 100)),
    chr(92), chr(92) || chr(92)), '%', chr(92) || '%'), '_', chr(92) || '_') || '%';
begin
  return (
    with grains as materialized (
      select * from private.rankings_cohort_counts(
        p_distance, p_sex, p_year, p_from, p_until, p_edition_id, p_include_wheelchair, p_edition_ids
      )
    ), by_time as (
      select rank_time_ms, sum(finishes)::bigint as finishes from grains group by rank_time_ms
    ), ranked as materialized (
      select rank_time_ms, finishes,
        sum(finishes) over ()::bigint as total,
        sum(finishes) over (order by rank_time_ms)::bigint as through_time
      from by_time
    ), times as materialized (
      select *, (total - through_time)::numeric / total * 100.0 as percentile
      from ranked
    ), field as (
      select count(distinct event_edition_id) as edition_count,
        coalesce(sum(chips), 0) as chip_count, coalesce(sum(guns), 0) as official_count
      from grains
    ), stats as (
      select coalesce(max(total), 0) as total,
        min(rank_time_ms) as fastest_ms, max(rank_time_ms) as slowest_ms,
        (min(rank_time_ms) filter (where through_time >= (total + 1) / 2)::numeric
          + min(rank_time_ms) filter (where through_time >= (total + 2) / 2)) / 2 as median_ms,
        max(rank_time_ms) filter (where percentile >= 99) as p99_ms,
        max(rank_time_ms) filter (where percentile >= 95) as p95_ms,
        max(rank_time_ms) filter (where percentile >= 90) as p90_ms,
        max(rank_time_ms) filter (where percentile >= 75) as p75_ms,
        max(rank_time_ms) filter (where percentile >= 50) as p50_ms
      from times
    ), summary as materialized (
      select stats.*, field.*, floor(fastest_ms / 1000.0) * 1000 as minimum_ms,
        greatest(1000, ceil((slowest_ms - floor(fastest_ms / 1000.0) * 1000) / 40000.0) * 1000) as width_ms,
        case tier
          when 'all' then slowest_ms when 'top1' then p99_ms when 'top5' then p95_ms
          when 'top10' then p90_ms when 'top25' then p75_ms when 'top50' then p50_ms
        end as cutoff
      from stats cross join field
    ), bins as (
      select floor((t.rank_time_ms - s.minimum_ms) / s.width_ms)::integer as bucket,
        sum(t.finishes) as count
      from by_time t cross join summary s group by 1
    ), search_ids as (
      select p.id from public.performances p
      join public.source_records sr on sr.id = p.source_record_id
      join public.sources s on s.id = sr.source_id
      join public.event_editions ed on ed.id = p.event_edition_id
      where term <> ''
        and p.eligible and not p.unpublished and p.distance_slug = p_distance
        and s.display_allowed and ed.publication_state in ('published', 'frozen')
        and (p_include_wheelchair or p.competition_class = 'open')
        and lower(p.athlete_name) like name_pattern
      union
      select p.id from public.source_records sr join public.performances p on p.source_record_id = sr.id
      join public.sources s on s.id = sr.source_id
      join public.event_editions ed on ed.id = p.event_edition_id
      where term <> ''
        and sr.normalized_bib = upper(term)
        and p.eligible and not p.unpublished and p.distance_slug = p_distance
        and s.display_allowed and ed.publication_state in ('published', 'frozen')
        and (p_include_wheelchair or p.competition_class = 'open')
    ), searched as materialized (
      select p.id, p.rank_time_ms
      from search_ids i join private.rankings_public_finishes p using (id)
      where p.rank_time_ms <= (select cutoff from summary)
        and (p_sex = 'all' or p.sex = p_sex)
        and (p_include_wheelchair or p.competition_class = 'open')
        and (p_edition_id is null or p.event_edition_id = p_edition_id)
        and (p_edition_ids is null or cardinality(p_edition_ids) = 0 or p.event_edition_id = any(p_edition_ids))
        and (p_year is null or p.edition_year = p_year)
        and (p_from is null or p.result_date >= p_from)
        and (p_until is null or p.result_date < p_until)
    ), match_count as (
      select case when term = '' then
        (select coalesce(sum(finishes), 0)::bigint from by_time where rank_time_ms <= (select cutoff from summary))
      else (select count(*) from searched) end as total
    ), totals as (
      select total, greatest(1, least(greatest(1, coalesce(p_page, 1)),
        ceil(total / 50.0)::integer)) as page from match_count
    ), page_start as materialized (
      select t.rank_time_ms, (m.page - 1)::bigint * 50 - (t.through_time - t.finishes) as skip_ties
      from times t cross join totals m
      where term = '' and m.total > 0
        and t.through_time > (m.page - 1)::bigint * 50
      order by t.rank_time_ms limit 1
    ), page_ids as materialized (
      (select p.id, p.rank_time_ms from private.rankings_public_finishes p
       where p.rank_time_ms between (select rank_time_ms from page_start) and (select cutoff from summary)
         and p.distance_slug = p_distance and (p_sex = 'all' or p.sex = p_sex)
         and (p_include_wheelchair or p.competition_class = 'open')
         and (p_edition_id is null or p.event_edition_id = p_edition_id)
         and (p_edition_ids is null or cardinality(p_edition_ids) = 0 or p.event_edition_id = any(p_edition_ids))
         and (p_year is null or p.edition_year = p_year)
         and (p_from is null or p.result_date >= p_from)
         and (p_until is null or p.result_date < p_until)
       order by p.rank_time_ms, p.id limit 50 offset (select skip_ties from page_start))
      union all
      (select id, rank_time_ms from searched order by rank_time_ms, id
       limit 50 offset (select (page - 1)::bigint * 50 from totals))
    ), rows as (
      select p.id, p.athlete_name, p.sex, p.distance_slug, p.rank_time_ms, p.rank_clock,
        p.age_years, p.result_date, p.event_name, p.edition_year, p.attribution, p.source_url, p.bib,
        p.competition_class,
        t.through_time - t.finishes + 1 as place, t.percentile, t.total as cohort_total
      from page_ids i join private.rankings_public_finishes p using (id)
      join times t on t.rank_time_ms = i.rank_time_ms
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.rank_time_ms, r.id) from rows r), '[]'::jsonb),
      'total', t.total, 'cohortTotal', s.total, 'page', t.page, 'pageSize', 50,
      'windowFrom', p_from, 'windowUntil', p_until,
      'analytics', case when s.total > 0 then jsonb_build_object(
        'total', s.total, 'editionCount', s.edition_count, 'fastestMs', s.fastest_ms,
        'slowestMs', s.slowest_ms, 'medianMs', s.median_ms, 'minimumMs', s.minimum_ms,
        'binWidthMs', s.width_ms, 'chipCount', s.chip_count, 'officialCount', s.official_count,
        'benchmarks', jsonb_build_object('top1Ms', s.p99_ms, 'top5Ms', s.p95_ms,
          'top10Ms', s.p90_ms, 'top25Ms', s.p75_ms, 'medianMs', s.median_ms),
        'bins', coalesce((select jsonb_agg(to_jsonb(b) order by b.bucket) from bins b), '[]'::jsonb)
      ) else null end
    )
    from totals t cross join summary s
  );
end;
$$;

revoke all on function public.rankings_page_scoped(text, text, integer, text, integer, date, date, bigint, text, boolean, bigint[]) from public;
grant execute on function public.rankings_page_scoped(text, text, integer, text, integer, date, date, bigint, text, boolean, bigint[])
  to anon, authenticated, service_role;

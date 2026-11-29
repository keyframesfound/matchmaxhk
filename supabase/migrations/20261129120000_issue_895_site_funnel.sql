-- Issue #895: first-party public-site funnel + staff analytics reads.
--
-- Privacy: each raw row holds ONLY a coarse event name, the existing anonymous
-- viewer key (per-tab under Essential-only), locale (en|zh) and viewport
-- (mobile|desktop). No IP, UA, query text, form input, names or phones.
-- Raw rows are rolled into daily aggregates and pruned after 90 days.

create table if not exists public.site_funnel_events (
  id bigserial primary key,
  event_type text not null check (event_type in (
    'landing_view', 'explore_search_used', 'tutor_saved', 'case_request_started',
    'case_request_submitted', 'auth_started', 'auth_completed'
  )),
  viewer_key text not null check (viewer_key ~ '^([0-9a-f-]{8,64}|anonymous)$'),
  locale text not null check (locale in ('en', 'zh')),
  viewport text not null check (viewport in ('mobile', 'desktop')),
  created_at timestamptz not null default now()
);

create index if not exists site_funnel_events_created_idx
  on public.site_funnel_events (created_at);
create index if not exists site_funnel_events_dedupe_idx
  on public.site_funnel_events (viewer_key, event_type, created_at);

alter table public.site_funnel_events enable row level security;
-- No policies: writes go through record_site_funnel_event, reads through the
-- admin RPCs below.

create table if not exists public.site_funnel_daily (
  day date not null,
  event_type text not null,
  locale text not null,
  viewport text not null,
  events integer not null default 0,
  viewers integer not null default 0,
  primary key (day, event_type, locale, viewport)
);
alter table public.site_funnel_daily enable row level security;

-- Write path: validates every field, keeps one row per viewer/event per 30 min,
-- and never raises to the caller (analytics must not break the public site).
create or replace function public.record_site_funnel_event(
  p_event_type text,
  p_viewer_key text,
  p_locale text,
  p_viewport text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event_type not in (
    'landing_view', 'explore_search_used', 'tutor_saved', 'case_request_started',
    'case_request_submitted', 'auth_started', 'auth_completed'
  ) or p_locale not in ('en', 'zh')
    or p_viewport not in ('mobile', 'desktop')
    or p_viewer_key is null
    or p_viewer_key !~ '^([0-9a-f-]{8,64}|anonymous)$' then
    return;
  end if;
  if exists (
    select 1 from public.site_funnel_events
    where viewer_key = p_viewer_key and event_type = p_event_type
      and created_at > now() - interval '30 minutes'
  ) then
    return;
  end if;
  insert into public.site_funnel_events (event_type, viewer_key, locale, viewport)
  values (p_event_type, p_viewer_key, p_locale, p_viewport);
exception when others then
  return;
end;
$$;

revoke all on function public.record_site_funnel_event(text, text, text, text) from public;
grant execute on function public.record_site_funnel_event(text, text, text, text) to anon, authenticated;

-- Rollup (HKT days still inside the raw window) + 90-day raw prune.
create or replace function public.rollup_site_funnel()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.site_funnel_daily (day, event_type, locale, viewport, events, viewers)
  select (created_at at time zone 'Asia/Hong_Kong')::date, event_type, locale, viewport,
         count(*), count(distinct viewer_key)
  from public.site_funnel_events
  group by 1, 2, 3, 4
  on conflict (day, event_type, locale, viewport)
  do update set events = excluded.events, viewers = excluded.viewers;

  delete from public.site_funnel_events where created_at < now() - interval '90 days';
end;
$$;
revoke all on function public.rollup_site_funnel() from public;

-- Admin read: site funnel for an HKT date range, optional locale / viewport.
create or replace function public.admin_site_funnel(
  p_from date,
  p_to date,
  p_locale text default null,
  p_viewport text default null
)
returns table (event_type text, events bigint, viewers bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')) then
    raise insufficient_privilege;
  end if;
  return query
  with raw as (
    select e.event_type, e.viewer_key
    from public.site_funnel_events e
    where (e.created_at at time zone 'Asia/Hong_Kong')::date between p_from and p_to
      and (p_locale is null or e.locale = p_locale)
      and (p_viewport is null or e.viewport = p_viewport)
  ),
  raw_days as (
    select distinct (e.created_at at time zone 'Asia/Hong_Kong')::date as day
    from public.site_funnel_events e
  ),
  old as (
    select d.event_type, sum(d.events)::bigint as events, sum(d.viewers)::bigint as viewers
    from public.site_funnel_daily d
    where d.day between p_from and p_to
      and d.day not in (select day from raw_days)
      and (p_locale is null or d.locale = p_locale)
      and (p_viewport is null or d.viewport = p_viewport)
    group by d.event_type
  ),
  fresh as (
    select r.event_type, count(*)::bigint as events, count(distinct r.viewer_key)::bigint as viewers
    from raw r group by r.event_type
  )
  select coalesce(f.event_type, o.event_type),
         coalesce(f.events, 0) + coalesce(o.events, 0),
         coalesce(f.viewers, 0) + coalesce(o.viewers, 0)
  from fresh f full outer join old o on o.event_type = f.event_type;
end;
$$;
revoke all on function public.admin_site_funnel(date, date, text, text) from public;
grant execute on function public.admin_site_funnel(date, date, text, text) to authenticated;

-- Admin read: case funnel straight from case_funnel_events (distinct cases per
-- milestone in the period) plus whether the milestone has EVER been emitted,
-- so the dashboard can show "Not tracked yet" instead of a fake zero.
create or replace function public.admin_case_funnel(p_from date, p_to date)
returns table (event_type text, cases bigint, ever_emitted boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')) then
    raise insufficient_privilege;
  end if;
  return query
  select t.event_type,
         (select count(distinct c.case_id) from public.case_funnel_events c
          where c.event_type = t.event_type
            and (c.created_at at time zone 'Asia/Hong_Kong')::date between p_from and p_to)::bigint,
         exists (select 1 from public.case_funnel_events c2 where c2.event_type = t.event_type)
  from unnest(array[
    'tutor_profile_viewed', 'tutor_requested', 'recommendation_used', 'tutor_pinged',
    'tutor_replied_yes', 'tutor_replied_no', 'parent_approved_ok', 'intro_group_opened',
    'lesson_1_confirmed', 'lesson_2_confirmed', 'fee_invoiced', 'fee_marked_paid',
    'case_stopped_early', 'case_rematch_requested', 'verified_review_published',
    'notes_or_shop_purchase', 'session_logged'
  ]) as t(event_type);
end;
$$;
revoke all on function public.admin_case_funnel(date, date) from public;
grant execute on function public.admin_case_funnel(date, date) to authenticated;

-- Hourly rollup + prune (pg_cron is installed on this project).
select cron.schedule('site-funnel-rollup', '17 * * * *', $cron$select public.rollup_site_funnel()$cron$)
where not exists (select 1 from cron.job where jobname = 'site-funnel-rollup');

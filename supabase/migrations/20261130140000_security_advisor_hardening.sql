-- Security advisor hardening (30 Nov 2026). Behaviour-neutral:
--
-- 1. #895 follow-up: Supabase grants EXECUTE to anon/authenticated explicitly,
--    so `revoke ... from public` left the site-funnel admin RPCs and the
--    rollup callable by anon. The admin RPCs already check has_role inside;
--    the rollup is cron-only.
-- 2. SECURITY DEFINER trigger functions were callable over /rest/v1/rpc.
--    They cannot run outside a trigger, and Postgres does not check EXECUTE
--    when a trigger fires, so revoking only removes them from the API surface.
-- 3. Pin search_path on public functions that had a role-mutable one (they
--    reference public objects, or other schemas fully qualified).

revoke execute on function public.admin_site_funnel(date, date, text, text) from anon;
revoke execute on function public.admin_case_funnel(date, date) from anon;
revoke execute on function public.rollup_site_funnel() from anon, authenticated;

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.prorettype = 'trigger'::regtype
      and p.oid not in (select objid from pg_depend where deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn.sig);
  end loop;

  for fn in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%'
      )
      and p.oid not in (select objid from pg_depend where deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, pg_temp', fn.sig);
  end loop;
end $$;

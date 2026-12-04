-- Master Sheet tutors in automatic matching.
--
-- The team's Google Sheet ("MatchMax Master Sheet", Tutors tab) is the record
-- of every tutor, their WhatsApp number and capacity (Open / Full / Inactive).
-- Many of them have an unpublished row in public.tutors, so staff and the
-- automatic WhatsApp flow could not reach them. This table holds a staff-only
-- copy of the sheet's code, name, phone and capacity, refreshed by staff.
--
-- Matching then works like this:
--   * a parent looking at their own case (website picker): published tutors
--     only, exactly as before;
--   * staff and the automatic flow: published tutors, plus unpublished tutors
--     the sheet marks Open, minus any tutor the sheet marks Full or Inactive.

create table if not exists public.tutor_sheet_contacts (
  tutor_code text primary key,
  display_name text,
  phone text,
  capacity_status text,
  synced_at timestamptz not null default now()
);
alter table public.tutor_sheet_contacts enable row level security;
-- No policies: only service-role server code reads it.

do $$
declare
  d text;
  old_where constant text := 'WHERE t.is_published = true';
  new_where constant text :=
    'WHERE ('
    || '(t.is_published = true AND (COALESCE(is_owner, false) OR NOT EXISTS ('
    || 'SELECT 1 FROM public.tutor_sheet_contacts sc WHERE sc.tutor_code = t.tutor_code '
    || 'AND sc.capacity_status IN (''Full'', ''Inactive''))))'
    || ' OR (NOT COALESCE(is_owner, false) AND t.deletion_requested_at IS NULL '
    || 'AND NOT COALESCE(t.card_hidden_by_ban, false) AND EXISTS ('
    || 'SELECT 1 FROM public.tutor_sheet_contacts sc WHERE sc.tutor_code = t.tutor_code '
    || 'AND sc.capacity_status = ''Open'')))';
begin
  d := pg_get_functiondef('public.match_tutors_for_case(uuid,integer)'::regprocedure);
  if position('tutor_sheet_contacts' in d) = 0 then
    if position(old_where in d) = 0 then
      raise exception 'match_tutors_for_case published filter not found';
    end if;
    d := replace(d, old_where, new_where);
    execute d;
  end if;
end $$;

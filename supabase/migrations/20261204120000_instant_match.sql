-- Instant match (Denise, 4 Dec 2026). After a parent submits a request, the
-- app suggests the 3 best-fit tutors; the parent picks and ranks 1-3; the
-- picked tutors are asked if they are interested; the highest-priority tutor
-- who says yes is matched automatically (staff can undo within 24h). No reply
-- within 12h hands the case to staff. Behind app_settings.instant_match_enabled
-- (default off).

create table if not exists public.case_tutor_invites (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.tutoring_cases(id) on delete cascade,
  tutor_id uuid not null references public.tutors(id) on delete cascade,
  priority smallint not null check (priority between 1 and 3),
  status text not null default 'pending'
    check (status in ('pending', 'interested', 'declined', 'expired', 'cancelled')),
  response_token uuid not null unique default gen_random_uuid(),
  invited_at timestamptz not null default now(),
  responds_by timestamptz not null,
  responded_at timestamptz,
  whatsapp_sent_at timestamptz,
  whatsapp_channel text check (whatsapp_channel is null or whatsapp_channel in ('cloud_api', 'staff_manual')),
  created_by uuid references auth.users(id) on delete set null,
  unique (case_id, tutor_id),
  unique (case_id, priority)
);
create index if not exists case_tutor_invites_pending_idx
  on public.case_tutor_invites (status, responds_by);
alter table public.case_tutor_invites enable row level security;
-- No policies: every read and write goes through service-role server fns.

alter table public.tutoring_cases
  add column if not exists instant_match_state text,
  add column if not exists instant_matched_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tutoring_cases_instant_match_state_check') then
    alter table public.tutoring_cases
      add constraint tutoring_cases_instant_match_state_check
      check (instant_match_state is null
        or instant_match_state in ('awaiting_tutors', 'matched', 'handed_to_staff', 'undone'));
  end if;
end $$;

insert into public.app_settings (key, value)
values ('instant_match_enabled', 'false'::jsonb)
on conflict (key) do nothing;

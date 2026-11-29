-- Issue #896: thin parent confirm for the intro / L1 and a newly proposed L2
-- time, plus the staff WhatsApp mirror. State lives on the existing lesson row
-- (no second store); the confirm itself is also written to case_funnel_events
-- as parent_approved_ok (the #891 hook).

alter table public.case_lessons
  add column if not exists parent_confirm_channel text,
  add column if not exists parent_change_requested_at timestamptz,
  add column if not exists parent_change_note text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'case_lessons_parent_confirm_channel_check'
  ) then
    alter table public.case_lessons
      add constraint case_lessons_parent_confirm_channel_check
      check (parent_confirm_channel is null or parent_confirm_channel in ('web', 'whatsapp_staff'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'case_lessons_parent_change_note_len'
  ) then
    alter table public.case_lessons
      add constraint case_lessons_parent_change_note_len
      check (parent_change_note is null or char_length(parent_change_note) <= 280);
  end if;
end $$;

comment on column public.case_lessons.parent_confirm_channel is
  '#896: how the parent confirmed the intro/L1/L2 time: web (in app) or whatsapp_staff (desk mirror).';
comment on column public.case_lessons.parent_change_requested_at is
  '#896: parent asked for a different intro/L1/L2 time; cleared when the time is confirmed.';

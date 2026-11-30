-- Issue #736: syllabus topic tag on logged scores, and the tutor's
-- "Verify score" mark for a self-reported school test (seen in lesson).
alter table public.case_assessments
  add column if not exists syllabus_topic text,
  add column if not exists verified_by uuid references auth.users(id) on delete set null,
  add column if not exists verified_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'case_assessments_topic_len') then
    alter table public.case_assessments
      add constraint case_assessments_topic_len
      check (syllabus_topic is null or char_length(syllabus_topic) <= 60);
  end if;
end $$;

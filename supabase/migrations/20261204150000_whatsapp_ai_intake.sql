-- WhatsApp AI intake (Denise, 4 Dec 2026). A parent messages the official
-- WhatsApp Business number; Workers AI reads the request into case fields;
-- the case is opened (source 'whatsapp_ai') and instant match invites the 3
-- best-fit tutors automatically. Tutors answer with WhatsApp buttons. Every
-- step is off until the owner flips the switches below.

create table if not exists public.whatsapp_intakes (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text not null unique,
  wa_phone text not null,
  wa_name text,
  raw_text text not null,
  extracted jsonb,
  missing text[] not null default '{}',
  status text not null default 'received'
    check (status in ('received', 'needs_more', 'needs_staff', 'case_created', 'ignored', 'rate_limited')),
  case_id uuid references public.tutoring_cases(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_intakes_phone_idx on public.whatsapp_intakes (wa_phone, created_at desc);
alter table public.whatsapp_intakes enable row level security;
-- No policies: only the service-role webhook and desk server fns touch it.

-- The webhook has no user JWT, so the shortlist RPC must admit the service
-- role (never reachable from a browser: the role comes from the signed JWT).
do $$
declare
  d text;
begin
  d := pg_get_functiondef('public.match_tutors_for_case(uuid,integer)'::regprocedure);
  if position('service_role' in d) = 0 then
    d := replace(
      d,
      'IF NOT (COALESCE(is_owner, false) OR COALESCE(is_admin, false)) THEN',
      'IF NOT (COALESCE(is_owner, false) OR COALESCE(is_admin, false) OR COALESCE(NULLIF(current_setting(''request.jwt.claims'', true), '''')::jsonb ->> ''role'', '''') = ''service_role'') THEN'
    );
    if position('service_role' in d) = 0 then
      raise exception 'match_tutors_for_case gate not found';
    end if;
    execute d;
  end if;
end $$;

insert into public.app_settings (key, value) values
  ('whatsapp_ai_intake_enabled', 'false'::jsonb),
  ('instant_match_parent_whatsapp_enabled', 'false'::jsonb)
on conflict (key) do nothing;

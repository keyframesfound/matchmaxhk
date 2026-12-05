-- #926: the tutor confirmed the end-of-signup WhatsApp steps (messaged the
-- Business number, followed the official Channel, turned notifications on).
-- Self-attested: WhatsApp offers no API to verify a Channel follow or unmute.
alter table public.tutor_applications
  add column if not exists wa_connect_confirmed_at timestamptz;

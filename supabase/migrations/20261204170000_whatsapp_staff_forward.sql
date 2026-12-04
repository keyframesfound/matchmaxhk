-- WhatsApp AI intake, staff forwarding (Denise, 4 Dec 2026). Staff forward a
-- parent's enquiry (with the parent's phone) to the Business number; the
-- case is opened for the parent and replies go back to that staff member.
alter table public.whatsapp_intakes add column if not exists forwarded_by text;

-- Staff WhatsApp numbers, digits with country code, e.g. ["85291234567"].
insert into public.app_settings (key, value)
values ('whatsapp_staff_numbers', '[]'::jsonb)
on conflict (key) do nothing;

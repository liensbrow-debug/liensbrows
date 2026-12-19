-- Herinneringen per e-mail (fase 3).
--
-- Werking:
--  * Een Netlify-functie (elk uur) roept public.reminder_claim aan met een geheim.
--    Die functie zet eerst afspraakherinneringen in de wachtrij (24 uur vooraf) en geeft
--    daarna de berichten terug die nu verstuurd moeten worden. De functie verstuurt ze
--    via Resend en meldt het resultaat terug met public.reminder_done.
--  * Onderhoudsherinneringen bestonden al: die worden gepland bij "afgerond" in het beheer
--    (app.reschedule_maintenance), met de teksten uit treatment_reminders.
--  * Klanten kunnen herinneringen uitzetten in hun profiel (customers.email_reminders).
--  * Noodstop: reminder_config.enabled = false. Testmodus: reminder_config.only_to = één
--    e-mailadres; dan gaat er alleen mail naar dat adres.
--  * Het geheim staat hier alleen als SHA-256-hash; het echte geheim staat in Netlify.

alter table public.customers add column if not exists email_reminders boolean not null default true;
grant update (email_reminders) on public.customers to authenticated;

alter table public.notification_queue add column if not exists claimed_at timestamptz;
alter table public.notification_queue alter column url set default '/account/';
update public.notification_queue set url = '/account/' where url = '/beauty-club/dashboard/' and status = 'pending';

create table if not exists public.reminder_config (
  id           int primary key default 1 check (id = 1),
  enabled      boolean not null default false,
  only_to      text,                       -- testmodus: alleen naar dit adres
  secret_hash  bytea,                      -- sha256 van het geheim in Netlify
  updated_at   timestamptz not null default now()
);
insert into public.reminder_config (id) values (1) on conflict do nothing;
alter table public.reminder_config enable row level security;
create policy "beheer: herinnering-instellingen" on public.reminder_config for select to authenticated using (app.is_admin());
revoke all on public.reminder_config from anon, authenticated;
grant select on public.reminder_config to authenticated;

create or replace function app.reminder_auth(p_secret text) returns public.reminder_config
language plpgsql stable security definer set search_path = '' as $$
declare cfg public.reminder_config;
begin
  select * into cfg from public.reminder_config where id = 1;
  if cfg.secret_hash is null or p_secret is null
     or extensions.digest(p_secret, 'sha256') <> cfg.secret_hash then
    raise exception 'Geen toegang' using errcode = '42501';
  end if;
  return cfg;
end $$;

-- Haalt de berichten op die nu verstuurd moeten worden (en reserveert ze 15 minuten).
create or replace function public.reminder_claim(p_secret text, p_limit int default 40)
returns table (id uuid, email text, first_name text, kind text, title text, body text,
               starts_at timestamptz, treatment text)
language plpgsql security definer set search_path = '' as $$
declare cfg public.reminder_config;
begin
  cfg := app.reminder_auth(p_secret);
  if not cfg.enabled then return; end if;

  -- 1. afspraakherinneringen inplannen: 24 uur vooraf (of meteen als de afspraak later is gemaakt)
  insert into public.notification_queue (customer_id, appointment_id, kind, category, title, body, send_at, dedupe_key)
  select a.customer_id, a.id, 'appointment_reminder', 'service',
         'Herinnering: je afspraak bij DLF Aesthetics', '',
         greatest(now(), a.starts_at - interval '24 hours'), 'appt:' || a.id
    from public.appointments a
   where a.status = 'booked' and a.customer_id is not null
     and a.starts_at between now() + interval '3 hours' and now() + interval '30 hours'
  on conflict (dedupe_key) do nothing;

  -- 2. vervallen herinneringen afsluiten (afspraak geannuleerd/voorbij, klant weg of afgemeld)
  update public.notification_queue q set status = 'cancelled'
   where q.status = 'pending' and q.send_at <= now()
     and (   exists (select 1 from public.customers c where c.id = q.customer_id
                      and (c.status <> 'active' or c.email is null or not c.email_reminders))
          or (q.kind = 'appointment_reminder' and not exists (
                select 1 from public.appointments a where a.id = q.appointment_id
                 and a.status = 'booked' and a.starts_at > now() + interval '2 hours'))
          or q.attempts >= 5);

  -- 3. reserveren en teruggeven
  return query
  with due as (
    select q.id from public.notification_queue q
     join public.customers c on c.id = q.customer_id
    where q.status = 'pending' and q.send_at <= now()
      and q.kind in ('appointment_reminder', 'maintenance')
      and (q.claimed_at is null or q.claimed_at < now() - interval '15 minutes')
      and (cfg.only_to is null or lower(c.email) = lower(cfg.only_to))
    order by q.send_at
    limit least(greatest(p_limit, 1), 100)
    for update of q skip locked
  ), upd as (
    update public.notification_queue q set claimed_at = now(), attempts = q.attempts + 1
      from due where q.id = due.id
    returning q.*
  )
  select u.id, c.email, split_part(c.full_name, ' ', 1), u.kind, u.title, u.body,
         a.starts_at, t.name
    from upd u
    join public.customers c on c.id = u.customer_id
    left join public.appointments a on a.id = u.appointment_id
    left join public.treatments t on t.id = a.treatment_id;
end $$;

-- Resultaat terugmelden
create or replace function public.reminder_done(p_secret text, p_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.reminder_auth(p_secret);
  update public.notification_queue
     set status = case when p_ok then 'sent'::public.notification_status
                       when attempts >= 5 then 'failed'::public.notification_status
                       else status end,
         sent_at = case when p_ok then now() else sent_at end,
         last_error = case when p_ok then null else left(p_error, 500) end,
         claimed_at = case when p_ok then claimed_at else null end
   where id = p_id;
  insert into public.notification_log (queue_id, ok, error) values (p_id, p_ok, left(p_error, 500));
end $$;

revoke all on function public.reminder_claim(text, int), public.reminder_done(text, uuid, boolean, text) from public;
grant execute on function public.reminder_claim(text, int), public.reminder_done(text, uuid, boolean, text) to anon, authenticated;
revoke all on function app.reminder_auth(text) from public, anon, authenticated;

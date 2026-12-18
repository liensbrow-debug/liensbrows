-- =====================================================================
-- Liens Brows Digital Beauty Club — schema, beveiliging (RLS) en kernlogica
-- Migratie 1. Doel: Supabase (Postgres 15+), regio EU.
--
-- Principes
--  * Elke tabel heeft Row Level Security aan.
--  * Klanten LEZEN alleen hun eigen gegevens; alle wijzigingen met
--    bedrijfslogica (boeken, annuleren, stempels, beloningen) lopen via
--    SECURITY DEFINER-functies die zelf rechten en regels controleren.
--  * Stempels en beloningen worden transactioneel toegekend met rij-locks
--    en unieke constraints: een afspraak kan nooit twee keer belonen.
--  * Dubbele boekingen worden in de database zelf geweigerd
--    (exclusion constraint op het tijdsblok).
--  * Alle wijzigingen op kerngegevens komen in audit_log.
--  * Expliciete GRANTs (vereist voor nieuwe Supabase-projecten sinds 2026).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;   -- gen_random_bytes

create schema if not exists app;          -- interne helpers, niet via de API
revoke all on schema app from public;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.appointment_status as enum ('booked','completed','cancelled','no_show');
create type public.appointment_source as enum ('online','whatsapp','admin');
create type public.loyalty_tx_type   as enum ('stamp','correction','reward_conversion');
create type public.reward_status     as enum ('available','redeemed','expired','revoked');
create type public.consent_kind      as enum ('terms','privacy','push_service','push_marketing');
create type public.notification_category as enum ('service','marketing');
create type public.notification_status   as enum ('pending','sent','cancelled','failed');
create type public.admin_role        as enum ('owner','staff');

-- ---------------------------------------------------------------------
-- Beheerders
-- ---------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       public.admin_role not null default 'staff',
  created_at timestamptz not null default now()
);

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid());
$$;

create or replace function app.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid() and a.role = 'owner');
$$;

create or replace function app.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'Geen beheerdersrechten' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Bedrijfsinstellingen (één rij) en loyalty-instellingen (één rij)
-- ---------------------------------------------------------------------
create table public.business_settings (
  id                      smallint primary key default 1 check (id = 1),
  timezone                text not null default 'Europe/Amsterdam',
  slot_step_minutes       int  not null default 15 check (slot_step_minutes between 5 and 60),
  buffer_minutes          int  not null default 15 check (buffer_minutes between 0 and 120),
  min_lead_hours          int  not null default 12 check (min_lead_hours between 0 and 168),
  max_days_ahead          int  not null default 60 check (max_days_ahead between 1 and 365),
  cancel_until_hours      int  not null default 24 check (cancel_until_hours between 0 and 168),
  online_booking_enabled  boolean not null default false,   -- pas aan na go-live-akkoord
  updated_at              timestamptz not null default now()
);
insert into public.business_settings (id) values (1);

create table public.loyalty_settings (
  id                    smallint primary key default 1 check (id = 1),
  active                boolean not null default true,
  visits_required       int  not null default 7  check (visits_required between 1 and 50),
  discount_percent      int  not null default 20 check (discount_percent between 1 and 100),
  validity_days         int  not null default 180 check (validity_days between 7 and 730),
  eligible_treatment_ids uuid[],          -- NULL = alle behandelingen met loyalty_eligible
  terms                 text not null default 'Eenmalig te gebruiken op één in aanmerking komende behandeling. Niet inwisselbaar voor geld en niet te combineren met andere acties.',
  updated_at            timestamptz not null default now()
);
insert into public.loyalty_settings (id) values (1);

-- ---------------------------------------------------------------------
-- Behandelingen, openingstijden, sluitingsdagen
-- ---------------------------------------------------------------------
create table public.treatments (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique,
  name              text not null,
  category          text not null,
  price_cents       int  not null check (price_cents >= 0),
  duration_minutes  int  check (duration_minutes between 5 and 600),  -- NULL = nog niet ingesteld
  description       text,
  page_url          text,
  active            boolean not null default true,
  bookable_online   boolean not null default false,  -- alleen true als duur bekend is
  loyalty_eligible  boolean not null default true,
  maintenance_advice text,          -- door de eigenaar in te vullen, geen standaardadvies
  sort_order        int not null default 0,
  updated_at        timestamptz not null default now(),
  constraint bookable_needs_duration check (not bookable_online or duration_minutes is not null)
);

-- Herinneringsmomenten per behandeling (bijv. 35/42/49 dagen); volledig instelbaar
create table public.treatment_reminders (
  id            uuid primary key default gen_random_uuid(),
  treatment_id  uuid not null references public.treatments(id) on delete cascade,
  offset_days   int  not null check (offset_days between 1 and 730),
  title         text not null,
  body          text not null,
  active        boolean not null default true,
  unique (treatment_id, offset_days)
);

create table public.business_hours (
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = zondag (Postgres dow)
  opens_at   time not null,
  closes_at  time not null,
  check (closes_at > opens_at),
  primary key (weekday, opens_at)
);

create table public.closures (
  id         uuid primary key default gen_random_uuid(),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  reason     text,                       -- alleen zichtbaar voor beheer
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Klanten
-- ---------------------------------------------------------------------
create table public.customers (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid unique references auth.users(id) on delete set null,
  full_name      text not null check (char_length(full_name) between 1 and 120),
  email          text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone          text check (phone is null or phone ~ '^\+?[0-9 ()-]{8,20}$'),
  status         text not null default 'active' check (status in ('active','blocked','deleted')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create unique index customers_email_uq on public.customers (lower(email)) where email is not null and status <> 'deleted';
create index customers_phone_idx on public.customers (regexp_replace(phone, '[^0-9]', '', 'g'));

create or replace function app.current_customer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c where c.user_id = auth.uid() and c.status = 'active';
$$;

-- ---------------------------------------------------------------------
-- Afspraken
-- ---------------------------------------------------------------------
create table public.appointments (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid references public.customers(id) on delete restrict,
  guest_name      text,                        -- WhatsApp-klant zonder klantrecord
  guest_phone     text,
  treatment_id    uuid not null references public.treatments(id),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  blocked_until   timestamptz not null,        -- ends_at + buffer
  status          public.appointment_status not null default 'booked',
  source          public.appointment_source not null,
  price_cents     int not null check (price_cents >= 0),   -- prijs op moment van boeken
  completed_at    timestamptz,
  cancelled_at    timestamptz,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_at > starts_at and blocked_until >= ends_at),
  check (customer_id is not null or guest_name is not null),
  -- één behandelstoel: geen overlappende actieve afspraken
  constraint no_double_booking exclude using gist (
    tstzrange(starts_at, blocked_until, '[)') with &&
  ) where (status = 'booked')
);
create index appointments_customer_idx on public.appointments (customer_id, starts_at desc);
create index appointments_start_idx on public.appointments (starts_at);

-- Interne notities alleen voor beheer (aparte tabel = nooit zichtbaar voor klant)
create table public.appointment_notes (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  note           text not null,
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Loyalty
-- ---------------------------------------------------------------------
create table public.loyalty_accounts (
  customer_id      uuid primary key references public.customers(id) on delete cascade,
  stamps           int not null default 0 check (stamps >= 0),
  lifetime_stamps  int not null default 0 check (lifetime_stamps >= 0),
  updated_at       timestamptz not null default now()
);

create table public.loyalty_transactions (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers(id) on delete cascade,
  appointment_id  uuid references public.appointments(id) on delete set null,
  type            public.loyalty_tx_type not null,
  delta           int not null check (delta <> 0),
  reason          text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  check (type <> 'correction' or char_length(coalesce(reason,'')) >= 3)
);
-- Een afspraak levert maximaal één stempel op
create unique index loyalty_one_stamp_per_appointment
  on public.loyalty_transactions (appointment_id) where type = 'stamp';
create index loyalty_tx_customer_idx on public.loyalty_transactions (customer_id, created_at desc);

create table public.rewards (
  id                       uuid primary key default gen_random_uuid(),
  customer_id              uuid not null references public.customers(id) on delete cascade,
  code                     text not null unique,
  discount_percent         int not null check (discount_percent between 1 and 100),
  eligible_treatment_ids   uuid[],
  terms                    text not null,
  status                   public.reward_status not null default 'available',
  issued_at                timestamptz not null default now(),
  expires_at               timestamptz not null,
  redeemed_at              timestamptz,
  redeemed_appointment_id  uuid references public.appointments(id),
  redeemed_by              uuid references auth.users(id),
  source_transaction_id    uuid unique references public.loyalty_transactions(id)
);
create index rewards_customer_idx on public.rewards (customer_id, status);

-- ---------------------------------------------------------------------
-- Toestemmingen (append-only) en push
-- ---------------------------------------------------------------------
create table public.consents (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers(id) on delete cascade,
  kind         public.consent_kind not null,
  granted      boolean not null,
  version      text not null,
  created_at   timestamptz not null default now()
);
create index consents_lookup on public.consents (customer_id, kind, created_at desc);

create or replace function app.has_consent(p_customer uuid, p_kind public.consent_kind) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.granted from public.consents c
                   where c.customer_id = p_customer and c.kind = p_kind
                   order by c.created_at desc limit 1), false);
$$;

create table public.push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers(id) on delete cascade,
  endpoint        text not null unique,
  p256dh          text not null,
  auth_secret     text not null,
  user_agent      text,
  created_at      timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count   int not null default 0
);

create table public.notification_queue (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers(id) on delete cascade,
  appointment_id  uuid references public.appointments(id) on delete set null,
  kind            text not null,                 -- 'maintenance', 'appointment_reminder', 'broadcast'
  category        public.notification_category not null,
  title           text not null,
  body            text not null,
  url             text not null default '/beauty-club/dashboard/',
  send_at         timestamptz not null,
  status          public.notification_status not null default 'pending',
  attempts        int not null default 0,
  last_error      text,
  dedupe_key      text not null unique,          -- voorkomt dubbele meldingen
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index notification_due_idx on public.notification_queue (send_at) where status = 'pending';

create table public.notification_log (
  id               uuid primary key default gen_random_uuid(),
  queue_id         uuid references public.notification_queue(id) on delete set null,
  subscription_id  uuid references public.push_subscriptions(id) on delete set null,
  ok               boolean not null,
  http_status      int,
  error            text,
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Audit log + generieke trigger
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigserial primary key,
  actor       uuid,
  action      text not null,
  table_name  text not null,
  row_id      text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, action, table_name, row_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id',
                   (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'customer_id'),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['customers','appointments','loyalty_transactions','rewards',
                           'treatments','treatment_reminders','loyalty_settings','business_settings',
                           'business_hours','closures','admin_users']
  loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
                    for each row execute function app.audit()', t);
  end loop;
end $$;

-- updated_at bijhouden
create or replace function app.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['customers','appointments','treatments','loyalty_settings','business_settings']
  loop
    execute format('create trigger touch_%1$s before update on public.%1$I
                    for each row execute function app.touch()', t);
  end loop;
end $$;

-- =====================================================================
-- Kernlogica
-- =====================================================================

-- Nieuwe of bevestigde gebruiker koppelen aan een klantrecord.
--  * Bestaat er al een (door beheer aangemaakt) klantrecord met hetzelfde e-mailadres,
--    dan wordt pas gekoppeld zodra het e-mailadres is bevestigd.
--  * Koppelen op telefoonnummer gebeurt bewust NIET automatisch (niet geverifieerd);
--    dat doet de beheerder.
create or replace function app.handle_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_name text;
begin
  if exists (select 1 from public.customers c where c.user_id = new.id) then return new; end if;
  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));

  select c.id into v_customer from public.customers c
   where lower(c.email) = lower(new.email) and c.user_id is null and c.status = 'active'
   limit 1 for update;

  if v_customer is not null then
    if new.email_confirmed_at is null then return new; end if;   -- wachten op bevestiging
    update public.customers set user_id = new.id where id = v_customer;
  else
    insert into public.customers (user_id, full_name, email, phone)
    values (new.id, left(v_name, 120), lower(new.email), nullif(new.raw_user_meta_data->>'phone', ''));
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_auth_user();
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function app.handle_auth_user();

-- Loyalty-account altijd aanwezig voor elke klant
create or replace function app.ensure_loyalty_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.loyalty_accounts (customer_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger customers_loyalty after insert on public.customers
  for each row execute function app.ensure_loyalty_account();

-- Unieke, goed leesbare kortingscode (geen verwarrende tekens)
create or replace function app.new_reward_code() returns text
language plpgsql volatile set search_path = '' as $$
declare v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_code text; i int;
begin
  loop
    v_code := 'LB-';
    for i in 1..8 loop
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(v_alphabet)), 1);
      if i = 4 then v_code := v_code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.rewards r where r.code = v_code);
  end loop;
  return v_code;
end $$;

-- Plan onderhoudsherinneringen op basis van de laatst afgeronde behandeling.
-- Annuleert eerst alle openstaande onderhoudsherinneringen van de klant.
-- Plant niets als de klant al een toekomstige afspraak heeft.
create or replace function app.reschedule_maintenance(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_last record;
begin
  update public.notification_queue set status = 'cancelled'
   where customer_id = p_customer and kind = 'maintenance' and status = 'pending';

  if exists (select 1 from public.appointments a
              where a.customer_id = p_customer and a.status = 'booked' and a.starts_at > now()) then
    return;
  end if;

  select a.id, a.treatment_id, a.completed_at into v_last
    from public.appointments a
   where a.customer_id = p_customer and a.status = 'completed'
   order by a.completed_at desc limit 1;
  if v_last.id is null then return; end if;

  insert into public.notification_queue (customer_id, appointment_id, kind, category, title, body, send_at, dedupe_key)
  select p_customer, v_last.id, 'maintenance', 'service', r.title, r.body,
         v_last.completed_at + make_interval(days => r.offset_days),
         'maint:' || v_last.id || ':' || r.offset_days
    from public.treatment_reminders r
   where r.treatment_id = v_last.treatment_id and r.active
     and v_last.completed_at + make_interval(days => r.offset_days) > now()
  on conflict (dedupe_key) do update
     set status = 'pending', send_at = excluded.send_at, title = excluded.title, body = excluded.body
   where public.notification_queue.status = 'cancelled';
end $$;

-- Beschikbare tijden voor een behandeling op een dag (geeft alleen tijden, geen gegevens)
create or replace function public.available_slots(p_treatment uuid, p_day date)
returns table (slot_start timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare s public.business_settings; t public.treatments; h record;
        v_start timestamptz; v_end timestamptz; v_block timestamptz;
begin
  select * into s from public.business_settings where id = 1;
  select * into t from public.treatments where id = p_treatment and active and bookable_online;
  if t.id is null or not s.online_booking_enabled then return; end if;
  if p_day < (now() at time zone s.timezone)::date or p_day > (now() at time zone s.timezone)::date + s.max_days_ahead then return; end if;

  for h in select * from public.business_hours where weekday = extract(dow from p_day)::int order by opens_at loop
    v_start := (p_day + h.opens_at) at time zone s.timezone;
    while true loop
      v_end   := v_start + make_interval(mins => t.duration_minutes);
      v_block := v_end + make_interval(mins => s.buffer_minutes);
      exit when v_end > (p_day + h.closes_at) at time zone s.timezone;
      if v_start >= now() + make_interval(hours => s.min_lead_hours)
         and not exists (select 1 from public.appointments a
                          where a.status = 'booked'
                            and tstzrange(a.starts_at, a.blocked_until, '[)') && tstzrange(v_start, v_block, '[)'))
         and not exists (select 1 from public.closures c
                          where tstzrange(c.starts_at, c.ends_at, '[)') && tstzrange(v_start, v_block, '[)')) then
        slot_start := v_start; return next;
      end if;
      v_start := v_start + make_interval(mins => s.slot_step_minutes);
    end loop;
  end loop;
end $$;

-- Klant boekt online (server-side controle op alles)
create or replace function public.book_appointment(p_treatment uuid, p_starts_at timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; t public.treatments; s public.business_settings; v_id uuid;
begin
  v_customer := app.current_customer_id();
  if v_customer is null then raise exception 'Log in om te boeken' using errcode = '42501'; end if;
  select * into s from public.business_settings where id = 1;
  select * into t from public.treatments where id = p_treatment and active and bookable_online;
  if t.id is null then raise exception 'Deze behandeling is niet online te boeken'; end if;
  if not exists (select 1 from public.available_slots(p_treatment, (p_starts_at at time zone s.timezone)::date) x
                  where x.slot_start = p_starts_at) then
    raise exception 'Dit tijdstip is niet (meer) beschikbaar';
  end if;
  begin
    insert into public.appointments (customer_id, treatment_id, starts_at, ends_at, blocked_until,
                                     source, price_cents, created_by)
    values (v_customer, t.id, p_starts_at, p_starts_at + make_interval(mins => t.duration_minutes),
            p_starts_at + make_interval(mins => t.duration_minutes + s.buffer_minutes),
            'online', t.price_cents, auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Dit tijdstip is net door iemand anders geboekt';
  end;
  perform app.reschedule_maintenance(v_customer);   -- lopende herinneringen vervallen
  return v_id;
end $$;

-- Klant annuleert eigen afspraak binnen de termijn; beheer kan altijd
create or replace function public.cancel_appointment(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments; s public.business_settings;
begin
  select * into a from public.appointments where id = p_appointment for update;
  if a.id is null then raise exception 'Afspraak niet gevonden'; end if;
  if not app.is_admin() then
    if a.customer_id is distinct from app.current_customer_id() then
      raise exception 'Geen toegang' using errcode = '42501';
    end if;
    select * into s from public.business_settings where id = 1;
    if a.starts_at < now() + make_interval(hours => s.cancel_until_hours) then
      raise exception 'Annuleren kan tot % uur van tevoren. Stuur ons een WhatsApp-bericht.', s.cancel_until_hours;
    end if;
  end if;
  if a.status <> 'booked' then raise exception 'Deze afspraak kan niet meer geannuleerd worden'; end if;
  update public.appointments set status = 'cancelled', cancelled_at = now() where id = a.id;
  update public.notification_queue set status = 'cancelled'
   where appointment_id = a.id and kind = 'appointment_reminder' and status = 'pending';
  if a.customer_id is not null then perform app.reschedule_maintenance(a.customer_id); end if;
end $$;

-- Beheer: afspraak toevoegen (WhatsApp/handmatig). Overlap wordt alsnog door de DB bewaakt.
create or replace function public.admin_create_appointment(
  p_customer uuid, p_guest_name text, p_guest_phone text, p_treatment uuid,
  p_starts_at timestamptz, p_duration_minutes int default null,
  p_source public.appointment_source default 'whatsapp', p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.treatments; s public.business_settings; v_dur int; v_id uuid;
begin
  perform app.require_admin();
  select * into t from public.treatments where id = p_treatment;
  if t.id is null then raise exception 'Onbekende behandeling'; end if;
  select * into s from public.business_settings where id = 1;
  v_dur := coalesce(p_duration_minutes, t.duration_minutes);
  if v_dur is null then raise exception 'Geef de duur op; deze behandeling heeft nog geen standaardduur'; end if;
  begin
    insert into public.appointments (customer_id, guest_name, guest_phone, treatment_id, starts_at, ends_at,
                                     blocked_until, source, price_cents, created_by)
    values (p_customer, nullif(trim(p_guest_name), ''), nullif(trim(p_guest_phone), ''), t.id, p_starts_at,
            p_starts_at + make_interval(mins => v_dur),
            p_starts_at + make_interval(mins => v_dur + s.buffer_minutes),
            p_source, t.price_cents, auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Er staat al een afspraak op dit tijdstip';
  end;
  if p_note is not null and length(trim(p_note)) > 0 then
    insert into public.appointment_notes (appointment_id, note) values (v_id, p_note);
  end if;
  if p_customer is not null then perform app.reschedule_maintenance(p_customer); end if;
  return v_id;
end $$;

-- Beheer: gastafspraak later aan een klant koppelen
create or replace function public.admin_link_appointment(p_appointment uuid, p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  perform app.require_admin();
  select * into a from public.appointments where id = p_appointment for update;
  if a.id is null then raise exception 'Afspraak niet gevonden'; end if;
  if a.customer_id is not null then raise exception 'Afspraak is al gekoppeld'; end if;
  update public.appointments set customer_id = p_customer where id = a.id;
  -- Was de afspraak al afgerond, ken dan alsnog (eenmalig) de stempel toe
  if a.status = 'completed' then perform app.award_stamp(a.id); end if;
  perform app.reschedule_maintenance(p_customer);
end $$;

-- Stempel toekennen + eventueel beloning uitgeven. Idempotent per afspraak.
create or replace function app.award_stamp(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments; t public.treatments; ls public.loyalty_settings;
        acc public.loyalty_accounts; v_tx uuid; v_conv uuid;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.customer_id is null or a.status <> 'completed' then return; end if;
  select * into ls from public.loyalty_settings where id = 1;
  select * into t from public.treatments where id = a.treatment_id;
  if not ls.active or not t.loyalty_eligible then return; end if;

  -- lock het spaarsaldo van deze klant: serialiseert gelijktijdige toekenningen
  select * into acc from public.loyalty_accounts where customer_id = a.customer_id for update;
  if acc.customer_id is null then
    insert into public.loyalty_accounts (customer_id) values (a.customer_id);
    select * into acc from public.loyalty_accounts where customer_id = a.customer_id for update;
  end if;

  insert into public.loyalty_transactions (customer_id, appointment_id, type, delta, created_by)
  values (a.customer_id, a.id, 'stamp', 1, auth.uid())
  on conflict (appointment_id) where type = 'stamp' do nothing
  returning id into v_tx;
  if v_tx is null then return; end if;     -- al beloond: niets doen

  update public.loyalty_accounts
     set stamps = stamps + 1, lifetime_stamps = lifetime_stamps + 1, updated_at = now()
   where customer_id = a.customer_id
  returning * into acc;

  if acc.stamps >= ls.visits_required then
    insert into public.loyalty_transactions (customer_id, appointment_id, type, delta, reason, created_by)
    values (a.customer_id, a.id, 'reward_conversion', -ls.visits_required, 'Spaarkaart vol', auth.uid())
    returning id into v_conv;
    update public.loyalty_accounts set stamps = stamps - ls.visits_required, updated_at = now()
     where customer_id = a.customer_id;
    insert into public.rewards (customer_id, code, discount_percent, eligible_treatment_ids, terms,
                                expires_at, source_transaction_id)
    values (a.customer_id, app.new_reward_code(), ls.discount_percent, ls.eligible_treatment_ids, ls.terms,
            now() + make_interval(days => ls.validity_days), v_conv);
  end if;
end $$;

-- Beheer: afspraak afronden -> stempel, evt. beloning, herinneringscyclus start
create or replace function public.complete_appointment(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  perform app.require_admin();
  select * into a from public.appointments where id = p_appointment for update;
  if a.id is null then raise exception 'Afspraak niet gevonden'; end if;
  if a.status = 'completed' then return; end if;           -- idempotent
  if a.status <> 'booked' then raise exception 'Alleen geplande afspraken kunnen worden afgerond'; end if;
  update public.appointments set status = 'completed', completed_at = now() where id = a.id;
  perform app.award_stamp(a.id);
  if a.customer_id is not null then perform app.reschedule_maintenance(a.customer_id); end if;
end $$;

create or replace function public.mark_no_show(p_appointment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  perform app.require_admin();
  select * into a from public.appointments where id = p_appointment for update;
  if a.status <> 'booked' then raise exception 'Alleen geplande afspraken'; end if;
  update public.appointments set status = 'no_show' where id = a.id;
  if a.customer_id is not null then perform app.reschedule_maintenance(a.customer_id); end if;
end $$;

-- Beheer: stempels corrigeren met verplichte reden
create or replace function public.adjust_stamps(p_customer uuid, p_delta int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare acc public.loyalty_accounts;
begin
  perform app.require_admin();
  if p_delta = 0 then raise exception 'Correctie mag niet 0 zijn'; end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then raise exception 'Geef een reden op'; end if;
  select * into acc from public.loyalty_accounts where customer_id = p_customer for update;
  if acc.customer_id is null then raise exception 'Klant niet gevonden'; end if;
  if acc.stamps + p_delta < 0 then raise exception 'Saldo kan niet negatief worden'; end if;
  insert into public.loyalty_transactions (customer_id, type, delta, reason, created_by)
  values (p_customer, 'correction', p_delta, trim(p_reason), auth.uid());
  update public.loyalty_accounts
     set stamps = stamps + p_delta,
         lifetime_stamps = greatest(0, lifetime_stamps + p_delta),
         updated_at = now()
   where customer_id = p_customer;
end $$;

-- Beheer: beloning inwisselen (precies één keer)
create or replace function public.redeem_reward(p_code text, p_appointment uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rewards; a public.appointments;
begin
  perform app.require_admin();
  select * into r from public.rewards where code = upper(trim(p_code)) for update;
  if r.id is null then raise exception 'Onbekende code'; end if;
  if r.status <> 'available' then raise exception 'Deze beloning is al gebruikt of niet meer geldig'; end if;
  if r.expires_at < now() then
    update public.rewards set status = 'expired' where id = r.id;
    raise exception 'Deze beloning is verlopen';
  end if;
  if p_appointment is not null then
    select * into a from public.appointments where id = p_appointment;
    if a.customer_id is distinct from r.customer_id then raise exception 'Code hoort bij een andere klant'; end if;
    if r.eligible_treatment_ids is not null and not (a.treatment_id = any (r.eligible_treatment_ids)) then
      raise exception 'Code geldt niet voor deze behandeling';
    end if;
  end if;
  update public.rewards
     set status = 'redeemed', redeemed_at = now(), redeemed_appointment_id = p_appointment, redeemed_by = auth.uid()
   where id = r.id;
end $$;

-- Klant: toestemming geven/intrekken (append-only)
create or replace function public.set_consent(p_kind public.consent_kind, p_granted boolean, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_customer uuid;
begin
  v_customer := app.current_customer_id();
  if v_customer is null then raise exception 'Niet ingelogd' using errcode = '42501'; end if;
  insert into public.consents (customer_id, kind, granted, version) values (v_customer, p_kind, p_granted, p_version);
  if p_kind = 'push_service' and not p_granted then
    delete from public.push_subscriptions where customer_id = v_customer;
  end if;
end $$;

-- Klant: push-abonnement registreren
create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_customer uuid;
begin
  v_customer := app.current_customer_id();
  if v_customer is null then raise exception 'Niet ingelogd' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' then raise exception 'Ongeldig push-adres'; end if;
  insert into public.push_subscriptions (customer_id, endpoint, p256dh, auth_secret, user_agent)
  values (v_customer, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set customer_id = excluded.customer_id, p256dh = excluded.p256dh,
         auth_secret = excluded.auth_secret, failure_count = 0;
end $$;

-- Klant: account verwijderen (AVG). Persoonsgegevens worden gewist;
-- afspraken blijven geanonimiseerd bestaan voor de administratie.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_user uuid := auth.uid();
begin
  v_customer := app.current_customer_id();
  if v_customer is null then raise exception 'Niet ingelogd' using errcode = '42501'; end if;
  update public.appointments set status = 'cancelled', cancelled_at = now()
   where customer_id = v_customer and status = 'booked';
  delete from public.push_subscriptions where customer_id = v_customer;
  update public.notification_queue set status = 'cancelled' where customer_id = v_customer and status = 'pending';
  update public.rewards set status = 'revoked' where customer_id = v_customer and status = 'available';
  update public.customers
     set full_name = 'Verwijderde klant', email = null, phone = null, user_id = null,
         status = 'deleted', deleted_at = now()
   where id = v_customer;
  delete from auth.users where id = v_user;
end $$;

-- Beheer: klantgegevens wijzigen (klant zelf mag alleen naam en telefoon)
create or replace function public.admin_update_customer(p_customer uuid, p_full_name text, p_email text,
                                                       p_phone text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.customers
     set full_name = trim(p_full_name), email = nullif(lower(trim(p_email)), ''),
         phone = nullif(trim(p_phone), ''), status = p_status
   where id = p_customer;
  if not found then raise exception 'Klant niet gevonden'; end if;
end $$;

-- Beheer: afspraak verplaatsen of andere behandeling (overlap blijft bewaakt)
create or replace function public.admin_update_appointment(p_appointment uuid, p_treatment uuid,
                                                          p_starts_at timestamptz, p_duration_minutes int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments; t public.treatments; s public.business_settings; v_dur int;
begin
  perform app.require_admin();
  select * into a from public.appointments where id = p_appointment for update;
  if a.status <> 'booked' then raise exception 'Alleen geplande afspraken kunnen worden gewijzigd'; end if;
  select * into t from public.treatments where id = p_treatment;
  select * into s from public.business_settings where id = 1;
  v_dur := coalesce(p_duration_minutes, t.duration_minutes, extract(epoch from (a.ends_at - a.starts_at))::int / 60);
  begin
    update public.appointments
       set treatment_id = t.id, starts_at = p_starts_at,
           ends_at = p_starts_at + make_interval(mins => v_dur),
           blocked_until = p_starts_at + make_interval(mins => v_dur + s.buffer_minutes),
           price_cents = case when t.id = a.treatment_id then a.price_cents else t.price_cents end
     where id = a.id;
  exception when exclusion_violation then
    raise exception 'Er staat al een afspraak op dit tijdstip';
  end;
end $$;

-- Verlopen beloningen markeren (dagelijks via cron)
create or replace function app.expire_rewards() returns void
language sql security definer set search_path = '' as $$
  update public.rewards set status = 'expired' where status = 'available' and expires_at < now();
$$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.admin_users          enable row level security;
alter table public.business_settings    enable row level security;
alter table public.loyalty_settings     enable row level security;
alter table public.treatments           enable row level security;
alter table public.treatment_reminders  enable row level security;
alter table public.business_hours       enable row level security;
alter table public.closures             enable row level security;
alter table public.customers            enable row level security;
alter table public.appointments         enable row level security;
alter table public.appointment_notes    enable row level security;
alter table public.loyalty_accounts     enable row level security;
alter table public.loyalty_transactions enable row level security;
alter table public.rewards              enable row level security;
alter table public.consents             enable row level security;
alter table public.push_subscriptions   enable row level security;
alter table public.notification_queue   enable row level security;
alter table public.notification_log     enable row level security;
alter table public.audit_log            enable row level security;

-- Publiek leesbaar: actieve behandelingen, openingstijden, programma-instellingen
create policy "publiek: behandelingen" on public.treatments for select to anon, authenticated using (active or app.is_admin());
create policy "publiek: openingstijden" on public.business_hours for select to anon, authenticated using (true);
create policy "publiek: bedrijfsinstellingen" on public.business_settings for select to anon, authenticated using (true);
create policy "publiek: loyalty-instellingen" on public.loyalty_settings for select to anon, authenticated using (true);

-- Klant: alleen eigen gegevens lezen
create policy "klant: eigen profiel" on public.customers for select to authenticated
  using (user_id = auth.uid() or app.is_admin());
create policy "klant: eigen profiel wijzigen" on public.customers for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "klant: eigen afspraken" on public.appointments for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen saldo" on public.loyalty_accounts for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen transacties" on public.loyalty_transactions for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen beloningen" on public.rewards for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen toestemmingen" on public.consents for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen push" on public.push_subscriptions for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());
create policy "klant: eigen push verwijderen" on public.push_subscriptions for delete to authenticated
  using (customer_id = app.current_customer_id());
create policy "klant: eigen meldingen" on public.notification_queue for select to authenticated
  using (customer_id = app.current_customer_id() or app.is_admin());

-- Alleen beheer
create policy "beheer: admins zien" on public.admin_users for select to authenticated using (app.is_admin());
create policy "beheer: admins beheren" on public.admin_users for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy "beheer: sluitingen" on public.closures for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: notities" on public.appointment_notes for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: herinneringen" on public.treatment_reminders for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: behandelingen" on public.treatments for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: openingstijden" on public.business_hours for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: bedrijfsinstellingen" on public.business_settings for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: loyalty-instellingen" on public.loyalty_settings for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: klanten aanmaken" on public.customers for insert to authenticated with check (app.is_admin());
create policy "beheer: meldingen" on public.notification_queue for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy "beheer: meldingslog" on public.notification_log for select to authenticated using (app.is_admin());
create policy "beheer: auditlog" on public.audit_log for select to authenticated using (app.is_admin());

-- =====================================================================
-- Grants (expliciet; RLS bepaalt daarna welke rijen)
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant usage on schema app to authenticated, anon;  -- nodig voor policies die app.* aanroepen
grant execute on function app.is_admin(), app.is_owner(), app.current_customer_id() to anon, authenticated;

grant select on public.treatments, public.business_hours, public.business_settings, public.loyalty_settings to anon, authenticated;
grant select on public.customers, public.appointments, public.loyalty_accounts, public.loyalty_transactions,
                public.rewards, public.consents, public.push_subscriptions, public.notification_queue,
                public.admin_users, public.closures, public.appointment_notes, public.treatment_reminders,
                public.notification_log, public.audit_log to authenticated;
-- Klant mag alleen naam en telefoon zelf wijzigen; overige kolommen via beheer
grant update (full_name, phone) on public.customers to authenticated;
grant delete on public.push_subscriptions to authenticated;
-- Beheer-schrijfrechten (RLS beperkt tot admins)
grant insert, update, delete on public.treatments, public.treatment_reminders, public.business_hours,
                               public.closures, public.appointment_notes, public.notification_queue,
                               public.admin_users to authenticated;
grant insert on public.customers to authenticated;
grant update on public.business_settings, public.loyalty_settings to authenticated;

grant execute on function public.available_slots(uuid, date) to anon, authenticated;
grant execute on function public.book_appointment(uuid, timestamptz),
                          public.cancel_appointment(uuid),
                          public.set_consent(public.consent_kind, boolean, text),
                          public.register_push(text, text, text, text),
                          public.delete_my_account(),
                          public.admin_create_appointment(uuid, text, text, uuid, timestamptz, int, public.appointment_source, text),
                          public.admin_link_appointment(uuid, uuid),
                          public.complete_appointment(uuid),
                          public.mark_no_show(uuid),
                          public.adjust_stamps(uuid, int, text),
                          public.redeem_reward(text, uuid),
                          public.admin_update_customer(uuid, text, text, text, text),
                          public.admin_update_appointment(uuid, uuid, timestamptz, int)
  to authenticated;

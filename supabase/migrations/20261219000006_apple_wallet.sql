-- =====================================================================
-- Liens Brows Beauty Club — Apple Wallet (PassKit) koppeling
-- Migratie 6. Alleen toevoegingen; bestaande tabellen en data blijven intact.
--
-- Ontwerp
-- * Eén Wallet-pas per klant (wallet_passes). Serial + authenticationToken
--   worden door de database gemaakt (crypto-random) en nooit aan anderen getoond.
-- * De Netlify-functie /api/wallet/* gebruikt alléén de publieke (anon) sleutel.
--   Elke functie hieronder controleert zelf serial + token, of een kortlevende
--   downloadcode van een ingelogde klant. Er is geen service-role-sleutel nodig.
-- * Bij elke wijziging in stempels, beloningen, naam of spaarkaartregels wordt
--   wallet_passes.updated_at bijgewerkt en (via pg_net) een push-verzoek naar
--   /api/wallet/push gestuurd. Die functie stuurt de APNs-push; de iPhone haalt
--   daarna zelf de nieuwe pas op.
-- =====================================================================

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------
-- Klantnummer (staat op de pas en in de QR-code)
-- ---------------------------------------------------------------------
create sequence if not exists public.customer_member_seq start 100001;

alter table public.customers add column if not exists member_no text;

update public.customers c
   set member_no = 'LB' || nextval('public.customer_member_seq')::text
  from (select id from public.customers where member_no is null order by created_at, id) o
 where c.id = o.id;

alter table public.customers
  alter column member_no set default ('LB' || nextval('public.customer_member_seq')::text),
  alter column member_no set not null;
create unique index if not exists customers_member_no_uq on public.customers (member_no);

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------
create table public.wallet_config (
  id            smallint primary key default 1 check (id = 1),
  push_url      text not null default 'https://liensbrows.nl/api/wallet/push',
  enabled       boolean not null default true,
  updated_at    timestamptz not null default now()
);
insert into public.wallet_config (id) values (1) on conflict do nothing;

create table public.wallet_passes (
  serial        uuid primary key default gen_random_uuid(),
  customer_id   uuid not null unique references public.customers(id) on delete cascade,
  auth_token    text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.wallet_devices (
  device_library_id text primary key check (char_length(device_library_id) between 1 and 200),
  push_token        text not null check (char_length(push_token) between 1 and 400),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.wallet_registrations (
  device_library_id text not null references public.wallet_devices(device_library_id) on delete cascade,
  serial            uuid not null references public.wallet_passes(serial) on delete cascade,
  created_at        timestamptz not null default now(),
  primary key (device_library_id, serial)
);
create index wallet_registrations_serial_idx on public.wallet_registrations (serial);

create table public.wallet_download_tokens (
  token        text primary key,
  customer_id  uuid not null references public.customers(id) on delete cascade,
  expires_at   timestamptz not null
);

alter table public.wallet_config          enable row level security;
alter table public.wallet_passes          enable row level security;
alter table public.wallet_devices         enable row level security;
alter table public.wallet_registrations   enable row level security;
alter table public.wallet_download_tokens enable row level security;
-- Geen policies: alleen de security-definer-functies hieronder komen erbij.
revoke all on public.wallet_config, public.wallet_passes, public.wallet_devices,
              public.wallet_registrations, public.wallet_download_tokens from anon, authenticated;

-- Wijzigingen aan passen vastleggen in de audit-log (zonder token-waarden).
create or replace function app.audit_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, action, table_name, row_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce((case when tg_op = 'DELETE' then old.customer_id else new.customer_id end)::text, ''),
          case when tg_op in ('UPDATE','DELETE') then jsonb_build_object('serial', old.serial) end,
          case when tg_op in ('INSERT','UPDATE') then jsonb_build_object('serial', new.serial) end);
  return coalesce(new, old);
end $$;
create trigger audit_wallet_passes after insert or delete on public.wallet_passes
  for each row execute function app.audit_wallet();

-- ---------------------------------------------------------------------
-- Inhoud van de pas
-- ---------------------------------------------------------------------
create or replace function app.wallet_payload(p_serial uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare wp public.wallet_passes; c public.customers; acc public.loyalty_accounts;
        ls public.loyalty_settings; r public.rewards;
begin
  select * into wp from public.wallet_passes where serial = p_serial;
  if wp.serial is null then return null; end if;
  select * into c from public.customers where id = wp.customer_id;
  if c.id is null or c.status <> 'active' then return null; end if;
  select * into acc from public.loyalty_accounts where customer_id = c.id;
  select * into ls from public.loyalty_settings where id = 1;
  select * into r from public.rewards
   where customer_id = c.id and status = 'available' and expires_at > now()
   order by expires_at limit 1;
  return jsonb_build_object(
    'serial', wp.serial,
    'auth_token', wp.auth_token,
    'updated_at', extract(epoch from wp.updated_at),
    'member_no', c.member_no,
    'full_name', c.full_name,
    'stamps', coalesce(acc.stamps, 0),
    'lifetime_stamps', coalesce(acc.lifetime_stamps, 0),
    'program_active', ls.active,
    'visits_required', ls.visits_required,
    'discount_percent', ls.discount_percent,
    'terms', ls.terms,
    'reward', case when r.id is null then null else jsonb_build_object(
                'code', r.code, 'discount_percent', r.discount_percent,
                'expires_at', r.expires_at) end,
    'available_rewards', (select count(*) from public.rewards
                           where customer_id = c.id and status = 'available' and expires_at > now())
  );
end $$;

create or replace function app.wallet_check(p_serial uuid, p_auth text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.wallet_passes
                  where serial = p_serial and auth_token = p_auth and char_length(coalesce(p_auth,'')) >= 32);
$$;

-- ---------------------------------------------------------------------
-- Push-trigger: pas markeren als gewijzigd en push laten versturen
-- ---------------------------------------------------------------------
create or replace function app.wallet_touch(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare wp public.wallet_passes; cfg public.wallet_config;
begin
  update public.wallet_passes set updated_at = clock_timestamp()
   where customer_id = p_customer
  returning * into wp;
  if wp.serial is null then return; end if;
  select * into cfg from public.wallet_config where id = 1;
  if cfg.enabled and exists (select 1 from public.wallet_registrations where serial = wp.serial) then
    perform net.http_post(
      url     := cfg.push_url,
      body    := jsonb_build_object('serial', wp.serial, 'auth', wp.auth_token),
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 8000);
  end if;
end $$;

create or replace function app.wallet_on_customer_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.wallet_touch(coalesce(new.customer_id, old.customer_id));
  return null;
end $$;

create or replace function app.wallet_on_name_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.full_name is distinct from old.full_name or new.status is distinct from old.status then
    perform app.wallet_touch(new.id);
  end if;
  return null;
end $$;

create or replace function app.wallet_on_settings_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x uuid;
begin
  for x in select customer_id from public.wallet_passes loop
    perform app.wallet_touch(x);
  end loop;
  return null;
end $$;

create trigger wallet_loyalty_accounts after insert or update on public.loyalty_accounts
  for each row execute function app.wallet_on_customer_change();
create trigger wallet_rewards after insert or update on public.rewards
  for each row execute function app.wallet_on_customer_change();
create trigger wallet_customers after update on public.customers
  for each row execute function app.wallet_on_name_change();
create trigger wallet_loyalty_settings after update on public.loyalty_settings
  for each statement execute function app.wallet_on_settings_change();

-- ---------------------------------------------------------------------
-- Klant (ingelogd): downloadcode voor "Add to Apple Wallet"
-- ---------------------------------------------------------------------
create or replace function public.wallet_issue_download() returns text
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_token text;
begin
  v_customer := app.current_customer_id();
  if v_customer is null then raise exception 'Niet ingelogd' using errcode = '42501'; end if;
  insert into public.wallet_passes (customer_id) values (v_customer) on conflict (customer_id) do nothing;
  delete from public.wallet_download_tokens where expires_at < now();
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.wallet_download_tokens (token, customer_id, expires_at)
  values (v_token, v_customer, now() + interval '10 minutes');
  return v_token;
end $$;

-- Netlify-functie: pas ophalen met downloadcode
create or replace function public.wallet_pass_by_download(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.wallet_download_tokens; v_serial uuid;
begin
  if char_length(coalesce(p_token,'')) <> 48 then return null; end if;
  select * into t from public.wallet_download_tokens where token = p_token and expires_at > now();
  if t.token is null then return null; end if;
  select serial into v_serial from public.wallet_passes where customer_id = t.customer_id;
  return app.wallet_payload(v_serial);
end $$;

-- ---------------------------------------------------------------------
-- Apple Wallet web service (aangeroepen door de Netlify-functie)
-- ---------------------------------------------------------------------
create or replace function public.wallet_pass_by_serial(p_serial uuid, p_auth text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.wallet_check(p_serial, p_auth) then return null; end if;
  return app.wallet_payload(p_serial);
end $$;

-- 201 = nieuw geregistreerd, 200 = bestond al, 401 = geweigerd
create or replace function public.wallet_register(p_serial uuid, p_auth text, p_device text, p_push_token text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_new boolean;
begin
  if not app.wallet_check(p_serial, p_auth) then return 401; end if;
  if char_length(coalesce(p_device,'')) not between 1 and 200
     or char_length(coalesce(p_push_token,'')) not between 1 and 400 then return 400; end if;
  insert into public.wallet_devices (device_library_id, push_token) values (p_device, p_push_token)
  on conflict (device_library_id) do update set push_token = excluded.push_token, updated_at = now();
  insert into public.wallet_registrations (device_library_id, serial) values (p_device, p_serial)
  on conflict do nothing
  returning true into v_new;
  return case when v_new then 201 else 200 end;
end $$;

create or replace function public.wallet_unregister(p_serial uuid, p_auth text, p_device text)
returns int language plpgsql security definer set search_path = '' as $$
begin
  if not app.wallet_check(p_serial, p_auth) then return 401; end if;
  delete from public.wallet_registrations where device_library_id = p_device and serial = p_serial;
  delete from public.wallet_devices d where d.device_library_id = p_device
     and not exists (select 1 from public.wallet_registrations r where r.device_library_id = d.device_library_id);
  return 200;
end $$;

-- Welke passen op dit toestel zijn gewijzigd sinds de tag? (Apple stuurt hier geen token mee.)
create or replace function public.wallet_updated_serials(p_device text, p_since text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_since bigint; v_serials jsonb; v_last bigint;
begin
  -- tag = microseconden sinds 1970 (exact vergelijkbaar, geen afrondingsfouten)
  v_since := case when p_since ~ '^[0-9]{1,18}$' then p_since::bigint end;
  select coalesce(jsonb_agg(p.serial::text), '[]'::jsonb),
         max((extract(epoch from p.updated_at) * 1000000)::bigint)
    into v_serials, v_last
    from public.wallet_registrations r join public.wallet_passes p on p.serial = r.serial
   where r.device_library_id = p_device
     and (v_since is null or (extract(epoch from p.updated_at) * 1000000)::bigint > v_since);
  if jsonb_array_length(v_serials) = 0 then return null; end if;
  return jsonb_build_object('serialNumbers', v_serials, 'lastUpdated', v_last::text);
end $$;

-- Push-adressen voor één pas (alleen met het pas-token)
create or replace function public.wallet_push_targets(p_serial uuid, p_auth text) returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  if not app.wallet_check(p_serial, p_auth) then return null; end if;
  return array(select distinct d.push_token from public.wallet_registrations r
                 join public.wallet_devices d on d.device_library_id = r.device_library_id
                where r.serial = p_serial);
end $$;

-- APNs meldde: token ongeldig -> toestel opruimen
create or replace function public.wallet_drop_push_token(p_serial uuid, p_auth text, p_push_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.wallet_check(p_serial, p_auth) then return; end if;
  delete from public.wallet_devices d
   where d.push_token = p_push_token
     and exists (select 1 from public.wallet_registrations r
                  where r.device_library_id = d.device_library_id and r.serial = p_serial);
end $$;

-- ---------------------------------------------------------------------
-- Beheer
-- ---------------------------------------------------------------------
create or replace function public.admin_wallet_status(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wp public.wallet_passes;
begin
  perform app.require_admin();
  select * into wp from public.wallet_passes where customer_id = p_customer;
  if wp.serial is null then return jsonb_build_object('has_pass', false); end if;
  return jsonb_build_object('has_pass', true, 'created_at', wp.created_at, 'updated_at', wp.updated_at,
    'devices', (select count(*) from public.wallet_registrations where serial = wp.serial));
end $$;

-- Pas opnieuw naar de toestellen sturen (bijv. na een storing)
create or replace function public.admin_wallet_refresh(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  perform app.wallet_touch(p_customer);
end $$;

-- Pas intrekken en opnieuw uitgeven (bijv. telefoon kwijt). De oude pas wordt ongeldig;
-- de klant voegt de nieuwe toe via het portaal.
create or replace function public.admin_wallet_reissue(p_customer uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if char_length(coalesce(trim(p_reason), '')) < 3 then raise exception 'Geef een reden op'; end if;
  delete from public.wallet_passes where customer_id = p_customer;
  insert into public.audit_log (actor, action, table_name, row_id, new_data)
  values (auth.uid(), 'REISSUE', 'wallet_passes', p_customer::text, jsonb_build_object('reason', trim(p_reason)));
end $$;

-- Beheer: klant zoeken op klantnummer (QR-code van de pas)
create or replace function public.admin_customer_by_member_no(p_member_no text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c
   where app.is_admin() and c.member_no = upper(trim(p_member_no)) and c.status <> 'deleted';
$$;

-- ---------------------------------------------------------------------
-- Rechten
-- ---------------------------------------------------------------------
revoke all on function app.wallet_payload(uuid), app.wallet_check(uuid, text), app.wallet_touch(uuid)
  from public, anon, authenticated;
revoke all on function public.wallet_issue_download(), public.wallet_pass_by_download(text),
  public.wallet_pass_by_serial(uuid, text), public.wallet_register(uuid, text, text, text),
  public.wallet_unregister(uuid, text, text), public.wallet_updated_serials(text, text),
  public.wallet_push_targets(uuid, text), public.wallet_drop_push_token(uuid, text, text),
  public.admin_wallet_status(uuid), public.admin_wallet_refresh(uuid),
  public.admin_wallet_reissue(uuid, text), public.admin_customer_by_member_no(text)
  from public, anon, authenticated;

grant execute on function public.wallet_issue_download() to authenticated;
grant execute on function public.wallet_pass_by_download(text), public.wallet_pass_by_serial(uuid, text),
  public.wallet_register(uuid, text, text, text), public.wallet_unregister(uuid, text, text),
  public.wallet_updated_serials(text, text), public.wallet_push_targets(uuid, text),
  public.wallet_drop_push_token(uuid, text, text) to anon, authenticated;
grant execute on function public.admin_wallet_status(uuid), public.admin_wallet_refresh(uuid),
  public.admin_wallet_reissue(uuid, text), public.admin_customer_by_member_no(text) to authenticated;

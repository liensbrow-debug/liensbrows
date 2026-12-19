-- =====================================================================
-- Beauty Club — Google Wallet (migratie 7). Alleen toevoegingen.
-- Hergebruikt wallet_passes (serial + token) uit migratie 6.
-- Na een stempel/beloning stuurt app.wallet_touch nu ook een sync-verzoek
-- naar /api/gwallet/sync voor klanten die de kaart in Google Wallet hebben gezet.
-- =====================================================================

alter table public.wallet_passes add column if not exists google_saved_at timestamptz;
alter table public.wallet_config add column if not exists google_sync_url text not null
  default 'https://liensbrows.nl/api/gwallet/sync';

create or replace function app.wallet_touch(p_customer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare wp public.wallet_passes; cfg public.wallet_config;
begin
  update public.wallet_passes set updated_at = clock_timestamp()
   where customer_id = p_customer
  returning * into wp;
  if wp.serial is null then return; end if;
  select * into cfg from public.wallet_config where id = 1;
  if not cfg.enabled then return; end if;
  -- Apple: alleen als er een iPhone geregistreerd is
  if exists (select 1 from public.wallet_registrations where serial = wp.serial) then
    perform net.http_post(url := cfg.push_url,
      body := jsonb_build_object('serial', wp.serial, 'auth', wp.auth_token),
      headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
  -- Google: als de klant de kaart via Google Wallet heeft opgehaald
  if wp.google_saved_at is not null then
    perform net.http_post(url := cfg.google_sync_url,
      body := jsonb_build_object('serial', wp.serial, 'auth', wp.auth_token),
      headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $$;

-- Netlify-functie: kaartgegevens ophalen met downloadcode en Google markeren
create or replace function public.wallet_google_by_download(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.wallet_download_tokens; v_serial uuid;
begin
  if char_length(coalesce(p_token,'')) <> 48 then return null; end if;
  select * into t from public.wallet_download_tokens where token = p_token and expires_at > now();
  if t.token is null then return null; end if;
  update public.wallet_passes set google_saved_at = coalesce(google_saved_at, now())
   where customer_id = t.customer_id returning serial into v_serial;
  return app.wallet_payload(v_serial);
end $$;

create or replace function public.admin_wallet_status(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wp public.wallet_passes;
begin
  perform app.require_admin();
  select * into wp from public.wallet_passes where customer_id = p_customer;
  if wp.serial is null then return jsonb_build_object('has_pass', false); end if;
  return jsonb_build_object('has_pass', true, 'created_at', wp.created_at, 'updated_at', wp.updated_at,
    'devices', (select count(*) from public.wallet_registrations where serial = wp.serial),
    'google', wp.google_saved_at is not null);
end $$;

revoke all on function public.wallet_google_by_download(text) from public, anon, authenticated;
grant execute on function public.wallet_google_by_download(text) to anon, authenticated;
revoke all on function app.wallet_touch(uuid) from public, anon, authenticated;

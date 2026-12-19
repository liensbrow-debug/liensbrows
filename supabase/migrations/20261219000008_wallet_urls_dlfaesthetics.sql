-- Naamswijziging: meldingsadressen van de spaarkaart naar dlfaesthetics.nl.
-- Al uitgevoerd op de live database op 19-12-2026 (na akkoord eigenaar); hier vastgelegd zodat de repo gelijk loopt.
update public.wallet_config
   set push_url = 'https://dlfaesthetics.nl/api/wallet/push',
       google_sync_url = 'https://dlfaesthetics.nl/api/gwallet/sync'
 where id = 1;
alter table public.wallet_config alter column push_url set default 'https://dlfaesthetics.nl/api/wallet/push';
alter table public.wallet_config alter column google_sync_url set default 'https://dlfaesthetics.nl/api/gwallet/sync';

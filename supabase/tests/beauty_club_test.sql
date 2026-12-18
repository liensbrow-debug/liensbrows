-- Liens Brows Beauty Club — automatische test.
-- Draait volledig in één DO-blok en eindigt ALTIJD met een (bewuste) fout,
-- zodat alle testgegevens worden teruggedraaid. De foutmelding bevat het rapport.
do $$
declare
  r text := '';
  pass int := 0; fail int := 0;
  ua uuid := gen_random_uuid();   -- klant A
  ub uuid := gen_random_uuid();   -- klant B
  uadm uuid := gen_random_uuid(); -- beheerder
  ca uuid; cb uuid; tr uuid; tr2 uuid; slot timestamptz; ap uuid; ap2 uuid; i int; n int; code text; ok boolean;
  procedure_dummy int;
begin
  -- ---------- helpers via dynamic SQL ----------
  -- (geen echte functies aanmaken: alles moet teruggedraaid kunnen worden)

  -- Testgebruikers (worden teruggedraaid)
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values (ua,  'authenticated','authenticated','test-a@example.invalid', now(), '{"full_name":"Test A"}', now(), now()),
         (ub,  'authenticated','authenticated','test-b@example.invalid', now(), '{"full_name":"Test B"}', now(), now()),
         (uadm,'authenticated','authenticated','test-admin@example.invalid', now(), '{"full_name":"Test Admin"}', now(), now());
  select id into ca from public.customers where user_id = ua;
  select id into cb from public.customers where user_id = ub;
  if ca is not null and cb is not null and exists (select 1 from public.loyalty_accounts where customer_id = ca)
    then pass := pass+1; r := r || E'\nOK   01 registratie maakt klant + spaarkaart aan';
    else fail := fail+1; r := r || E'\nFOUT 01 registratie maakt klant + spaarkaart aan'; end if;
  insert into public.admin_users (user_id, role) select uadm, 'owner' where uadm is not null;
  delete from public.customers where user_id = uadm;  -- beheerder hoeft geen klant te zijn

  -- Testbehandelingen + instellingen
  insert into public.treatments (slug, name, category, price_cents, duration_minutes, bookable_online)
  values ('test-behandeling','TEST','test',1000,60,true) returning id into tr;
  insert into public.treatments (slug, name, category, price_cents, duration_minutes, bookable_online, loyalty_eligible)
  values ('test-geen-stempel','TEST2','test',1000,30,false,false) returning id into tr2;
  insert into public.treatment_reminders (treatment_id, offset_days, title, body) values (tr, 35, 'Test', 'Test');
  insert into public.business_hours (weekday, opens_at, closes_at) select d, '09:00', '18:00' from generate_series(0,6) d;
  update public.business_settings set online_booking_enabled = true, min_lead_hours = 0;
  update public.loyalty_settings set visits_required = 7, discount_percent = 20;

  -- ===== als klant A =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  execute 'set local role authenticated';

  select s.slot_start into slot from public.available_slots(tr, (now() at time zone 'Europe/Amsterdam')::date + 2) s limit 1;
  if slot is not null then pass := pass+1; r := r || E'\nOK   02 vrije tijden worden berekend';
  else fail := fail+1; r := r || E'\nFOUT 02 vrije tijden worden berekend'; end if;

  begin ap := public.book_appointment(tr, slot); pass := pass+1; r := r || E'\nOK   03 klant kan online boeken';
  exception when others then fail := fail+1; r := r || E'\nFOUT 03 klant kan online boeken: ' || sqlerrm; end;

  ok := false;
  begin perform public.book_appointment(tr, slot); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   04 dubbele boeking op hetzelfde tijdstip geweigerd';
  else fail := fail+1; r := r || E'\nFOUT 04 dubbele boeking op hetzelfde tijdstip geweigerd'; end if;

  ok := false;
  begin perform public.book_appointment(tr, slot + interval '30 minutes'); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   05 overlappende boeking (halverwege) geweigerd';
  else fail := fail+1; r := r || E'\nFOUT 05 overlappende boeking (halverwege) geweigerd'; end if;

  ok := false;
  begin perform public.complete_appointment(ap); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   06 klant kan zichzelf geen stempel geven';
  else fail := fail+1; r := r || E'\nFOUT 06 klant kan zichzelf geen stempel geven'; end if;

  ok := false;
  begin perform public.adjust_stamps(ca, 10, 'hack'); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   07 klant kan stempels niet aanpassen';
  else fail := fail+1; r := r || E'\nFOUT 07 klant kan stempels niet aanpassen'; end if;

  ok := false;
  begin update public.loyalty_accounts set stamps = 99 where customer_id = ca; exception when others then ok := true; end;
  if ok or (select stamps from public.loyalty_accounts where customer_id = ca) = 0 then pass := pass+1; r := r || E'\nOK   08 klant kan spaarsaldo niet direct wijzigen';
  else fail := fail+1; r := r || E'\nFOUT 08 klant kan spaarsaldo niet direct wijzigen'; end if;

  ok := false;
  begin update public.customers set status = 'blocked' where id = ca; exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   09 klant kan alleen naam/telefoon wijzigen';
  else fail := fail+1; r := r || E'\nFOUT 09 klant kan alleen naam/telefoon wijzigen'; end if;

  ok := false;
  begin perform 1 from public.audit_log limit 1; get diagnostics n = row_count; ok := (n = 0); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   10 klant ziet het auditlog niet';
  else fail := fail+1; r := r || E'\nFOUT 10 klant ziet het auditlog niet'; end if;

  -- ===== als klant B =====
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.appointments;
  if n = 0 then pass := pass+1; r := r || E'\nOK   11 klant B ziet afspraken van klant A niet';
  else fail := fail+1; r := r || E'\nFOUT 11 klant B ziet afspraken van klant A niet (' || n || ')'; end if;
  select count(*) into n from public.customers;
  if n = 1 then pass := pass+1; r := r || E'\nOK   12 klant B ziet alleen zijn eigen profiel';
  else fail := fail+1; r := r || E'\nFOUT 12 klant B ziet alleen zijn eigen profiel (' || n || ')'; end if;
  ok := false;
  begin perform public.cancel_appointment(ap); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   13 klant B kan afspraak van A niet annuleren';
  else fail := fail+1; r := r || E'\nFOUT 13 klant B kan afspraak van A niet annuleren'; end if;

  -- ===== anoniem =====
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  ok := false;
  begin select count(*) into n from public.customers; ok := (n = 0); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   14 bezoeker zonder login ziet geen klantgegevens';
  else fail := fail+1; r := r || E'\nFOUT 14 bezoeker zonder login ziet geen klantgegevens'; end if;

  -- ===== als beheerder =====
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', uadm, 'role','authenticated')::text, true);

  perform public.complete_appointment(ap);
  perform public.complete_appointment(ap);   -- tweede keer: mag geen extra stempel geven
  select stamps into n from public.loyalty_accounts where customer_id = ca;
  if n = 1 then pass := pass+1; r := r || E'\nOK   15 afronden geeft precies 1 stempel (ook bij dubbel klikken)';
  else fail := fail+1; r := r || E'\nFOUT 15 afronden geeft precies 1 stempel (' || n || ')'; end if;

  select count(*) into n from public.notification_queue where customer_id = ca and kind = 'maintenance' and status = 'pending';
  if n = 1 then pass := pass+1; r := r || E'\nOK   16 onderhoudsherinnering ingepland na afronden';
  else fail := fail+1; r := r || E'\nFOUT 16 onderhoudsherinnering ingepland na afronden (' || n || ')'; end if;

  -- geannuleerde afspraak: geen stempel
  ap2 := public.admin_create_appointment(ca, null, null, tr, now() - interval '20 days', null, 'whatsapp', 'test');
  perform public.cancel_appointment(ap2);
  ok := false; begin perform public.complete_appointment(ap2); exception when others then ok := true; end;
  select stamps into n from public.loyalty_accounts where customer_id = ca;
  if ok and n = 1 then pass := pass+1; r := r || E'\nOK   17 geannuleerde afspraak geeft geen stempel';
  else fail := fail+1; r := r || E'\nFOUT 17 geannuleerde afspraak geeft geen stempel'; end if;

  -- behandeling zonder spaarrecht
  ap2 := public.admin_create_appointment(ca, null, null, tr2, now() - interval '19 days', null, 'whatsapp', null);
  perform public.complete_appointment(ap2);
  select stamps into n from public.loyalty_accounts where customer_id = ca;
  if n = 1 then pass := pass+1; r := r || E'\nOK   18 behandeling zonder spaarrecht geeft geen stempel';
  else fail := fail+1; r := r || E'\nFOUT 18 behandeling zonder spaarrecht geeft geen stempel'; end if;

  -- 6 WhatsApp-afspraken afronden -> totaal 7 -> beloning
  for i in 1..6 loop
    ap2 := public.admin_create_appointment(ca, null, null, tr, now() - make_interval(days => 10 + i), null, 'whatsapp', null);
    perform public.complete_appointment(ap2);
  end loop;
  select count(*) into n from public.rewards where customer_id = ca and status = 'available';
  select stamps into i from public.loyalty_accounts where customer_id = ca;
  if n = 1 and i = 0 then pass := pass+1; r := r || E'\nOK   19 na 7 bezoeken automatisch 1 beloning, kaart weer op 0';
  else fail := fail+1; r := r || E'\nFOUT 19 beloning na 7 bezoeken (beloningen=' || n || ', stempels=' || i || ')'; end if;

  select rw.code into code from public.rewards rw where customer_id = ca limit 1;
  if code ~ '^LB-[A-Z2-9]{4}-[A-Z2-9]{4}$' then pass := pass+1; r := r || E'\nOK   20 unieke kortingscode aangemaakt';
  else fail := fail+1; r := r || E'\nFOUT 20 kortingscode-formaat: ' || coalesce(code,'leeg'); end if;

  perform public.redeem_reward(code, null);
  ok := false; begin perform public.redeem_reward(code, null); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   21 beloning kan maar één keer worden ingewisseld';
  else fail := fail+1; r := r || E'\nFOUT 21 beloning kan maar één keer worden ingewisseld'; end if;

  ok := false; begin perform public.adjust_stamps(ca, 2, ''); exception when others then ok := true; end;
  if ok then pass := pass+1; r := r || E'\nOK   22 correctie zonder reden geweigerd';
  else fail := fail+1; r := r || E'\nFOUT 22 correctie zonder reden geweigerd'; end if;

  perform public.adjust_stamps(ca, 2, 'Test-correctie');
  select stamps into n from public.loyalty_accounts where customer_id = ca;
  if n = 2 then pass := pass+1; r := r || E'\nOK   23 correctie met reden werkt';
  else fail := fail+1; r := r || E'\nFOUT 23 correctie met reden werkt (' || n || ')'; end if;

  -- WhatsApp-gast zonder account, later koppelen -> stempel alsnog
  ap2 := public.admin_create_appointment(null, 'Gast Test', '0612345678', tr, now() - interval '30 days', null, 'whatsapp', null);
  perform public.complete_appointment(ap2);
  perform public.admin_link_appointment(ap2, cb);
  select stamps into n from public.loyalty_accounts where customer_id = cb;
  if n = 1 then pass := pass+1; r := r || E'\nOK   24 WhatsApp-afspraak later koppelen geeft alsnog 1 stempel';
  else fail := fail+1; r := r || E'\nFOUT 24 WhatsApp-afspraak koppelen (' || n || ')'; end if;

  execute 'reset role';
  select count(*) into n from public.audit_log where table_name in ('appointments','loyalty_transactions','rewards') and created_at > now() - interval '1 minute';
  if n > 0 then pass := pass+1; r := r || E'\nOK   25 wijzigingen staan in het auditlog (' || n || ' regels)';
  else fail := fail+1; r := r || E'\nFOUT 25 auditlog leeg'; end if;

  raise exception E'TESTRAPPORT (alles teruggedraaid): % geslaagd, % mislukt%', pass, fail, r;
end $$;

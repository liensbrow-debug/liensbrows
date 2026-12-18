-- Gegevens die letterlijk op liensbrows.nl staan (bij een bereik: de bovengrens,
-- zodat er nooit te krap wordt gepland). Alles is daarna aan te passen in /beheer.
update public.treatments set duration_minutes = 150 where slug in ('powder-brows','ombre-powder-brows') and duration_minutes is null; -- "1,5 tot 2,5 uur"
update public.treatments set duration_minutes = 55  where slug = 'halal-lamination-blonderen'  and duration_minutes is null;          -- "55 min."
update public.treatments set duration_minutes = 50  where slug = 'halal-hybrid-tint-blonderen' and duration_minutes is null;          -- "50 min."
update public.treatments set duration_minutes = 25  where slug = 'spray-tan' and duration_minutes is null;                            -- "15-25 min."

-- Onderhoudsherinneringen (site: lamination "gemiddeld 4 tot 6 weken"; PMU: touch-up "na ongeveer 4 tot 6 weken")
insert into public.treatment_reminders (treatment_id, offset_days, title, body)
select t.id, 42, 'Tijd voor een nieuwe brow lamination?',
       'Brow lamination blijft gemiddeld 4 tot 6 weken mooi. Plan je volgende afspraak eenvoudig via WhatsApp.'
from public.treatments t
where t.slug in ('brow-lamination','brow-lamination-shape','brow-lamination-shape-tint','halal-lamination-blonderen','halal-lamination-tint-blonderen')
on conflict (treatment_id, offset_days) do nothing;

insert into public.treatment_reminders (treatment_id, offset_days, title, body)
select t.id, 42, 'Tijd om je touch-up in te plannen',
       'Na ongeveer 4 tot 6 weken heeft de kleur zich gezet. Plan je touch-up voor het eindresultaat via WhatsApp.'
from public.treatments t
where t.slug in ('powder-brows','ombre-powder-brows','microblading','nano-brows')
on conflict (treatment_id, offset_days) do nothing;

-- Dagelijks verlopen beloningen afsluiten (03:00 UTC)
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'beauty-expire-rewards';
select cron.schedule('beauty-expire-rewards', '0 3 * * *', $$select app.expire_rewards()$$);

select (select count(*) from public.treatments where duration_minutes is not null) met_duur,
       (select count(*) from public.treatment_reminders) herinneringen,
       (select count(*) from cron.job where jobname='beauty-expire-rewards') cron_taken;

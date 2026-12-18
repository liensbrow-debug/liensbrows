# Liens Brows Digital Beauty Club — analyse en technisch ontwerp

Status: **fase 1 (analyse) en fase 2 (architectuur) af; fase 4 gestart (database).**
Niets hiervan staat live. Alles staat op branch `beauty-club`.

---

## 1. Wat er al is

| Onderdeel | Situatie |
|---|---|
| Website | Statische HTML/CSS/JS zonder build-stap, 16 pagina's, repo `liensbrow-debug/liensbrows`, branch `main` |
| Hosting | Netlify (gratis plan), automatische deploy vanaf `main` |
| Serverfuncties | 1 Netlify-functie (`netlify/functions/toestemming.js`) die een PDF mailt via **Resend** (`RESEND_API_KEY` staat in Netlify) |
| Boeken | Alleen via WhatsApp (wa.me-links). **Geen** bestaande boekingssoftware: er is dus niets om op aan te sluiten |
| Huisstijl | Warme bruintinten: inkt `#46301b`, accent `#7a5436`, blush `#d9bfae`, achtergrond `#eadfd8`; fonts Fraunces (serif) + Inter; glas-menubalk |
| Behandelingen | 13 behandelingen met prijzen op de site; duur alleen bekend voor Halal Brows (50/55/90 min) en Spray Tan (15–25 min) |
| Beveiliging | Strikte CSP (`default-src 'self'`), HSTS, interne mappen geblokkeerd in `netlify.toml` |

## 2. Wat hergebruikt wordt
- Huisstijl (kleuren, fonts, glaseffect, componenten uit `css/pagina.css`).
- Netlify-hosting + GitHub-deploy (portaal = extra statische pagina's onder `/beauty-club/` en `/admin/`).
- Resend-account voor e-mail (inlogmails van het portaal via SMTP).
- Behandelingen en prijzen van de site als startdata (geen verzonnen behandelingen/prijzen).
- WhatsApp blijft een volwaardig boekingskanaal.

**Designkeuze:** de opdracht noemt ivoorwit/diep groen/champagne *mits passend*. De huidige site is warm bruin/taupe. Het portaal volgt de bestaande huisstijl (met ivoor en een zeer spaarzaam champagne-accent), zodat site en portaal één merk zijn. Groen alleen als de eigenaar dat expliciet wil.

## 3. Architectuur

```
Browser / geïnstalleerde PWA (liensbrows.nl/beauty-club, /admin)
   │  statische HTML + vanilla JS-modules (geen framework, geen build-stap,
   │  zelfde aanpak als de huidige site) + supabase-js (zelf gehost i.v.m. CSP)
   ▼
Supabase (regio EU, Frankfurt)
   ├─ Auth: e-mail + wachtwoord / magic link, e-mailbevestiging verplicht
   ├─ Postgres: tabellen + Row Level Security + SECURITY DEFINER-functies
   │     (boeken, annuleren, afronden, stempels, beloningen, correcties)
   ├─ pg_cron: elke 5 min → Edge Function "send-push"; dagelijks beloningen laten verlopen
   └─ Edge Function "send-push": leest notification_queue, verstuurt Web Push (VAPID)
Resend (SMTP voor inlogmails)  ·  Netlify (alleen hosting van de statische bestanden)
```

**Waarom zo**
- *Geen eigen server nodig*: alle bedrijfsregels zitten in de database zelf. Daardoor is er geen "achterdeur" via de frontend: een klant kan technisch alleen de functies aanroepen die het mag, en de database controleert alles opnieuw.
- *Zwaar werk niet op Netlify*: op het gratis Netlify-plan wordt bij overschrijding de **hele website** tot het einde van de maand stilgelegd. Cron en push draaien daarom bij Supabase.
- *Dubbele boekingen* worden geweigerd door een exclusion constraint op het tijdsblok (afspraak + buffer). Ook bij twee gelijktijdige klikken.
- *Dubbele stempels* zijn onmogelijk: unieke index "één stempel per afspraak", plus een rij-lock op het spaarsaldo tijdens toekennen.
- *Beloning één keer bruikbaar*: rij-lock op de beloning en statuscontrole bij inwisselen.
- *Wallet later*: beloningen en saldo staan los van de weergave; een Apple/Google Wallet-pas kan later uit dezelfde tabellen worden gegenereerd zonder herbouw.

## 4. Database (migratie `supabase/migrations/20261218000001_beauty_club_schema.sql`)

Tabellen: `customers`, `admin_users`, `treatments`, `treatment_reminders`, `business_hours`, `closures`, `business_settings`, `appointments`, `appointment_notes`, `loyalty_settings`, `loyalty_accounts`, `loyalty_transactions`, `rewards`, `consents`, `push_subscriptions`, `notification_queue`, `notification_log`, `audit_log`.

Belangrijkste regels in de functies:
- `book_appointment`: alleen ingelogde klant, alleen vrije tijden binnen openingstijden, min. voorlooptijd, max. dagen vooruit.
- `cancel_appointment`: klant tot X uur vooraf (instelbaar), beheer altijd; herinneringen worden opnieuw beoordeeld.
- `admin_create_appointment`: WhatsApp-afspraak, met of zonder klantaccount (gastnaam + telefoon); later koppelen met `admin_link_appointment` (stempel wordt dan alsnog, eenmalig, toegekend).
- `complete_appointment`: zet op afgerond → stempel → bij vol kaart automatisch beloning met unieke code → onderhoudsherinneringen gepland.
- Geannuleerd en no-show: geen stempel.
- `adjust_stamps`: correctie alleen door beheer, reden verplicht, gelogd.
- `redeem_reward`: code precies één keer, controle op geldigheid, klant en behandeling.
- `delete_my_account`: AVG-verwijdering; persoonsgegevens gewist, afspraken geanonimiseerd bewaard.
- Elke wijziging op kerntabellen → `audit_log`.

Instelbaar zonder code: aantal bezoeken, kortingspercentage, geldigheid, geldige behandelingen, voorwaarden, openingstijden, buffer, voorlooptijd, annuleringstermijn, herinneringsmomenten + teksten per behandeling, online boeken aan/uit.

## 5. Pushmeldingen
- Web Push met VAPID-sleutels (gratis, geen externe dienst).
- **Android** (Chrome/Edge/Firefox): werkt in de browser en als geïnstalleerde app.
- **iPhone/iPad**: werkt vanaf iOS 16.4, **alleen** als de klant de site via *Deel → Zet op beginscherm* installeert en daarna toestemming geeft. In een gewone Safari-tab kan het niet. Het portaal toont daarom op iPhone een korte installatie-uitleg.
- Servicemeldingen (onderhoud/afspraak) en marketing zijn gescheiden toestemmingen (`push_service`, `push_marketing`), met versie en tijdstip vastgelegd.
- Dubbele meldingen voorkomen via `dedupe_key`; mislukte verzendingen worden gelogd, verlopen abonnementen opgeruimd.

## 6. Kosten (gecontroleerd december 2026)

| Dienst | Plan | Per maand | Grens / risico |
|---|---|---|---|
| Supabase | Free | €0 | 500 MB database, 50.000 actieve gebruikers, 500.000 Edge Function-aanroepen. **Pauzeert na 7 dagen zonder activiteit** (cron houdt hem actief). **Geen downloadbare back-ups** op Free |
| Netlify | Free | €0 | 300 credits/maand; bij overschrijding wordt de site tot het eind van de maand stilgezet. Elke productie-deploy kost credits |
| Resend | Free | €0 | ca. 3.000 mails/maand, 100/dag; vereist DNS-records op liensbrows.nl voor een eigen afzender |
| Web Push | — | €0 | geen kosten |
| Domein | bestaand | €0 extra | — |

**Totaal start: €0/maand.** Eenmalige kosten: geen.

**Wanneer upgraden (± $25/maand, Supabase Pro):** zodra het platform echt bedrijfskritisch is. Pro geeft dagelijkse back-ups en nooit pauzeren. Dat valt buiten het budget van €10; het alternatief binnen budget is een **eigen versleutelde nachtelijke back-up** (bijv. via GitHub Actions, gratis), die ik als onderdeel van fase 7 inricht.

## 7. Wat nog nodig is van de eigenaar
1. **Supabase-project** in de organisatie *LiensBrows*, regio **Frankfurt**. Het databasewachtwoord bewaart de eigenaar zelf; nooit in de chat.
2. **Openingstijden** per weekdag (en vaste pauzes).
3. **Duur per behandeling** voor de 11 behandelingen waarvan die nog niet op de site staat.
4. **Onderhoudsinterval per behandeling** (bijv. na hoeveel weken een herinnering). Deze worden niet door mij bedacht.
5. Akkoord op het voorstel **7 bezoeken = 20% korting, 180 dagen geldig**, of andere waarden.
6. Of online boeken direct mag, of eerst alleen beheer + spaarkaart (WhatsApp blijft hoe dan ook).
7. Later voor go-live: DNS-records voor Resend, en akkoord op aangepaste privacyverklaring en CSP-wijziging.

## 8. Nog te bouwen (volgorde)
1. ✅ Database-schema, RLS en kernfuncties — uitgevoerd op Supabase-project LiensBrows (EU, Ierland) op 18-12-2026; 25/25 tests geslaagd (`supabase/tests/beauty_club_test.sql`)
2. Migratie 2: pg_cron-jobs, startdata behandelingen, standaardteksten
3. Edge Function `send-push` + VAPID
4. Portaal: inloggen/registreren, dashboard, spaarkaart, afspraken, beloningen, instellingen, PWA (manifest + service worker)
5. Beheer: overzicht, klanten, afspraken (incl. WhatsApp), loyalty, meldingen, instellingen
6. Tests (lijst van 18 uit de opdracht) op een **testproject**, daarna pas productie
7. Documentatie: installatie, beheerdershandleiding, testresultaten

## 9. Uitgevoerd op de database (18-12-2026)
| Migratie | Status |
|---|---|
| `20261218000001_beauty_club_schema.sql` | uitgevoerd via SQL-editor; 25/25 tests geslaagd |
| `20261218000002_seed_treatments.sql` | uitgevoerd; 13 behandelingen van de site |
| `20261218000003_fix_encoding.sql` | uitgevoerd; herstelt é/ë die bij het plakken verkeerd overkwamen |

Let op bij handmatig plakken: kopieer bestanden als UTF-8 (`LC_ALL=en_US.UTF-8 pbcopy`), anders worden letters met accenten verminkt.

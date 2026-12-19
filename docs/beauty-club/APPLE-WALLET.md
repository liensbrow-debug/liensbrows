# Apple Wallet: Beauty Club-spaarkaart

## Hoe het werkt
1. De klant logt in op **Mijn account** en tikt op *Toevoegen aan Apple Wallet*.
2. De database maakt een kortlevende downloadcode (10 minuten geldig).
3. De Netlify-functie `/api/wallet/download` maakt de pas aan en ondertekent die met het Pass Type ID-certificaat en Apple WWDR G4.
4. De iPhone registreert de kaart bij `/api/wallet/v1/...`.
5. Als de beheerder een behandeling afrondt, schrijft de database de stempel. Een trigger roept `/api/wallet/push` aan (via `pg_net`).
6. De functie stuurt een APNs-push. De iPhone haalt daarna zelf de nieuwe kaart op. Niemand hoeft de kaart met de hand bij te werken.

Beveiliging:
- Geheime sleutels staan alleen in Netlify-omgevingsvariabelen.
- Elke kaart heeft een eigen willekeurig token. De database controleert dat token bij elk verzoek.
- De functie gebruikt alleen de publieke Supabase-sleutel en heeft geen service-role-sleutel.
- Op de kaart staan alleen de naam, het klantnummer, de stempels en een eventuele kortingscode.

## Kosten
| Onderdeel | Kosten |
|---|---|
| Apple Developer Program | $99 per jaar (≈ €8,25 per maand) |
| Apple Business Connect | niet nodig voor Wallet |
| Netlify Functions (Free) | €0: ruim binnen 125.000 aanroepen per maand |
| Supabase (Free), incl. `pg_net` | €0 |
| APNs-push | €0 (inbegrepen bij Apple) |
| Externe Wallet-dienst (PassKit.io, Passcreator e.d.) | niet gebruikt; scheelt ± €20–100 per maand |

## Eenmalig instellen (eigenaar, na goedkeuring door Apple)
1. Ga op developer.apple.com naar **Certificates, Identifiers & Profiles → Identifiers → +**. Kies **Pass Type IDs** en vul in: `pass.nl.liensbrows.beautyclub`.
2. Maak op je Mac in Terminal een sleutel en een aanvraagbestand. De sleutel blijft op je Mac:
   ```bash
   openssl req -new -newkey rsa:2048 -nodes -keyout liensbrows-pass.key -out liensbrows-pass.csr -subj "/CN=LiensBrows Beauty Club"
   ```
3. Kies bij het Pass Type ID **Create Certificate**, upload `liensbrows-pass.csr` en download `pass.cer`.
4. Zet het certificaat om naar PEM:
   ```bash
   openssl x509 -inform der -in pass.cer -out liensbrows-pass.pem
   ```
5. Ga in Netlify naar **Site configuration → Environment variables** en voeg toe (scope: Functions). Plak de waarden zelf; deel ze nooit in een chat.
   - `WALLET_PASS_TYPE_ID` = `pass.nl.liensbrows.beautyclub`
   - `WALLET_TEAM_ID` = je Team ID (10 tekens, te vinden rechtsboven in het Apple Developer-account)
   - `WALLET_CERT` = de inhoud van `liensbrows-pass.pem`
   - `WALLET_KEY` = de inhoud van `liensbrows-pass.key`
   - Netlify staat voor functies samen maximaal 4 KB aan variabelen toe. Past het niet, plak dan alleen de base64-regels (zonder `-----BEGIN/END-----` en zonder enters). De functie vult de koppen zelf aan.
6. Doe opnieuw een deploy. Bewaar `liensbrows-pass.key` veilig, bijvoorbeeld in een wachtwoordkluis. Het certificaat verloopt na een jaar; herhaal dan stap 2 tot en met 6.

## Teststatus
| Test | Status |
|---|---|
| Pas bouwen, manifest-hashes, PKCS#7-handtekening (testcertificaat) | ✅ geverifieerd met OpenSSL op deploy-preview 23 |
| Zonder geldig token geen toegang tot een pas | ✅ geeft 401 |
| Broncode en `package.json` niet publiek | ✅ geeft 404 |
| Database-migratie 000006 | ✅ toegepast op 19-12-2026 (pg_net, 5 tabellen, 4 triggers, klantnummers) |
| Registreren, bijwerk-tags, pas ophalen, afmelden, push in wachtrij | ✅ getest in de database (transactie met testklant, teruggedraaid) |
| Web service op deploy-preview met fout token | ✅ 401 / 204 / 404 zoals Apple verwacht |
| Kaart toevoegen op een echte iPhone | ⏳ wacht op het Apple-certificaat |
| Stempel geven, push en bijgewerkte kaart op de iPhone | ⏳ wacht op certificaat en migratie |
| Beloning inwisselen, kaart toont geen code meer | ⏳ wacht op certificaat en migratie |
| Geen dubbele stempels (unieke index per afspraak) | ✅ bestond al (migratie 000001) |

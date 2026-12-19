# Naamswijziging LiensBrows → DLF Aesthetics: overzicht en plan

## Huidige situatie (gemeten op 19-12-2026)
- 39 websitebestanden noemen "LiensBrows" of "Liens Brows", in totaal ± 538 keer. Dat zit in titels, meta-omschrijvingen, structured data, teksten, het menu, de footer, het portaal, beheer en het manifest.
- Het domein liensbrows.nl wordt 189 keer genoemd: canonical-links, de sitemap en links in de tekst.
- Het logo is een "L" met een wenkbrauw (`images/logo-*.png`). Dat past niet bij "DLF".
- Al aangepast: de Wallet-kaarten (Apple en Google) dragen de naam DLF Aesthetics.

## Beslissingen die nodig zijn vóór de wijziging
1. **Domein:** blijft het liensbrows.nl, of komt er een nieuw domein, bijvoorbeeld dlfaesthetics.nl?
   - Een nieuw domein kost geld (± €10 per jaar) en vraagt 301-redirects van alle oude adressen, anders verlies je je posities in Google.
2. **Logo:** de bestaande "L" houden of een nieuw logo laten maken?
3. **Paginanamen en zoekwoorden:** pagina's zoals `/powderbrows-kosten/` blijven bestaan, alleen de merknaam verandert. Klanten die op "Liens Brows" zoeken, moeten je nog even kunnen vinden. Daarom tijdelijk "DLF Aesthetics (voorheen LiensBrows)" vermelden.
4. **Buiten de website**, door jou zelf te doen:
   - Google Bedrijfsprofiel
   - Instagram en TikTok
   - WhatsApp Business-naam
   - KvK-handelsnaam
   - afzendernaam in de Resend-mails

## Voorgestelde volgorde (één PR, eerst als testversie)
1. Back-up: git-tag van de huidige live versie.
2. Titels, meta, structured data (`Organization`/`BeautySalon` `name` + `alternateName: "LiensBrows"`), manifest.
3. Zichtbare teksten, menu, footer, portaal, beheer, e-mailtemplates (Supabase), privacyverklaring.
4. Logo vervangen (zodra er een nieuw logo is).
5. Testversie controleren op mobiel, tablet en desktop. Daarna live na akkoord.

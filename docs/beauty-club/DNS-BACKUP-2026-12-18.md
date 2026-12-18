# DNS-back-up liensbrows.nl (Hostinger), 18-12-2026, vóór toevoegen Resend-records

| Type | Naam | Inhoud | TTL |
|---|---|---|---|
| CNAME | www | taupe-syrniki-881f33.netlify.app | 300 |
| TXT | _dmarc | "v=DMARC1; p=reject" | 3600 |
| TXT | @ | "apple-domain-verification=ULdiiU7zvkDpThCn" | 14400 |
| TXT | @ | "v=spf1 -all" | 14400 |
| MX | @ | (leeg, prioriteit 0 = null-MX) | 3600 |
| A | @ | 75.2.60.5 | 3600 |

Toegevoegd (alleen nieuwe namen, niets gewijzigd of verwijderd):
| TXT | resend._domainkey | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDKRnXSPFZ4nU5SK9rnY1cEZbvaBowirJkxkbM5j7TME1HCN/itoBQUfxH0jaLKj+yQuOKrN0jQc/b068wD9kapGVXs0k0O5Sdueg9N421yiropnQEzBSDOI1JJ3kmg2oDkaiO++bx7OWbLW7b+D/PFqBuJ1owghPLdZpprMjdZbwIDAQAB |
| CNAME | rsend | rsend-euw1.forge.rmta.net |
| CNAME | send | send.forge.rmta.net |
Terugdraaien = deze drie regels verwijderen.

Let op: Hostinger verwijderde bij het toevoegen automatisch `_dmarc` en `v=spf1 -all`.
Beide zijn direct teruggezet met dezelfde waarde (TTL 14400). Null-MX en website-records bleven ongewijzigd.
Gecontroleerd via dig op lunar.dns-parking.com; https://liensbrows.nl geeft 200.

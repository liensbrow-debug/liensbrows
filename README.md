# LiensBrow Brow Studio – website

Website van **LiensBrow Brow Studio** (https://liensbrows.nl): permanente make-up, powderbrows, lip blush en beauty spots in Den Haag.

Statische site, geen build-stap nodig.

## Structuur

```
index.html            hele website (HTML + CSS + JS in één bestand)
privacy.html          privacybeleid
404.html              pagina voor onbekende adressen
netlify.toml          Netlify-instellingen (beveiligingsheaders, caching)
favicon.svg           favicon
apple-touch-icon.png  icoon voor beginscherm
robots.txt            zoekmachine-instellingen
sitemap.xml           sitemap voor Google
images/               foto's en logo's
```

## Huisstijl (uit het logo)

| Naam        | Kleur     | Gebruik                  |
|-------------|-----------|--------------------------|
| Blush       | `#DDCEC7` | achtergronden            |
| Donkerbruin | `#46301B` | tekst, footer, knoppen   |
| Accentbruin | `#7A5436` | accenten, links          |

Lettertypen: Cormorant Garamond (koppen) en Inter (tekst). Kleuren staan als CSS-variabelen bovenaan de `<style>` in `index.html` (`:root`).

## Lokaal bekijken

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Online zetten

Upload de inhoud van deze map naar de hosting van liensbrows.nl (bijv. Netlify, Vercel, Cloudflare Pages of GitHub Pages). Gebruik de rootmap van de repo als publicatiemap; er is geen build-commando nodig.

## Nog te controleren

Instagram: https://www.instagram.com/liensbrow/ staat in de site. TikTok staat er (nog) niet op; voeg die later toe in de contactsectie en de footer van `index.html`.

Afspraken lopen via WhatsApp (06 1331 0529); er is geen online boekingssysteem gekoppeld.

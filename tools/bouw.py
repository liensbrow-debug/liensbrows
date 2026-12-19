#!/usr/bin/env python3
"""Bouwt de behandelpagina's, de prijslijst op de homepage en de sitemap uit data/behandelingen.json.
Gebruik: python3 tools/bouw.py   (vanuit de hoofdmap van de site)"""
import json, os, re, html, urllib.parse
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BASE='https://dlfaesthetics.nl'
D=json.load(open(os.path.join(ROOT,'data','behandelingen.json'),encoding='utf-8'))
B={b['id']:b for b in D['behandelingen']}
def eur(i): return '€'+str(B[i]['prijs'])
def wa(t): return 'https://wa.me/'+D['whatsapp']+'?text='+urllib.parse.quote(t)
def boek(i): return wa('Hallo DLF Aesthetics, ik wil graag '+B[i]['naam']+' boeken')
def menu(link_prefix=''):
    out='<div class="menu">'
    for c in D['categorieen']:
        rows=''.join(f'<div class="menu-row"><a class="nm" href="/{b["slug"]}/">{b["naam"]}</a><span class="pr">€{b["prijs"]}</span><span class="ds">{b["kort"]}</span><a class="bk" href="{boek(b["id"])}" target="_blank" rel="noopener" aria-label="Boek {b["naam"]} via WhatsApp">Boek</a></div>' for b in D['behandelingen'] if b['cat']==c['id'])
        out+=f'<div class="menu-cat"><h3>{c["naam"]}</h3><p>{c["intro"]}</p><div class="menu-list">{rows}</div></div>'
    return out+'</div>'
NAV=[('/behandelingen/','Behandelingen en prijzen'),('/ombre-powderbrows-den-haag/','Powder Brows'),('/microblading-den-haag/','Microblading'),('/brow-lamination-den-haag/','Brow Lamination'),('/#brow-match','Brow Match')]
PAGES=[]
def pic(name,alt,w,h,eager=False):
    return f'<picture><source srcset="/images/{name}.webp" type="image/webp"><img src="/images/{name}.jpg" width="{w}" height="{h}" alt="{alt}" {"fetchpriority=\"high\"" if eager else "loading=\"lazy\""} decoding="async"></picture>'
def faq_html(f): return '<div class="faq">'+''.join(f'<details><summary>{q}</summary><div class="a">{a}</div></details>' for q,a in f)+'</div>'
def strip(t):
    import re; return html.unescape(re.sub('<[^>]+>','',t))
def page(slug,title,desc,crumb,h1,lead,price,cta_msg,hero_img,sections,faq,more,service=None):
    url=f'{BASE}/{slug}/'
    ld=[{"@context":"https://schema.org","@type":"WebPage","@id":url+"#webpage","url":url,"name":title,"description":desc,"inLanguage":"nl-NL","isPartOf":{"@id":BASE+"/#website"},"about":{"@id":BASE+"/#business"}},
        {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":BASE+"/"},{"@type":"ListItem","position":2,"name":crumb,"item":url}]}]
    if service: 
        sv={"@context":"https://schema.org","@type":"Service","name":service['name'],"serviceType":service['name'],"description":desc,"url":url,"provider":{"@id":BASE+"/#business"},"areaServed":{"@type":"City","name":"Den Haag"}}
        if 'id' in service: sv["offers"]={"@type":"Offer","price":str(B[service['id']]['prijs']),"priceCurrency":"EUR"}
        ld.append(sv)
    if faq: ld.append({"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":strip(q),"acceptedAnswer":{"@type":"Answer","text":strip(a)}} for q,a in faq]})
    lds='\n'.join('<script type="application/ld+json">'+json.dumps(x,ensure_ascii=False)+'</script>' for x in ld)
    nav=''.join(f'<a href="{h}"{" aria-current=\"page\"" if h==f"/{slug}/" else ""}>{t}</a>' for h,t in NAV)
    secs=''.join(f'<section class="sec"><div class="wrap cols"><h2>{h}</h2><div class="prose">{b}</div></div></section>' for h,b in sections)
    hero=f'<div class="hero-img">{pic(*hero_img,eager=True)}</div>' if hero_img else ''
    out=f'''<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="{url}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<meta name="theme-color" content="#46301b">
<meta property="og:type" content="article">
<meta property="og:locale" content="nl_NL">
<meta property="og:site_name" content="DLF Aesthetics Brow Studio">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}/images/og-dlf-aesthetics.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
{lds}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..600&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/pagina.css">
</head>
<body>
<a class="skip" href="#inhoud">Naar de inhoud</a>
<header class="wrap top">
  <a class="brand" href="/" aria-label="DLF Aesthetics, naar de homepage"><img src="/images/logo-mark-brown.png" alt="" width="581" height="410"><span>DLF Aesthetics</span></a>
  <nav aria-label="Hoofdmenu">{nav}<a class="btn btn-fill" href="{wa(cta_msg)}" target="_blank" rel="noopener">Boek afspraak</a></nav>
</header>
<main id="inhoud">
  <div class="wrap">
    <div class="hero{'' if hero_img else ' solo'}">
      <div>
        <nav class="crumbs" aria-label="Kruimelpad"><ol><li><a href="/">Home</a></li><li aria-current="page">{crumb}</li></ol></nav>
        <h1>{h1}</h1>
        <p class="lead">{lead}</p>
        <div class="cta"><a class="btn btn-fill" href="{wa(cta_msg)}" target="_blank" rel="noopener">Boek via WhatsApp</a><a class="btn btn-ghost" href="/#brow-match">Doe de Brow Match</a></div>
        {f'<p class="price">{price}</p>' if price else ''}
      </div>
      {hero}
    </div>
  </div>
  {secs}
  {f'<section class="sec"><div class="wrap cols"><h2>Veelgestelde <em>vragen</em></h2>{faq_html(faq)}</div></section>' if faq else ''}
  <section class="sec"><div class="wrap"><h2 style="margin-bottom:1.2rem">Lees ook</h2><div class="more">{''.join(f'<a href="{h}"><b>{t}</b><span>{d}</span></a>' for h,t,d in more)}</div></div></section>
  <div class="wrap"><div class="band">
    <h2>Klaar voor <em>jouw look?</em></h2>
    <p>Een persoonlijke intake hoort bij elke behandeling. Stuur een bericht via WhatsApp en we kiezen samen een moment in de studio in Den Haag.</p>
    <div class="cta"><a class="btn btn-light" href="{wa(cta_msg)}" target="_blank" rel="noopener">Boek via WhatsApp</a><a class="btn btn-line" href="/#resultaten">Bekijk resultaten</a></div>
  </div></div>
</main>
<footer><div class="wrap">
  <span>&copy; <span id="yr"></span> DLF Aesthetics Brow Studio, Den Haag</span>
  <nav aria-label="Voettekst"><a href="/">Home</a><a href="/behandelingen/">Behandelingen en prijzen</a><a href="/ombre-powderbrows-den-haag/">Powder Brows</a><a href="/microblading-den-haag/">Microblading</a><a href="/nano-brows-den-haag/">Nano Brows</a><a href="/brow-lamination-den-haag/">Brow Lamination</a><a href="/brow-shape-den-haag/">Brow Shape</a><a href="/shape-tint-den-haag/">Shape + Tint</a><a href="/verschil-powderbrows-microblading/">Powder brows of microblading</a><a href="/#contact">Contact</a><a href="/privacy">Privacybeleid</a><a href="#" onclick="lbCookies();return false;">Cookievoorkeuren</a></nav>
</div></footer>
<script>document.getElementById('yr').textContent=new Date().getFullYear();</script>
<script src="/js/consent.js" defer></script>
</body>
</html>
'''
    os.makedirs(f'{ROOT}/{slug}',exist_ok=True); open(f'{ROOT}/{slug}/index.html','w',encoding='utf-8').write(out); PAGES.append(slug)


# ---------- vaste tekstblokken ----------
WARN='<p class="note">Ben je zwanger of geef je borstvoeding, ben je vatbaar voor keloïd, gebruik je bloedverdunners of volg je een isotretinoïne-kuur? Meld dat vooraf, dan bespreken we of en wanneer een behandeling past.</p>'
BM='<p>Weet je niet welke behandeling bij jou past? Ontdek jouw ideale brow treatment met onze <a href="/#brow-match">Brow Match</a>.</p>'
STAPPEN='<ol class="steps"><li><b>Intake</b>We bespreken je wensen, bekijken je gezichtsstructuur, huid en haargroei en maken samen een plan op maat.</li><li><b>Ontwerp en tekenen</b>Ik teken de vorm voor jouw gezicht en stem de kleur af op je huid en haarkleur. Pas als jij tevreden bent, begin ik.</li><li><b>De behandeling</b>Ik werk met professionele pigmenten en materialen, rustig en met aandacht voor detail.</li><li><b>Nazorg en touch-up</b>Je krijgt duidelijke nazorginstructies mee. Na genezing volgt een touch-up voor het eindresultaat.</li></ol>'
GENEZING='<p>De huid aan de oppervlakte herstelt doorgaans binnen 7 tot 10 dagen. De definitieve kleur zet zich na ongeveer 4 tot 6 weken. Beoordeel het resultaat dus niet te vroeg. Hoe je je wenkbrauwen in die periode verzorgt, staat in de nazorginstructies die je meekrijgt.</p>'
VEILIG='<p>Semi-permanente make-up is een tatoeage-achtige behandeling. Daar horen risico’s bij, zoals een infectie of een allergische reactie. Daarom doe ik altijd een persoonlijke intake, werk ik hygiënisch en krijg je duidelijk nazorgadvies.</p>'+WARN
HOUDT_ONBEKEND='<p>Hoe lang het resultaat zichtbaar blijft, verschilt per huidtype, leefstijl en verzorging. In de intake krijg je een eerlijke inschatting voor jouw huid, zonder garanties.</p>'
def prijsblok(ids,extra=''):
    rows=''.join(f'<tr><th scope="row">{B[i]["naam"]}</th><td class="num">{eur(i)}</td></tr>' for i in ids)
    return f'<table class="tbl"><thead><tr><th scope="col">Behandeling</th><th scope="col">Prijs</th></tr></thead><tbody>{rows}</tbody></table>'+extra+'<p>Alle prijzen staan in de <a href="/behandelingen/">prijslijst</a>.</p>'
def M(i,d=None): return ('/'+B[i]['slug']+'/',B[i]['naam'],d or B[i]['kort'])
M_VER=('/verschil-powderbrows-microblading/','Powder brows of microblading?','Het verschil in effect en huidtype.')
M_ALL=('/behandelingen/','Alle behandelingen en prijzen','De volledige prijslijst.')
def cap(): return '<p class="cap">Echte resultaten van klanten van DLF Aesthetics. Elk resultaat is persoonlijk en hangt af van huid, haargroei en verzorging. <a href="/#resultaten">Bekijk alle resultaten</a>.</p>'

# ---------- overzicht ----------
page('behandelingen','Behandelingen en prijzen | DLF Aesthetics Brow Studio Den Haag',
 'Alle wenkbrauwbehandelingen en prijzen van DLF Aesthetics in Den Haag: powder brows, microblading, nano brows, brow lamination, brow shape en shape + tint.',
 'Behandelingen en prijzen','Behandelingen en <em>prijzen</em>',
 'Alles wat ik doe draait om wenkbrauwen. Hieronder vind je elke behandeling met de prijs, verdeeld in semi-permanente make-up en brow styling.',
 None,'Hallo DLF Aesthetics, ik heb een vraag over de behandelingen',None,
 [('Prijslijst',menu()),
  ('Semi-permanent of <em>styling?</em>','<p><strong>Semi-permanente make-up</strong> brengt pigment in de huid. Het resultaat blijft lang zichtbaar en vraagt een intake, een ontwerp en een touch-up na genezing.</p><p><strong>Brow styling</strong> werkt met je eigen haartjes: vorm, lift en kleur. Het is tijdelijk en minder ingrijpend, en een fijne eerste stap als je nog niet zeker weet of je pigment wilt.</p>'+BM),
  ('Goed om te weten','<ul class="dots"><li>Een persoonlijke intake hoort bij elke behandeling.</li><li>Je hoort de prijs altijd voordat de behandeling begint.</li><li>Boeken gaat via WhatsApp. De studio is in Den Haag.</li></ul>'+WARN)],
 [('Hoe boek ik een behandeling?','Via WhatsApp. Kies in de prijslijst de behandeling en druk op Boek, of stuur zelf een bericht.'),
  ('Welke behandeling past bij mij?','Dat hangt af van je haargroei, je huid en wat je mooi vindt. De <a href="/#brow-match">Brow Match</a> geeft je een eerste richting; in de intake bevestigen we die samen.'),
  ('Wat is het verschil tussen semi-permanente make-up en brow styling?','Bij semi-permanente make-up komt pigment in de huid. Brow styling werkt alleen met je eigen haartjes en is tijdelijk.')],
 [M('powder'),M('micro'),M('lam')])

# ---------- powder brows (met ombré) ----------
page('ombre-powderbrows-den-haag','Powder Brows & Ombré Powder Brows Den Haag | DLF Aesthetics',
 'Powder brows en ombré powder brows in Den Haag: een zacht, poederachtig resultaat dat lang mooi blijft. '+eur('powder')+', met persoonlijke intake. Boek via WhatsApp.',
 'Powder Brows','Powder brows in <em>Den Haag</em>',
 'Een semi-permanente wenkbrauwbehandeling waarbij pigment met een PMU-machine wordt aangebracht, voor een zachte, poederachtige look. In mijn studio in Den Haag ontwerp ik de vorm en kleur samen met jou.',
 eur('powder'),'Hallo DLF Aesthetics, ik heb interesse in Powder Brows',
 ('powderbrows-resultaat-1','Resultaat van powder brows: zachte, egaal gevulde wenkbrauwen',720,960),
 [('Wat zijn powder <em>brows?</em>','<p>Bij powder brows wordt pigment met een PMU-machine in de huid aangebracht. Dat geeft een vollere, gelijkmatig ingekleurde wenkbrauw met een natuurlijk poedereffect, meer definitie en opgevulde kale plekjes.</p><p>De techniek werkt goed bij veel huidtypes, ook bij een olieachtige huid met grotere poriën. Of het bij jouw huid past, bekijken we in de intake.</p>'),
  ('Powder brows of <em>ombré?</em>','<p>Het zijn nauw verwante technieken. Bij <strong>ombré powder brows</strong> wordt het kleurverloop nadrukkelijker toegepast: een zachte voorkant die geleidelijk overgaat in meer definitie, voor een make-upachtig resultaat. Bij <strong>powder brows</strong> is de wenkbrauw gelijkmatiger ingekleurd.</p><p>Beide kosten '+eur('powder')+'. Welke variant het wordt, kiezen we samen bij het ontwerp.</p>'),
  ('Voor wie past het?','<ul class="dots"><li>Je hebt weinig haar of kale plekjes en wilt dat je wenkbrauwen volledig aangevuld ogen.</li><li>Je wilt elke ochtend zonder make-up klaar zijn, met een zachte finish.</li><li>Je zoekt een resultaat dat lang mooi blijft.</li></ul><p>Vind je getekende haartjes mooier? Bekijk dan <a href="/microblading-den-haag/">microblading</a> of <a href="/nano-brows-den-haag/">nano brows</a>.</p>'+BM),
  ('Zo verloopt de behandeling',STAPPEN+'<p>Reken op ongeveer 1,5 tot 2,5 uur, inclusief de intake en het samen bepalen van vorm en kleur. Een verdovende crème houdt het ongemak meestal mild.</p>'),
  ('Genezing en <em>houdbaarheid</em>',GENEZING+'<p>Powder brows houden gemiddeld 1 tot 3 jaar, afhankelijk van je huidtype, leefstijl en verzorging. Een olieachtige huid en veel zon laten pigment sneller vervagen. Gebruik daarom zonnebrand op je brows als je veel buiten bent, sport of zwemt.</p>'),
  ('Prijs',prijsblok(['powder','ombre'])),
  ('Goed om vooraf te weten',VEILIG+'<p>Vermijd het liefst cafeïne en alcohol in de 24 uur voor je afspraak. Eet vooraf gerust goed.</p>'),
  ('Resultaten','<div class="shots"><figure>'+pic('powderbrows-voor-na-1','Wenkbrauwen voor en na powder brows: een zacht, gepoederd resultaat',720,1080)+'</figure><figure>'+pic('kaart-powderbrows','Powder brows: zacht gepoederd resultaat',720,558)+'</figure></div>'+cap())],
 [('Hoe lang blijven powder brows zitten?','Gemiddeld 1 tot 3 jaar, afhankelijk van je huidtype, leefstijl en verzorging. Dat verschilt per persoon.'),
  ('Doet de behandeling pijn?','De meeste klanten ervaren de behandeling als goed te verdragen. Er wordt een verdovende crème gebruikt, waardoor het ongemak meestal mild is. Hoe je het ervaart, verschilt per persoon.'),
  ('Hoe genezen powder brows?','De huid aan de oppervlakte herstelt doorgaans binnen 7 tot 10 dagen. De definitieve kleur zet zich na ongeveer 4 tot 6 weken.'),
  ('Is een touch-up nodig?','Na genezing volgt een touch-up voor het eindresultaat. Die plannen we nadat de kleur zich heeft gezet.'),
  ('Wat is het verschil tussen powder brows en ombré powder brows?','Het zijn nauw verwante technieken. Bij ombré wordt het kleurverloop nadrukkelijker toegepast, met een zachte voorkant. Bij powder brows is de wenkbrauw gelijkmatiger ingekleurd.'),
  ('Wat kosten powder brows in Den Haag?','Bij DLF Aesthetics kosten powder brows en ombré powder brows '+eur('powder')+'.')],
 [M('micro'),M('nano'),M_VER],service={'name':'Powder Brows','id':'powder'})

# ---------- microblading ----------
page('microblading-den-haag','Microblading Den Haag | DLF Aesthetics Brow Studio',
 'Microblading in Den Haag: handmatig gezette, fijne haarlijntjes voor natuurlijke, optisch vollere wenkbrauwen. '+eur('micro')+', met persoonlijke intake. Boek via WhatsApp.',
 'Microblading','Microblading in <em>Den Haag</em>',
 'Een handmatige pigmentatietechniek waarbij fijne, haarachtige lijntjes worden aangebracht om natuurlijke wenkbrauwhaartjes na te bootsen.',
 eur('micro'),'Hallo DLF Aesthetics, ik heb interesse in Microblading',None,
 [('Wat is <em>microblading?</em>','<p>Bij microblading worden met de hand individuele hairstrokes gezet. Het resultaat is een natuurlijke uitstraling en optisch vollere wenkbrauwen, zonder het egale effect van powder brows.</p><p>Of microblading geschikt is, hangt af van je huidtype en huidconditie. Het geeft doorgaans de beste resultaten bij een droge of normale huid. Bij een olieachtige huid blijft een gepoederd resultaat doorgaans gelijkmatiger.</p>'),
  ('Voor wie past het?','<ul class="dots"><li>Je vindt het effect van echte, losse haartjes mooi.</li><li>Je hebt een droge of normale huid.</li><li>Je wilt open plekken tussen je eigen haartjes laten aanvullen.</li></ul>'+BM),
  ('Microblading of <em>nano brows?</em>','<p>Beide technieken bootsen haartjes na, maar de werkwijze verschilt. Microblading is handmatig. <a href="/nano-brows-den-haag/">Nano brows</a> worden machinaal gezet, met een PMU-machine en een fijne naald. In de intake bespreken we welke techniek bij jouw huid past.</p>'),
  ('Zo verloopt de behandeling',STAPPEN),
  ('Genezing en <em>houdbaarheid</em>',GENEZING+HOUDT_ONBEKEND),
  ('Prijs',prijsblok(['micro'])),
  ('Goed om vooraf te weten',VEILIG)],
 [('Wat is het verschil tussen microblading en nano brows?','Microblading is een handmatige techniek. Nano brows worden machinaal gezet met een PMU-machine en een fijne naald. Beide bootsen haartjes na.'),
  ('Hoe lang blijft microblading zichtbaar?','Dat verschilt per huidtype, leefstijl en verzorging. In de intake krijg je een eerlijke inschatting voor jouw huid.'),
  ('Is microblading geschikt voor een vette huid?','Microblading geeft doorgaans de beste resultaten bij een droge of normale huid. Bij een olieachtige huid blijft een gepoederd resultaat doorgaans gelijkmatiger. In de intake bekijken we wat bij jou past.'),
  ('Wat kost microblading in Den Haag?','Bij DLF Aesthetics kost microblading '+eur('micro')+'.')],
 [M('nano'),M('powder'),M_VER],service={'name':'Microblading','id':'micro'})

# ---------- nano brows ----------
page('nano-brows-den-haag','Nano Brows Den Haag | DLF Aesthetics Brow Studio',
 'Nano brows in Den Haag: fijne, machinaal gezette hairstrokes voor een natuurlijke uitstraling en subtiele definitie. '+eur('nano')+'. Boek via WhatsApp.',
 'Nano Brows','Nano brows in <em>Den Haag</em>',
 'Een machinale hairstroke-techniek waarbij met een PMU-machine en een fijne naald haarachtige pigmentlijnen worden gecreëerd.',
 eur('nano'),'Hallo DLF Aesthetics, ik heb interesse in Nano Brows',None,
 [('Wat zijn nano <em>brows?</em>','<p>Bij nano brows worden fijne hairstrokes gezet met een PMU-machine. Het resultaat is een natuurlijke uitstraling met subtiele definitie, opgebouwd uit losse lijntjes in plaats van een egaal poedereffect.</p>'),
  ('Wat maakt het anders dan <em>microblading?</em>','<p>Nano brows en <a href="/microblading-den-haag/">microblading</a> lijken in resultaat op elkaar, maar het is niet dezelfde behandeling. Microblading is handmatig. Nano brows worden machinaal gezet, met een fijne naald. Welke techniek het beste bij jouw huid past, bekijken we in de intake.</p>'),
  ('Voor wie past het?','<ul class="dots"><li>Je wilt het effect van fijne, losse haartjes.</li><li>Je zoekt subtiele definitie in plaats van een volledig ingekleurde wenkbrauw.</li></ul><p>Wil je juist een zachte, gepoederde look? Bekijk dan <a href="/ombre-powderbrows-den-haag/">powder brows</a>.</p>'+BM),
  ('Zo verloopt de behandeling',STAPPEN),
  ('Genezing en <em>houdbaarheid</em>',GENEZING+HOUDT_ONBEKEND),
  ('Prijs',prijsblok(['nano'])),
  ('Goed om vooraf te weten',VEILIG)],
 [('Wat maakt nano brows anders?','Nano brows worden machinaal gezet, met een PMU-machine en een fijne naald. Microblading is een handmatige techniek.'),
  ('Zien nano brows er natuurlijk uit?','De techniek is gericht op fijne hairstrokes en subtiele definitie. Het resultaat hangt af van je huid, je eigen haartjes en de genezing.'),
  ('Hoe lang blijven nano brows zitten?','Dat verschilt per huidtype, leefstijl en verzorging. In de intake krijg je een eerlijke inschatting voor jouw huid.'),
  ('Wat kosten nano brows in Den Haag?','Bij DLF Aesthetics kosten nano brows '+eur('nano')+'.')],
 [M('micro'),M('powder'),M_ALL],service={'name':'Nano Brows','id':'nano'})

# ---------- brow lamination ----------
page('brow-lamination-den-haag','Brow Lamination Den Haag | DLF Aesthetics Brow Studio',
 'Brow lamination in Den Haag: je eigen haartjes gelift en gefixeerd voor fluffy, optisch vollere wenkbrauwen. '+eur('lam')+', met shape '+eur('lamshape')+'. Boek via WhatsApp.',
 'Brow Lamination','Brow lamination in <em>Den Haag</em>',
 'Een behandeling waarbij je natuurlijke wenkbrauwhaartjes tijdelijk in de gewenste richting worden gebracht en gefixeerd. Fluffy, gelift en met meer symmetrie.',
 eur('lam'),'Hallo DLF Aesthetics, ik heb interesse in Brow Lamination',
 ('lamination-voor-na-1','Wenkbrauwen voor en na een brow lamination, met meer volume en een strakkere vorm',720,900),
 [('Wat is brow <em>lamination?</em>','<p>Bij brow lamination worden je eigen haartjes gelift en in vorm gefixeerd. Dat geeft een fluffy uitstraling, optisch vollere wenkbrauwen en meer symmetrie, terwijl het je eigen wenkbrauwen blijven.</p><p>Er komt geen pigment in de huid. Het is een tijdelijke behandeling en een fijne eerste stap als je nog niet zeker weet of je semi-permanente make-up wilt.</p>'),
  ('Voor wie past het?','<ul class="dots"><li>Je hebt genoeg eigen haartjes en wilt ze voller en meer in vorm.</li><li>Je wilt een natuurlijke look zonder pigment.</li><li>Je vindt het prima om de behandeling regelmatig te herhalen.</li></ul><p>Heb je weinig haar of kale plekjes? Dan geven <a href="/ombre-powderbrows-den-haag/">powder brows</a> de dichtheid die lamination niet kan geven.</p>'+BM),
  ('Hoe lang blijft het mooi?','<p>Gemiddeld 4 tot 6 weken. Hoe lang precies hangt af van je haargroei en hoe je je wenkbrauwen verzorgt. Na de behandeling krijg je nazorgadvies mee.</p>'),
  ('Prijs en <em>combinaties</em>',prijsblok(['lam','lamshape','lamshapetint'],'<ul class="dots"><li><strong>'+B['lamshape']['naam']+':</strong> lamination met brow mapping en vormcorrectie.</li><li><strong>'+B['lamshapetint']['naam']+':</strong> lamination, vormcorrectie en wenkbrauwverf in één afspraak.</li></ul>')),
  ('Resultaten','<div class="shots"><figure>'+pic('lamination-voor-na-2','Wenkbrauw voor en na een brow lamination: de haartjes zijn omhoog gezet',720,709)+'</figure><figure>'+pic('lamination-voor-na-4','Wenkbrauwen voor en na een brow lamination: voller en gedefinieerder',720,803)+'</figure><figure>'+pic('kaart-lamination','Wenkbrauw na een brow lamination: omhooggezette, volle haartjes',720,558)+'</figure></div>'+cap())],
 [('Hoe lang blijft brow lamination mooi?','Gemiddeld 4 tot 6 weken, afhankelijk van je haargroei en verzorging.'),
  ('Doet brow lamination pijn?','Brow lamination is niet pijnlijk.'),
  ('Hoe verzorg ik mijn wenkbrauwen na de behandeling?','Je krijgt na de behandeling nazorgadvies mee dat past bij jouw wenkbrauwen. Heb je daarna nog vragen, stuur dan een bericht via WhatsApp.'),
  ('Wat kost brow lamination in Den Haag?','Bij DLF Aesthetics kost brow lamination '+eur('lam')+'. Met shape is het '+eur('lamshape')+' en met shape en tint '+eur('lamshapetint')+'.')],
 [M('shape'),M('shapetint'),M('powder')],service={'name':'Brow Lamination','id':'lam'})

# ---------- brow shape ----------
page('brow-shape-den-haag','Brow Shape Den Haag | Wenkbrauwen laten vormen | DLF Aesthetics',
 'Brow shape in Den Haag: je wenkbrauwen professioneel in vorm met brow mapping, epileren, knippen en afwerking. '+eur('shape')+'. Boek via WhatsApp.',
 'Brow Shape','Brow shape in <em>Den Haag</em>',
 'Een professionele wenkbrauwstyling waarbij de natuurlijke vorm van je wenkbrauwen wordt geoptimaliseerd.',
 eur('shape'),'Hallo DLF Aesthetics, ik heb interesse in Brow Shape',None,
 [('Wat is brow <em>shape?</em>','<p>Bij een brow shape breng ik je wenkbrauwen in de vorm die bij jouw gezicht past. Er komt geen pigment of verf aan te pas: het gaat om de vorm van je eigen haartjes.</p>'),
  ('Wat hoort erbij?','<ul class="dots"><li><strong>Brow mapping:</strong> ik meet de vorm uit op jouw gezicht.</li><li><strong>Epileren</strong>, en waxen als dat geschikt is voor je huid.</li><li><strong>Knippen</strong> van te lange haartjes.</li><li><strong>Vormcorrectie en afwerking.</strong></li></ul>'),
  ('Voor wie past het?','<p>Voor iedereen die een verzorgde, symmetrische vorm wil zonder verdere behandeling. Wil je ook kleur, kies dan <a href="/shape-tint-den-haag/">shape + tint</a>. Wil je je haartjes liften, bekijk dan <a href="/brow-lamination-den-haag/">brow lamination</a>.</p>'+BM),
  ('Prijs',prijsblok(['shape','shapetint','lamshape']))],
 [('Wat is brow mapping?','Het uitmeten van de wenkbrauwvorm op jouw gezicht, zodat de vorm past bij je gezichtsstructuur.'),
  ('Wordt er altijd gewaxt?','Nee. Waxen gebeurt alleen als het geschikt is voor je huid. Anders wordt er geëpileerd.'),
  ('Wat kost een brow shape in Den Haag?','Bij DLF Aesthetics kost een brow shape '+eur('shape')+'.')],
 [M('shapetint'),M('lam'),M_ALL],service={'name':'Brow Shape','id':'shape'})

# ---------- shape + tint ----------
page('shape-tint-den-haag','Shape + Tint Den Haag | Wenkbrauwen verven en vormen | DLF Aesthetics',
 'Wenkbrauwen laten vormen en verven in Den Haag: brow mapping, shaping en wenkbrauwverf in één behandeling. '+eur('shapetint')+'. Boek via WhatsApp.',
 'Shape + Tint','Shape + tint in <em>Den Haag</em>',
 'Een combinatiebehandeling waarbij je wenkbrauwen professioneel worden gevormd en de haartjes worden geverfd.',
 eur('shapetint'),'Hallo DLF Aesthetics, ik heb interesse in Shape + Tint',None,
 [('Wat is shape + <em>tint?</em>','<p>Eerst breng ik je wenkbrauwen in vorm, daarna krijgen de haartjes kleur. Zo ogen je wenkbrauwen voller en gedefinieerder, zonder pigment in de huid.</p>'),
  ('Wat hoort erbij?','<ul class="dots"><li><strong>Brow mapping</strong> en shaping.</li><li><strong>Epileren of waxen</strong>, wat bij je huid past.</li><li><strong>Wenkbrauwverf</strong>, afgestemd op je haarkleur.</li><li><strong>Afwerking.</strong></li></ul>'),
  ('Voor wie past het?','<p>Voor wie lichte of fijne haartjes heeft en meer definitie wil, of voor wie de vorm en kleur in één afspraak wil laten doen. Wil je ook lift, kies dan <a href="/brow-lamination-den-haag/">'+B['lamshapetint']['naam']+'</a>.</p>'+BM),
  ('Hoe lang blijft de kleur?','<p>Wenkbrauwverf is tijdelijk. Hoe lang de kleur zichtbaar blijft, verschilt per persoon en hangt af van je haargroei en verzorging.</p>'),
  ('Prijs',prijsblok(['shapetint','shape','lamshapetint']))],
 [('Hoe lang blijft wenkbrauwverf zitten?','Dat verschilt per persoon en hangt af van je haargroei en verzorging. Wenkbrauwverf is altijd tijdelijk.'),
  ('Hoe vaak kan ik mijn wenkbrauwen laten verven?','Dat bespreken we bij je afspraak, afgestemd op je haartjes en je huid.'),
  ('Wat kost shape + tint in Den Haag?','Bij DLF Aesthetics kost shape + tint '+eur('shapetint')+'.')],
 [M('shape'),M('lam'),M_ALL],service={'name':'Shape + Tint','id':'shapetint'})

# ---------- kosten en vergelijking ----------
page('powderbrows-kosten','Wat kosten powder brows? '+eur('powder')+' | DLF Aesthetics Den Haag',
 'Wat kosten powder brows in Den Haag? Bij DLF Aesthetics '+eur('powder')+'. Lees wat bij de behandeling hoort en hoe lang het resultaat mooi blijft.',
 'Powder brows kosten','Wat kosten powder <em>brows?</em>',
 'Bij DLF Aesthetics in Den Haag kosten powder brows en ombré powder brows '+eur('powder')+'. Hieronder lees je wat bij de behandeling hoort.',
 None,'Hallo DLF Aesthetics, ik heb een vraag over de prijs van Powder Brows',None,
 [('Prijzen semi-permanente <em>make-up</em>',prijsblok(['powder','ombre','micro','nano'])),
  ('Wat hoort bij de behandeling?','<ul class="dots"><li><strong>Intake en ontwerp.</strong> We bespreken je wensen en ik teken de vorm voor jouw gezicht. Pas als jij tevreden bent, begin ik.</li><li><strong>De behandeling zelf.</strong> Reken op ongeveer 1,5 tot 2,5 uur, met professionele pigmenten en materialen.</li><li><strong>Touch-up na genezing.</strong> De definitieve kleur zet zich na ongeveer 4 tot 6 weken. Daarna volgt een touch-up voor het eindresultaat.</li><li><strong>Nazorgadvies.</strong> Je krijgt duidelijke instructies mee.</li></ul>'),
  ('Hoe lang heb je er plezier van?','<p>Powder brows houden gemiddeld 1 tot 3 jaar. Hoe lang precies hangt af van je huidtype, leefstijl en verzorging. Een olieachtige huid en veel zon laten pigment sneller vervagen.</p><p>Wil je weten wat een bijwerking in jouw situatie kost? Stuur dan een bericht via WhatsApp.</p>'),
  ('Twijfel je nog?','<p>Niet iedereen heeft pigment nodig. Heb je genoeg eigen haartjes, dan is <a href="/brow-lamination-den-haag/">brow lamination</a> voor '+eur('lam')+' een zachtere eerste stap.</p>'+BM)],
 [('Wat kosten powder brows in Den Haag?','Bij DLF Aesthetics kosten powder brows en ombré powder brows '+eur('powder')+'.'),
  ('Hoort er een touch-up bij?','Na genezing volgt een touch-up voor het eindresultaat. Die wordt ingepland nadat de kleur zich na ongeveer 4 tot 6 weken heeft gezet.'),
  ('Hoe boek ik een afspraak?','Via WhatsApp. Een persoonlijke intake hoort bij elke behandeling.')],
 [M('powder'),M_VER,M_ALL])

page('verschil-powderbrows-microblading','Powder brows of microblading? Het verschil | DLF Aesthetics Den Haag',
 'Het verschil tussen powder brows en microblading: een zacht gepoederd effect of getekende haartjes, en welk huidtype daarbij past. Uitleg van DLF Aesthetics in Den Haag.',
 'Powder brows of microblading','Powder brows of <em>microblading?</em>',
 'Beide zijn vormen van semi-permanente make-up voor je wenkbrauwen, maar het effect en het huidtype waarbij ze goed werken verschillen. Bij DLF Aesthetics in Den Haag kun je voor allebei terecht.',
 None,'Hallo DLF Aesthetics, ik twijfel tussen powder brows en microblading en wil graag advies',None,
 [('Het verschil in het <em>kort</em>','<table class="tbl"><thead><tr><th scope="col"></th><th scope="col">Powder brows</th><th scope="col">Microblading</th></tr></thead><tbody><tr><th scope="row">Effect</th><td>Zacht, gepoederd en make-upachtig</td><td>Bootst losse haartjes na</td></tr><tr><th scope="row">Techniek</th><td>Met een PMU-machine</td><td>Handmatig</td></tr><tr><th scope="row">Huidtype</th><td>Werkt goed bij veel huidtypes, ook bij een olieachtige huid</td><td>Geeft doorgaans de beste resultaten bij een droge of normale huid</td></tr><tr><th scope="row">Prijs</th><td>'+eur('powder')+'</td><td>'+eur('micro')+'</td></tr></tbody></table>'),
  ('Wanneer kies je voor <em>powder brows?</em>','<p>Als je een zacht, gepoederd en make-upachtig effect mooi vindt. Bij een olieachtige huid en grotere poriën blijft een gepoederd resultaat doorgaans gelijkmatiger dan haartjes-technieken.</p><p>Lees meer over <a href="/ombre-powderbrows-den-haag/">powder brows</a>.</p>'),
  ('Wanneer kies je voor <em>microblading?</em>','<p>Als je het effect van losse, getekende haartjes mooi vindt. <a href="/microblading-den-haag/">Microblading</a> geeft doorgaans de beste resultaten bij een droge of normale huid.</p><p>Er is ook een machinale haartjes-techniek: <a href="/nano-brows-den-haag/">nano brows</a>.</p>'),
  ('En als je geen pigment wilt?','<p>Bij <a href="/brow-lamination-den-haag/">brow lamination</a> worden je eigen haartjes gelift en gefixeerd, zonder pigment. Dat werkt als je genoeg eigen haartjes hebt.</p>'),
  ('Wat past bij jou?','<p>Dat hangt af van je haargroei, je huid en wat je mooi vindt. In de intake in mijn studio in Den Haag bepalen we het samen.</p>'+BM+WARN)],
 [('Wat is het verschil tussen powder brows en microblading?','Powder brows geven een zacht, gepoederd, make-upachtig effect en werken goed bij veel huidtypes, ook bij een olieachtige huid. Microblading bootst losse haartjes na en geeft doorgaans de beste resultaten bij een droge of normale huid.'),
  ('Doet DLF Aesthetics ook microblading?','Ja. Naast powder brows kun je bij DLF Aesthetics terecht voor microblading en nano brows.'),
  ('Welke techniek past bij een olieachtige huid?','Bij een olieachtige huid blijft een gepoederd resultaat doorgaans gelijkmatiger dan een haartjes-techniek.')],
 [M('powder'),M('micro'),M('nano')])

# ---------- homepage: prijzen, prijslijst, schema ----------
p=os.path.join(ROOT,'index.html'); s=open(p,encoding='utf-8').read()
s=re.sub(r'(<(\w+)[^>]*?(?:data-voor="([^"]*)" )?data-prijs="(\w+)"[^>]*>)[^<]*(</\2>)',lambda m:m.group(1)+(m.group(3) or '')+eur(m.group(4))+m.group(5),s)
a=s.index('<!--PRIJSLIJST-->'); b=s.index('<!--/PRIJSLIJST-->')
s=s[:a]+'<!--PRIJSLIJST-->\n    <div class="rv">'+menu()+'</div>\n    <p class="menu-foot rv" style="margin-top:1.4rem">Meer uitleg per behandeling en alle prijzen op één pagina: <a href="/behandelingen/">behandelingen en prijzen</a>.</p>\n    '+s[b:]
a=s.index('<!--OPTIES-->'); b=s.index('<!--/OPTIES-->')
opts='<option value="">Kies een behandeling</option>'+''.join('<optgroup label="'+c['naam']+'">'+''.join(f'<option value="{x["naam"]}">{x["naam"]} (€{x["prijs"]})</option>' for x in D['behandelingen'] if x['cat']==c['id'])+'</optgroup>' for c in D['categorieen'])+'<optgroup label="Nog niet zeker"><option value="Vrijblijvend advies">Ik wil eerst advies</option></optgroup>'
s=s[:a]+'<!--OPTIES-->\n          '+opts+'\n          '+s[b:]
m=re.search(r'<script type="application/ld\+json">\s*(\{\s*"@context": "https://schema.org",\s*"@type": "BeautySalon".*?)</script>',s,re.S)
d=json.loads(m.group(1))
d['hasOfferCatalog']={"@type":"OfferCatalog","name":"Behandelingen","itemListElement":[{"@type":"Offer","price":str(b_['prijs']),"priceCurrency":"EUR","itemOffered":{"@type":"Service","name":b_['naam'],"areaServed":"Den Haag","url":BASE+'/'+b_['slug']+'/'}} for b_ in D['behandelingen']]}
s=s[:m.start(1)]+json.dumps(d,ensure_ascii=False,indent=2)+'\n'+s[m.end(1):]
open(p,'w',encoding='utf-8').write(s)

# ---------- sitemap ----------
import datetime
urls=['/']+['/'+x+'/' for x in PAGES]+['/privacy']
open(os.path.join(ROOT,'sitemap.xml'),'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url>\n    <loc>{BASE}{u}</loc>\n    <lastmod>{datetime.date.today().isoformat()}</lastmod>\n  </url>\n' for u in urls)+'</urlset>\n')
print('Gebouwd:',len(PAGES),"pagina's, prijslijst op de homepage en sitemap.")

// DLF Aesthetics — herinneringen per e-mail versturen.
// Haalt via de database (reminder_claim) de berichten op die nu weg moeten, verstuurt ze via
// Resend en meldt het resultaat terug (reminder_done). Alle regels (wie, wanneer, afmelden,
// noodstop, testmodus) zitten in de database.
//
// Geheimen (alleen als Netlify-omgevingsvariabelen, nooit in code):
//   RESEND_API_KEY        bestond al (toestemmingsformulier)
//   HERINNERING_SECRET    gedeeld geheim; de database kent alleen de SHA-256-hash
// Optioneel:
//   HERINNERING_FROM      afzender, standaard "DLF Aesthetics <no-reply@liensbrows.nl>"

const SUPA = 'https://amyvbsszrlrvhajemrzd.supabase.co';
const SUPA_KEY = 'sb_publishable_ieW4DP6mkAwHT8KJUk-B4w_9rwUhMHH'; // publieke sleutel; rechten zitten in de database
const SITE = 'https://dlfaesthetics.nl';
const WA = 'https://wa.me/31685638763';
const REPLY_TO = 'dlfaestheticss@gmail.com';
const TZ = 'Europe/Amsterdam';

async function rpc(fn, args) {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPA_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`rpc ${fn} ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fDay = (iso) => new Date(iso).toLocaleDateString('nl-NL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fTime = (iso) => new Date(iso).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

const btn = (href, label) => `<p style="margin:20px 0"><a href="${href}" style="display:inline-block;background:#46301b;color:#ffffff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:600">${label}</a></p>`;

export function compose(m) {
  const hi = m.first_name ? `Hoi ${esc(m.first_name)},` : 'Hoi,';
  let subject, inner, text;
  if (m.kind === 'appointment_reminder') {
    const when = `${fDay(m.starts_at)} om ${fTime(m.starts_at)}`;
    const what = m.treatment ? ` voor ${esc(m.treatment)}` : '';
    subject = `Herinnering: je afspraak op ${when}`;
    inner = `<p style="margin:0 0 12px">${hi}</p>
<p style="margin:0 0 12px">Je hebt een afspraak${what} bij DLF Aesthetics op <strong>${esc(when)}</strong>.</p>
<p style="margin:0 0 12px">Heb je het intakeformulier nog niet ingevuld? Dat kan alvast online.</p>
${btn(SITE + '/toestemming/', 'Intake invullen')}
<p style="margin:0 0 12px">Lukt het niet? <a href="${WA}" style="color:#46301b">Stuur een WhatsApp-bericht</a>, dan zoeken we samen een andere tijd.</p>`;
    text = `${hi}\n\nJe hebt een afspraak${m.treatment ? ' voor ' + m.treatment : ''} bij DLF Aesthetics op ${when}.\n\nIntake invullen: ${SITE}/toestemming/\nLukt het niet? WhatsApp: ${WA}`;
  } else {
    subject = m.title;
    inner = `<p style="margin:0 0 12px">${hi}</p>
<p style="margin:0 0 12px">${esc(m.body)}</p>
${btn(WA + '?text=' + encodeURIComponent('Hoi! Ik wil graag een nieuwe afspraak maken.'), 'Afspraak maken via WhatsApp')}`;
    text = `${hi}\n\n${m.body}\n\nAfspraak maken: ${WA}`;
  }
  const footer = `<p style="margin:24px 0 0;font-size:14px">Groetjes,<br>DLF Aesthetics</p>
<p style="margin:24px 0 0;font-size:12px;color:#8a6a4a">Je krijgt deze e-mail omdat je klant bent bij DLF Aesthetics. Geen herinneringen meer? <a href="${SITE}/account/#/profiel" style="color:#8a6a4a">Zet ze uit in je account</a> of antwoord op deze e-mail.</p>`;
  const html = `<div style="font-family:Georgia,'Times New Roman',serif;color:#2b1d10;max-width:520px;margin:0 auto;padding:24px;line-height:1.55">
<p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#8a6a4a;margin:0 0 16px">DLF Aesthetics</p>
${inner}${footer}</div>`;
  text += `\n\nGroetjes,\nDLF Aesthetics\n\nGeen herinneringen meer? Zet ze uit in je account: ${SITE}/account/#/profiel`;
  return { subject, html, text };
}

export async function run() {
  const secret = process.env.HERINNERING_SECRET;
  const key = process.env.RESEND_API_KEY;
  if (!secret || !key) return { ok: false, reason: 'niet_ingesteld' };
  const from = process.env.HERINNERING_FROM || 'DLF Aesthetics <no-reply@liensbrows.nl>';

  const batch = await rpc('reminder_claim', { p_secret: secret, p_limit: 40 });
  let sent = 0, failed = 0;
  for (const m of batch || []) {
    const mail = compose(m);
    let ok = false, err = null;
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
                   'Idempotency-Key': `herinnering-${m.id}` },
        body: JSON.stringify({ from, to: [m.email], reply_to: REPLY_TO, ...mail }),
      });
      ok = r.ok;
      if (!ok) err = `resend ${r.status}: ${(await r.text()).slice(0, 300)}`;
    } catch (e) { err = String(e).slice(0, 300); }
    await rpc('reminder_done', { p_secret: secret, p_id: m.id, p_ok: ok, p_error: err });
    ok ? sent++ : failed++;
  }
  return { ok: true, sent, failed };
}

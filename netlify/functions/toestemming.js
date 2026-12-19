// Ontvangt het ondertekende toestemmingsformulier (gegevens + PDF) en stuurt het
// als e-mail met PDF-bijlage naar de eigenaar via Resend.
// Vereist env var RESEND_API_KEY (in Netlify ingesteld). Geen sleutels in deze code.

const OWNER_EMAIL = 'dlfaestheticss@gmail.com';
const FROM = 'DLF Aesthetics <onboarding@resend.dev>'; // werkt direct; later te vervangen door een geverifieerd domein

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    return { statusCode: 503, body: JSON.stringify({ error: 'mailservice_niet_ingesteld' }) };
  }

  let d;
  try { d = JSON.parse(event.body || '{}'); }
  catch (e) { return { statusCode: 400, body: JSON.stringify({ error: 'ongeldige_aanvraag' }) }; }

  const naam = (d.naam || 'Onbekend').toString().slice(0, 120);
  const behandeling = (d.behandeling || '-').toString().slice(0, 120);
  const samenvatting = (d.samenvatting || '').toString().slice(0, 8000);
  const replyTo = (d.email || '').toString().slice(0, 160);
  const pdf = (d.pdfBase64 || '').toString();

  if (!pdf || pdf.length < 100) {
    return { statusCode: 400, body: JSON.stringify({ error: 'pdf_ontbreekt' }) };
  }
  // ~8MB base64 limiet als simpele bescherming
  if (pdf.length > 8 * 1024 * 1024) {
    return { statusCode: 413, body: JSON.stringify({ error: 'pdf_te_groot' }) };
  }

  const safeName = naam.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'klant';
  const payload = {
    from: FROM,
    to: [OWNER_EMAIL],
    subject: 'Toestemmingsformulier — ' + naam + ' (' + behandeling + ')',
    text: 'Nieuw ondertekend toestemmingsformulier.\n\n' + samenvatting +
          '\n\nDe volledige ondertekende PDF zit als bijlage.',
    attachments: [
      { filename: 'Toestemmingsformulier - ' + safeName + '.pdf', content: pdf }
    ]
  };
  if (replyTo && /.+@.+\..+/.test(replyTo)) payload.reply_to = replyTo;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const t = await res.text();
      return { statusCode: 502, body: JSON.stringify({ error: 'mail_mislukt', detail: t.slice(0, 300) }) };
    }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true }) };
  } catch (e) {
    return { statusCode: 502, body: JSON.stringify({ error: 'mail_mislukt', detail: String(e).slice(0, 200) }) };
  }
};

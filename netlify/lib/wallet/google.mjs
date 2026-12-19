// Google Wallet (loyalty card) — gratis alternatief voor Apple Wallet, werkt op Android.
// Docs: https://developers.google.com/wallet/retail/loyalty-cards
// Werkwijze:
//  - De klasse (programma) en het object (kaart van één klant) worden via de REST API aangemaakt/bijgewerkt.
//  - De "Toevoegen aan Google Wallet"-link bevat alleen een verwijzing naar het object (kort, ondertekend JWT).
//  - Bijwerken = PATCH van het object; Google zorgt zelf dat de telefoon de nieuwe kaart toont.
import crypto from 'node:crypto';

export const BRAND = 'DLF Aesthetics';
const API = 'https://walletobjects.googleapis.com/walletobjects/v1';
const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
const b64u = (b) => Buffer.from(b).toString('base64url');

function signJwt(claims, keyPem) {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(claims));
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), keyPem);
  return `${head}.${body}.${b64u(sig)}`;
}

let cachedToken = null;
async function accessToken(cfg) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token;
  const assertion = signJwt({ iss: cfg.email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }, cfg.keyPem);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`google token ${r.status}: ${d.error || ''}`);
  cachedToken = { token: d.access_token, exp: now + (d.expires_in || 3600) };
  return cachedToken.token;
}

async function api(cfg, method, path, body) {
  const r = await fetch(API + path, {
    method, headers: { Authorization: `Bearer ${await accessToken(cfg)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

export function googleConfig() {
  const e = process.env;
  if (!e.GOOGLE_WALLET_ISSUER_ID || !e.GOOGLE_WALLET_SA_EMAIL || !e.GOOGLE_WALLET_SA_KEY) return null;
  let key = e.GOOGLE_WALLET_SA_KEY.trim().replace(/\\n/g, '\n');
  if (!key.includes('-----BEGIN')) key = `-----BEGIN PRIVATE KEY-----\n${key.replace(/\s+/g, '').match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
  return { issuerId: e.GOOGLE_WALLET_ISSUER_ID.trim(), email: e.GOOGLE_WALLET_SA_EMAIL.trim(), keyPem: key };
}

const classId = (cfg) => `${cfg.issuerId}.beauty_club`;
const objectId = (cfg, serial) => `${cfg.issuerId}.${String(serial).replace(/[^A-Za-z0-9._-]/g, '')}`;

function classBody(cfg, site) {
  return {
    id: classId(cfg),
    issuerName: BRAND,
    programName: 'Beauty Club',
    programLogo: { sourceUri: { uri: `${site}/images/wallet/google-logo.png` }, contentDescription: { defaultValue: { language: 'nl', value: `${BRAND} logo` } } },
    hexBackgroundColor: '#46301b',
    reviewStatus: 'UNDER_REVIEW',
    countryCode: 'NL',
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
  };
}

// Kaartinhoud uit dezelfde gegevens als de Apple-pas (app.wallet_payload)
export function objectBody(cfg, d, site) {
  const n = Math.max(1, d.visits_required | 0);
  const stamps = Math.max(0, Math.min(d.stamps | 0, n));
  const left = n - stamps;
  const r = d.reward;
  const status = !d.program_active ? 'Tijdelijk gepauzeerd'
    : r ? `${r.discount_percent}% korting klaar`
    : `Nog ${left} ${left === 1 ? 'bezoek' : 'bezoeken'} tot ${d.discount_percent}% korting`;
  const texts = [
    { id: 'status', header: 'Jouw voortgang', body: status },
    { id: 'how', header: 'Zo werkt het', body: `Na elke afgeronde behandeling krijg je automatisch een stempel. Bij ${n} stempels ontvang je ${d.discount_percent}% korting op een volgende behandeling.` },
    { id: 'terms', header: 'Voorwaarden', body: String(d.terms || '') },
  ];
  if (r) texts.unshift({ id: 'reward', header: `Kortingscode (${r.discount_percent}%)`, body: `${r.code} · geldig t/m ${new Date(r.expires_at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}` });
  return {
    id: objectId(cfg, d.serial),
    classId: classId(cfg),
    state: 'ACTIVE',
    accountId: d.member_no,
    accountName: String(d.full_name || '').slice(0, 40),
    loyaltyPoints: { label: 'Stempels', balance: { string: `${stamps}/${n}` } },
    secondaryLoyaltyPoints: r ? { label: 'Korting', balance: { string: `${r.discount_percent}%` } } : undefined,
    barcode: { type: 'QR_CODE', value: d.member_no, alternateText: d.member_no },
    textModulesData: texts,
    linksModuleData: { uris: [
      { id: 'account', uri: `${site}/account/`, description: 'Mijn account' },
      { id: 'whatsapp', uri: 'https://wa.me/31685638763', description: 'Afspraak maken via WhatsApp' },
    ] },
  };
}

async function ensureClass(cfg, site) {
  const g = await api(cfg, 'GET', `/loyaltyClass/${classId(cfg)}`);
  if (g.status === 200) {
    const b = classBody(cfg, site);
    if (g.data.issuerName !== b.issuerName || g.data.hexBackgroundColor !== b.hexBackgroundColor) {
      await api(cfg, 'PATCH', `/loyaltyClass/${classId(cfg)}`, { issuerName: b.issuerName, hexBackgroundColor: b.hexBackgroundColor, programLogo: b.programLogo });
    }
    return;
  }
  if (g.status !== 404) throw new Error(`google class ${g.status}`);
  const i = await api(cfg, 'POST', '/loyaltyClass', classBody(cfg, site));
  if (i.status !== 200 && i.status !== 409) throw new Error(`google class insert ${i.status}: ${JSON.stringify(i.data).slice(0, 200)}`);
}

// Object aanmaken of bijwerken. Geeft de HTTP-status van Google terug.
export async function upsertObject(cfg, payload, site) {
  await ensureClass(cfg, site);
  const body = objectBody(cfg, payload, site);
  const p = await api(cfg, 'PATCH', `/loyaltyObject/${body.id}`, body);
  if (p.status === 200) return 200;
  if (p.status !== 404) throw new Error(`google object patch ${p.status}: ${JSON.stringify(p.data).slice(0, 200)}`);
  const i = await api(cfg, 'POST', '/loyaltyObject', body);
  if (i.status !== 200 && i.status !== 409) throw new Error(`google object insert ${i.status}: ${JSON.stringify(i.data).slice(0, 200)}`);
  return i.status;
}

// Kaart intrekken (klant verwijderd of kaart opnieuw uitgegeven)
export async function expireObject(cfg, serial) {
  const p = await api(cfg, 'PATCH', `/loyaltyObject/${objectId(cfg, serial)}`, { state: 'INACTIVE' });
  return p.status;
}

// Korte "Toevoegen aan Google Wallet"-link (object bestaat al via de API)
export function saveUrl(cfg, serial, site) {
  const jwt = signJwt({
    iss: cfg.email, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000),
    origins: [site],
    payload: { loyaltyObjects: [{ id: objectId(cfg, serial), classId: classId(cfg) }] },
  }, cfg.keyPem);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

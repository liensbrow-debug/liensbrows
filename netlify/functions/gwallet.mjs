// DLF Aesthetics Beauty Club — Google Wallet backend
//
//  GET  /api/gwallet/save?t=<code>   kaart aanmaken/bijwerken en doorsturen naar "Toevoegen aan Google Wallet"
//  HEAD /api/gwallet/save            204 als Google Wallet is ingesteld, anders 503
//  POST /api/gwallet/sync            kaart bijwerken (aangeroepen door de database na een stempel/beloning)
//
// Geheimen (alleen als Netlify-omgevingsvariabelen):
//  GOOGLE_WALLET_ISSUER_ID   Issuer ID uit de Google Pay & Wallet Console
//  GOOGLE_WALLET_SA_EMAIL    e-mailadres van het Google Cloud-serviceaccount
//  GOOGLE_WALLET_SA_KEY      privésleutel van dat serviceaccount (PEM of alleen base64)
import { googleConfig, upsertObject, saveUrl } from '../lib/wallet/google.mjs';

export const config = { path: '/api/gwallet/*' };

const SITE = 'https://dlfaesthetics.nl';
const SUPA = 'https://amyvbsszrlrvhajemrzd.supabase.co';
const SUPA_KEY = 'sb_publishable_ieW4DP6mkAwHT8KJUk-B4w_9rwUhMHH'; // publieke sleutel; rechten zitten in de database
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function rpc(fn, args) {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SUPA_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`rpc ${fn} ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req) => {
  const url = new URL(req.url);
  const action = url.pathname.replace(/^\/api\/gwallet\/?/, '').split('/')[0];
  const cfg = googleConfig();
  try {
    // beschikbaarheid voor het klantportaal (204 = ingesteld)
    if (action === 'status' && (req.method === 'GET' || req.method === 'HEAD')) {
      return new Response(null, { status: cfg ? 204 : 503, headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'save' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!cfg) return json(503, { error: 'google_wallet_niet_ingesteld' });
      if (req.method === 'HEAD') return new Response(null, { status: 204 });
      const t = url.searchParams.get('t') || '';
      if (!/^[0-9a-f]{48}$/.test(t)) return json(400, { error: 'ongeldige_code' });
      const payload = await rpc('wallet_google_by_download', { p_token: t });
      if (!payload) return json(404, { error: 'code_verlopen' });
      await upsertObject(cfg, payload, SITE);
      return new Response(null, { status: 302, headers: { Location: saveUrl(cfg, payload.serial, SITE), 'Cache-Control': 'no-store' } });
    }

    if (action === 'sync' && req.method === 'POST') {
      if (!cfg) return json(503, { error: 'google_wallet_niet_ingesteld' });
      let b; try { b = await req.json(); } catch { return json(400, { error: 'ongeldig' }); }
      if (!UUID.test(String(b.serial || '')) || typeof b.auth !== 'string') return json(400, { error: 'ongeldig' });
      const payload = await rpc('wallet_pass_by_serial', { p_serial: b.serial, p_auth: b.auth });
      if (!payload) return json(401, { error: 'onbekend' });
      const status = await upsertObject(cfg, payload, SITE);
      return json(200, { ok: true, google: status });
    }
    return json(404, { error: 'onbekend' });
  } catch (e) {
    console.error('gwallet', e);
    return json(500, { error: 'serverfout' });
  }
};

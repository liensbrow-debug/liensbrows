// LiensBrows Beauty Club — Apple Wallet backend
//
//  GET  /api/wallet/download?t=<code>      pas downloaden ("Add to Apple Wallet")
//  POST /api/wallet/push                   push naar iPhones (aangeroepen door de database)
//  GET  /api/wallet/sample                 alleen op deploy-previews: testpas met testcertificaat
//  Apple Wallet web service (https://developer.apple.com/documentation/walletpasses):
//  POST/DELETE /api/wallet/v1/devices/:device/registrations/:passType/:serial
//  GET         /api/wallet/v1/devices/:device/registrations/:passType?passesUpdatedSince=
//  GET         /api/wallet/v1/passes/:passType/:serial
//  POST        /api/wallet/v1/log
//
// Geheimen (alleen als Netlify-omgevingsvariabelen, nooit in code):
//  WALLET_PASS_TYPE_ID   bv. pass.nl.dlfaesthetics.beautyclub
//  WALLET_TEAM_ID        Apple Team ID (10 tekens)
//  WALLET_CERT           Pass Type ID-certificaat (PEM, of alleen de base64-regels)
//  WALLET_KEY            bijbehorende privésleutel (PEM, of alleen de base64-regels)
//  WALLET_KEY_PASSPHRASE optioneel, als de sleutel versleuteld is
import http2 from 'node:http2';
import forge from 'node-forge';
import { buildPkpass, SITE } from '../lib/wallet/pkpass.mjs';
import { WWDR_G4 } from '../lib/wallet/assets.mjs';
import { TEST_CA, TEST_CERT, TEST_KEY, TEST_PASS_TYPE_ID, TEST_TEAM_ID } from '../lib/wallet/test-certs.mjs';

export const config = { path: '/api/wallet/*' };

const SUPA = 'https://amyvbsszrlrvhajemrzd.supabase.co';
const SUPA_KEY = 'sb_publishable_ieW4DP6mkAwHT8KJUk-B4w_9rwUhMHH'; // publieke sleutel; rechten zitten in de database
const PREVIEW_HOST = /^deploy-preview-\d+--taupe-syrniki-881f33\.netlify\.app$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function toPem(v, label) {
  if (!v) return null;
  v = v.trim().replace(/\\n/g, '\n');
  if (v.includes('-----BEGIN')) return v;
  const body = v.replace(/\s+/g, '').match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
}

function decryptKey(pem, pass) {
  if (!pass) return pem;
  const k = forge.pki.decryptRsaPrivateKey(pem, pass);
  if (!k) throw new Error('privésleutel kon niet worden ontsleuteld');
  return forge.pki.privateKeyToPem(k);
}

// Bepaalt welke certificaten gebruikt worden. Testcertificaat alleen op deploy-previews.
function walletConfig(host) {
  const env = process.env;
  if (env.WALLET_CERT && env.WALLET_KEY && env.WALLET_PASS_TYPE_ID && env.WALLET_TEAM_ID) {
    return {
      mode: 'live',
      passTypeId: env.WALLET_PASS_TYPE_ID.trim(),
      teamId: env.WALLET_TEAM_ID.trim(),
      certPem: toPem(env.WALLET_CERT, 'CERTIFICATE'),
      keyPem: decryptKey(toPem(env.WALLET_KEY, 'PRIVATE KEY'), env.WALLET_KEY_PASSPHRASE),
      wwdrPem: WWDR_G4,
      webServiceURL: `${SITE}/api/wallet`,
    };
  }
  if (PREVIEW_HOST.test(host)) {
    return {
      mode: 'test', passTypeId: TEST_PASS_TYPE_ID, teamId: TEST_TEAM_ID,
      certPem: TEST_CERT, keyPem: TEST_KEY, wwdrPem: TEST_CA,
      webServiceURL: `https://${host}/api/wallet`,
    };
  }
  return null;
}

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

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const empty = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

function passResponse(buf, cfg, payload) {
  const headers = {
    'Content-Type': 'application/vnd.apple.pkpass',
    'Content-Disposition': 'attachment; filename="beauty-club.pkpass"',
    'Cache-Control': 'no-store',
    'X-Wallet-Mode': cfg.mode,
  };
  if (payload && payload.updated_at) headers['Last-Modified'] = new Date(payload.updated_at * 1000).toUTCString();
  return new Response(buf, { status: 200, headers });
}

function appleAuth(req) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^ApplePass\s+([A-Za-z0-9]{16,128})$/);
  return m ? m[1] : null;
}

// --- APNs (HTTP/2 met het Pass Type ID-certificaat) ---
function sendApns(cfg, tokens) {
  return new Promise((resolve) => {
    const results = [];
    if (!tokens.length) return resolve(results);
    let client;
    try {
      client = http2.connect('https://api.push.apple.com:443', { cert: cfg.certPem, key: cfg.keyPem });
    } catch (e) { return resolve(tokens.map((t) => ({ token: t, status: 0, reason: e.message }))); }
    client.on('error', (e) => { for (const t of tokens) if (!results.find((r) => r.token === t)) results.push({ token: t, status: 0, reason: e.message }); client.close(); resolve(results); });
    let pending = tokens.length;
    for (const token of tokens) {
      if (!/^[0-9a-fA-F]{16,200}$/.test(token)) { results.push({ token, status: 400, reason: 'BadDeviceToken' }); if (--pending === 0) { client.close(); resolve(results); } continue; }
      const req = client.request({ ':method': 'POST', ':path': `/3/device/${token}`, 'apns-topic': cfg.passTypeId, 'apns-push-type': 'background', 'apns-priority': '5', 'content-type': 'application/json' });
      let status = 0; let body = '';
      req.setTimeout(8000, () => req.close(http2.constants.NGHTTP2_CANCEL));
      req.on('response', (h) => { status = h[':status']; });
      req.on('data', (c) => { body += c; });
      req.on('close', () => {
        let reason = ''; try { reason = JSON.parse(body).reason || ''; } catch { /* leeg */ }
        results.push({ token, status, reason });
        if (--pending === 0) { client.close(); resolve(results); }
      });
      req.end('{}');
    }
  });
}

export default async (req) => {
  const url = new URL(req.url);
  const host = req.headers.get('host') || url.host;
  const parts = url.pathname.replace(/^\/api\/wallet\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const cfg = walletConfig(host);

  try {
    // ---- beschikbaarheid voor het klantportaal (204 = ingesteld) ----
    if (parts[0] === 'status' && (req.method === 'GET' || req.method === 'HEAD')) {
      return new Response(null, { status: cfg ? 204 : 503, headers: { 'Cache-Control': 'no-store' } });
    }

    // ---- pas downloaden vanuit het klantportaal ----
    if (parts[0] === 'download' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!cfg) return json(503, { error: 'wallet_niet_ingesteld' });
      if (req.method === 'HEAD') return empty(204);   // portaal controleert alleen of Wallet beschikbaar is
      const t = url.searchParams.get('t') || '';
      if (!/^[0-9a-f]{48}$/.test(t)) return json(400, { error: 'ongeldige_code' });
      const payload = await rpc('wallet_pass_by_download', { p_token: t });
      if (!payload) return json(404, { error: 'code_verlopen' });
      return passResponse(buildPkpass(payload, cfg), cfg, payload);
    }

    // ---- testpas: alleen op deploy-previews, nooit met klantgegevens ----
    if (parts[0] === 'sample' && req.method === 'GET') {
      if (!PREVIEW_HOST.test(host) || !cfg) return empty(404);
      const payload = {
        serial: '00000000-0000-4000-8000-000000000000', auth_token: 'TESTTOKEN0TESTTOKEN0TESTTOKEN000',
        updated_at: Date.now() / 1000, member_no: 'LB000000', full_name: 'TESTKAART (geen klant)',
        stamps: 3, lifetime_stamps: 3, program_active: true, visits_required: 7, discount_percent: 20,
        terms: 'Testkaart zonder waarde.', reward: null, available_rewards: 0,
      };
      return passResponse(buildPkpass(payload, cfg), cfg, payload);
    }

    // ---- push laten versturen (door de database na een wijziging) ----
    if (parts[0] === 'push' && req.method === 'POST') {
      if (!cfg || cfg.mode !== 'live') return json(503, { error: 'wallet_niet_ingesteld' });
      let b; try { b = await req.json(); } catch { return json(400, { error: 'ongeldig' }); }
      if (!UUID.test(String(b.serial || '')) || typeof b.auth !== 'string') return json(400, { error: 'ongeldig' });
      const tokens = await rpc('wallet_push_targets', { p_serial: b.serial, p_auth: b.auth });
      if (tokens === null) return empty(401);
      const results = await sendApns(cfg, tokens);
      for (const r of results) {
        if (r.status === 410 || (r.status === 400 && r.reason === 'BadDeviceToken')) {
          await rpc('wallet_drop_push_token', { p_serial: b.serial, p_auth: b.auth, p_push_token: r.token });
        }
      }
      const failed = results.filter((r) => r.status !== 200);
      if (failed.length) console.warn('APNs', failed.map((r) => `${r.status} ${r.reason}`).join(', '));
      return json(200, { sent: results.length - failed.length, failed: failed.length });
    }

    // ---- Apple Wallet web service ----
    if (parts[0] === 'v1') {
      if (!cfg) return empty(503);
      if (parts[1] === 'log' && req.method === 'POST') {
        try { const b = await req.json(); console.log('Wallet log:', JSON.stringify(b.logs || []).slice(0, 2000)); } catch { /* negeren */ }
        return empty(200);
      }
      if (parts[1] === 'devices' && parts[3] === 'registrations') {
        const device = parts[2]; const passType = parts[4]; const serial = parts[5];
        if (passType !== cfg.passTypeId || !device || device.length > 200) return empty(404);
        if (serial !== undefined) {
          if (!UUID.test(serial)) return empty(401);
          const token = appleAuth(req);
          if (!token) return empty(401);
          if (req.method === 'POST') {
            let b; try { b = await req.json(); } catch { return empty(400); }
            const code = await rpc('wallet_register', { p_serial: serial, p_auth: token, p_device: device, p_push_token: String(b.pushToken || '') });
            return empty(code);
          }
          if (req.method === 'DELETE') {
            const code = await rpc('wallet_unregister', { p_serial: serial, p_auth: token, p_device: device });
            return empty(code);
          }
          return empty(405);
        }
        if (req.method === 'GET') {
          const r = await rpc('wallet_updated_serials', { p_device: device, p_since: url.searchParams.get('passesUpdatedSince') || '' });
          return r ? json(200, r) : empty(204);
        }
        return empty(405);
      }
      if (parts[1] === 'passes' && req.method === 'GET') {
        const passType = parts[2]; const serial = parts[3];
        if (passType !== cfg.passTypeId || !UUID.test(serial || '')) return empty(401);
        const token = appleAuth(req);
        if (!token) return empty(401);
        const payload = await rpc('wallet_pass_by_serial', { p_serial: serial, p_auth: token });
        if (!payload) return empty(401);
        return passResponse(buildPkpass(payload, cfg), cfg, payload);
      }
    }
    return empty(404);
  } catch (e) {
    console.error('wallet', e);
    return json(500, { error: 'serverfout' });
  }
};

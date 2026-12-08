// Brow Preview: veilige tussenstap tussen de website en Cloudflare Workers AI.
// De sleutel staat alleen in Netlify (environment variables), nooit in de browser of in GitHub.
// Er wordt niets opgeslagen: de uitsnede gaat door naar het model en het antwoord gaat terug.

const MODEL_DEFAULT = '@cf/black-forest-labs/flux-2-klein-9b';
// Alleen op een test-adres (niet op de echte site) mag de tester een ander model kiezen om kwaliteit te vergelijken.
const TEST_MODELS = {
  klein4: '@cf/black-forest-labs/flux-2-klein-4b',
  klein9: '@cf/black-forest-labs/flux-2-klein-9b',
  dev: '@cf/black-forest-labs/flux-2-dev'
};
const MAX_BYTES = 450 * 1024;          // uitsnede van de wenkbrauwzone, ruim onder 512x512 px
const MAX_SIDE = 512;
const PER_IP_PER_DAY = 4;              // lichte rem per bezoeker; de harde grens is het gratis dagtegoed bij Cloudflare
const TIMEOUT_MS = 25000;

const BASE_PROMPT = [
  'Edit this photograph. ONLY modify the eyebrows.',
  'Keep the same person: do not change the eyes, eyelids, eyelashes, nose, forehead, skin, skin tone, face shape, expression, hair, lighting or framing.',
  'Keep the natural eyebrow position and follow the existing brow shape. No exaggerated arch, no artificial symmetry, no overly thick or painted-on brows.',
  'The result must look like a real photograph of the same person after a professional eyebrow treatment.'
].join(' ');

const STYLES = {
  powder: 'Eyebrow style: soft powder brows. Evenly filled, soft powdery pigment with gentle definition and soft edges, natural and subtle, no visible individual drawn strokes.',
  ombre: 'Eyebrow style: ombre powder brows. Very light, soft and airy at the inner start of each brow, gradually blending to a more defined, darker tail. Smooth powder gradient.',
  micro: 'Eyebrow style: microblading. Fine, crisp, individual hair-like strokes that follow the natural hair direction, making the brows look naturally fuller. Skin stays visible between the strokes, no solid fill.',
  nano: 'Eyebrow style: nano brows. Ultra-fine, very precise, delicate hair strokes, denser and thinner than microblading, softly defined and very natural. No solid fill.'
};

const hits = new Map(); // per serverinstantie; bewust simpel en zonder opslag van persoonsgegevens

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function limited(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const key = day + '|' + ip;
  for (const k of hits.keys()) if (!k.startsWith(day)) hits.delete(k);
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  return n > PER_IP_PER_DAY;
}

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  return null;
}

export default async (req, context) => {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  let model = process.env.BROW_AI_MODEL || MODEL_DEFAULT;
  const testMode = Boolean(context && context.deploy && context.deploy.context && context.deploy.context !== 'production');
  const configured = Boolean(account && token);

  if (req.method === 'GET') return json(200, { available: configured, test: testMode ? Object.keys(TEST_MODELS) : undefined });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!configured) return json(503, { error: 'not_configured' });

  const origin = req.headers.get('origin');
  if (origin) {
    let same = false;
    try { same = new URL(origin).host === new URL(req.url).host; } catch (e) { same = false; }
    if (!same) return json(403, { error: 'origin' });
  }

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: 'json' }); }
  const style = body && body.style;
  const w = Number(body && body.width), h = Number(body && body.height);
  if (!Object.prototype.hasOwnProperty.call(STYLES, style)) return json(400, { error: 'style' });
  if (!body.consent) return json(400, { error: 'consent' });
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 128 || h < 64 || w > MAX_SIDE || h > MAX_SIDE || w % 16 || h % 16) return json(400, { error: 'size' });
  if (typeof body.image !== 'string' || body.image.length > MAX_BYTES * 1.4) return json(413, { error: 'too_large' });

  let buf;
  try { buf = Buffer.from(body.image.replace(/^data:[^,]*,/, ''), 'base64'); } catch (e) { return json(400, { error: 'image' }); }
  const type = sniff(buf);
  if (!type || buf.length > MAX_BYTES) return json(400, { error: 'image' });

  if (testMode && body.model && Object.prototype.hasOwnProperty.call(TEST_MODELS, body.model)) model = TEST_MODELS[body.model];

  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || 'onbekend';
  if (!testMode && limited(ip)) return json(429, { error: 'visitor_limit' });

  const form = new FormData();
  form.append('prompt', BASE_PROMPT + ' ' + STYLES[style]);
  form.append('input_image_0', new Blob([buf], { type }), 'brows.' + (type === 'image/png' ? 'png' : 'jpg'));
  form.append('width', String(w));
  form.append('height', String(h));

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res, data;
  try {
    res = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/ai/run/' + model, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      body: form,
      signal: ctrl.signal
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    return json(504, { error: 'timeout' });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok || !data || data.success === false) {
    const msg = JSON.stringify((data && data.errors) || '').toLowerCase();
    console.log('brow-preview: Cloudflare gaf', res.status, msg.slice(0, 300));
    if (res.status === 429 || /neuron|quota|limit|allocation/.test(msg)) return json(429, { error: 'daily_limit' });
    return json(502, { error: 'ai', detail: testMode ? msg.slice(0, 300) : undefined });
  }
  const image = data.result && data.result.image;
  if (typeof image !== 'string' || image.length < 100) return json(502, { error: 'ai' });
  return json(200, { image, style, model: testMode ? model : undefined });
};

export const config = { path: '/api/brow-preview' };

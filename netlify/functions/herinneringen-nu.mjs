// Handmatig starten (om te testen): POST /api/herinneringen met header x-secret.
import { run } from '../lib/herinneringen.mjs';

export default async (req) => {
  const secret = process.env.HERINNERING_SECRET;
  if (req.method !== 'POST' || !secret || req.headers.get('x-secret') !== secret) {
    return new Response('Niet gevonden', { status: 404 });
  }
  try { return Response.json(await run()); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
};

export const config = { path: '/api/herinneringen' };

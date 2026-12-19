// Elk uur: herinneringen per e-mail versturen (zie netlify/lib/herinneringen.mjs).
import { run } from '../lib/herinneringen.mjs';

export default async () => {
  try { console.log('herinneringen', JSON.stringify(await run())); }
  catch (e) { console.error('herinneringen mislukt', String(e)); }
};

export const config = { schedule: '@hourly' };

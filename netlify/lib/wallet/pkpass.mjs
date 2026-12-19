// Bouwt en ondertekent een Apple Wallet-pas (.pkpass) volgens Apple PassKit.
// - pass.json + afbeeldingen
// - manifest.json met SHA-1-hashes van alle bestanden
// - signature: losstaande PKCS#7 (CMS) handtekening over manifest.json,
//   ondertekend met het Pass Type ID-certificaat, met het Apple WWDR-certificaat erbij
// - alles in een zip-bestand
import crypto from 'node:crypto';
import forge from 'node-forge';
import { IMAGES } from './assets.mjs';

export const SITE = 'https://dlfaesthetics.nl';

// Huisstijl (huidige kleuren): ivoor met diep bruin, champagne-accent voor labels.
const COLORS = {
  backgroundColor: 'rgb(244, 236, 230)',
  foregroundColor: 'rgb(70, 48, 27)',
  labelColor: 'rgb(150, 116, 68)',
};

function isoNoMillis(v) {
  return new Date(v).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// Bouwt pass.json uit de gegevens die de database teruggeeft (app.wallet_payload).
export function buildPassJson(d, { passTypeId, teamId, webServiceURL }) {
  const n = Math.max(1, d.visits_required | 0);
  const stamps = Math.max(0, Math.min(d.stamps | 0, n));
  const left = n - stamps;
  const pct = d.discount_percent | 0;
  const r = d.reward;
  const name = String(d.full_name || '').slice(0, 40);

  let primary;
  if (!d.program_active) {
    primary = { key: 'progress', label: 'SPAARPROGRAMMA', value: 'Tijdelijk gepauzeerd' };
  } else if (r) {
    primary = { key: 'progress', label: 'BELONING KLAAR', value: `${r.discount_percent}% korting`,
      changeMessage: 'Je hebt %@ verdiend bij DLF Aesthetics' };
  } else {
    primary = { key: 'progress', label: `NOG TOT ${pct}% KORTING`,
      value: `${left} ${left === 1 ? 'bezoek' : 'bezoeken'}`, changeMessage: 'Nog %@ tot je korting' };
  }

  const auxiliary = [];
  if (r) {
    auxiliary.push({ key: 'code', label: 'KORTINGSCODE', value: r.code });
    auxiliary.push({ key: 'expires', label: 'GELDIG T/M', value: isoNoMillis(r.expires_at),
      dateStyle: 'PKDateStyleMedium', timeStyle: 'PKDateStyleNone', textAlignment: 'PKTextAlignmentRight' });
  }

  const pass = {
    formatVersion: 1,
    passTypeIdentifier: passTypeId,
    teamIdentifier: teamId,
    serialNumber: String(d.serial),
    authenticationToken: d.auth_token,
    webServiceURL,
    organizationName: 'DLF Aesthetics',
    description: 'DLF Aesthetics Beauty Club spaarkaart',
    logoText: 'Beauty Club',
    sharingProhibited: true,
    ...COLORS,
    barcodes: [{ format: 'PKBarcodeFormatQR', message: d.member_no, messageEncoding: 'iso-8859-1', altText: d.member_no }],
    storeCard: {
      headerFields: [{ key: 'stamps', label: 'STEMPELS', value: `${stamps}/${n}`,
        changeMessage: 'Nieuwe stempel! Je spaarkaart staat op %@', textAlignment: 'PKTextAlignmentRight' }],
      primaryFields: [primary],
      secondaryFields: [
        { key: 'name', label: 'NAAM', value: name },
        { key: 'member', label: 'KLANTNUMMER', value: d.member_no, textAlignment: 'PKTextAlignmentRight' },
      ],
      auxiliaryFields: auxiliary,
      backFields: [
        { key: 'how', label: 'Zo werkt het',
          value: `Na elke afgeronde behandeling krijg je automatisch een stempel. Bij ${n} stempels ontvang je ${pct}% korting op een volgende behandeling. Deze kaart werkt zichzelf bij.` },
        { key: 'saved', label: 'Totaal verzamelde stempels', value: String(d.lifetime_stamps | 0) },
        { key: 'terms', label: 'Voorwaarden', value: String(d.terms || '') },
        { key: 'account', label: 'Mijn account', value: `${SITE}/account/`,
          attributedValue: `<a href="${SITE}/account/">dlfaesthetics.nl/account</a>` },
        { key: 'contact', label: 'Afspraak maken', value: 'WhatsApp 06 8563 8763',
          attributedValue: '<a href="https://wa.me/31685638763">WhatsApp 06 8563 8763</a>' },
        { key: 'privacy', label: 'Privacy', value: `${SITE}/privacy` },
      ],
    },
  };
  return pass;
}

// PKCS#7 losstaande handtekening over manifest.json
function sign(manifestBuf, { certPem, keyPem, wwdrPem }) {
  const cert = forge.pki.certificateFromPem(certPem);
  const key = forge.pki.privateKeyFromPem(keyPem);
  const wwdr = forge.pki.certificateFromPem(wwdrPem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifestBuf.toString('binary'));
  p7.addCertificate(cert);
  p7.addCertificate(wwdr);
  p7.addSigner({
    key, certificate: cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

// --- minimale zip (methode "stored") ---
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const parts = []; const central = []; let offset = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8'); const crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt16LE(0, 8); h.writeUInt32LE(0x00210000, 10); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nb, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0, 10); c.writeUInt32LE(0x00210000, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nb);
    offset += h.length + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, e]);
}

export function buildPkpass(payload, cfg) {
  const passJson = Buffer.from(JSON.stringify(buildPassJson(payload, cfg)), 'utf8');
  const files = [['pass.json', passJson]];
  for (const [n, b64] of Object.entries(IMAGES)) files.push([n, Buffer.from(b64, 'base64')]);
  const manifest = {};
  for (const [n, data] of files) manifest[n] = crypto.createHash('sha1').update(data).digest('hex');
  const manifestBuf = Buffer.from(JSON.stringify(manifest), 'utf8');
  files.push(['manifest.json', manifestBuf]);
  files.push(['signature', sign(manifestBuf, cfg)]);
  return zip(files);
}

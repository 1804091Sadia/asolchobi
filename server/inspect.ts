// Vercel function: the public AsolChobi API.
//
//   POST /api/inspect?lang=en|bn&name=<file name>   body: the image bytes (≤ 4 MB)
//   POST /api/inspect   { "url": "https://…", "lang": "bn" }
//   GET  /api/inspect   -> usage
//
// Returns what the file says about itself: verdict, findings (with words in
// English or Bangla), dates, camera, software and Content Credentials.
// Pixel checks (thumbnail comparison, error-level heat map) run only in the app.
// Nothing is stored.

import { describe, describeVerdict, inspect, label, DATE_SOURCES } from '../src/engine/index.ts';
import type { Lang, Report } from '../src/engine/types.ts';
import { errorCode, fetchImage, jsonBody, limited, rawBody, type Req, type Res } from './net.ts';

const MAX = 4_400_000;

const USAGE = {
  name: 'AsolChobi API',
  about: 'Check what an image file says about itself: AI labels (C2PA, IPTC), generator settings, editing software, dates, camera and location.',
  usage: [
    'POST /api/inspect?lang=en&name=photo.jpg  (body: raw image bytes, Content-Type: image/*, max 4 MB)',
    'POST /api/inspect  {"url": "https://example.com/photo.jpg", "lang": "bn"}',
  ],
  docs: 'https://asolchobi.vercel.app/?tab=api',
  source: 'https://github.com/1804091Sadia/asolchobi',
};

function toJson(r: Report, lang: Lang) {
  const v = describeVerdict(r.verdict, lang);
  const p = r.parsed;
  return {
    format: p.format,
    mime: p.mime,
    width: p.width ?? null,
    height: p.height ?? null,
    size: p.size,
    fileName: r.fileName ?? null,
    verdict: { ...r.verdict, title: v.title, detail: v.detail },
    findings: r.findings.map((f) => {
      const d = describe(f, lang);
      return { id: f.id, kind: f.kind, strength: f.strength, title: d.title, detail: d.detail, evidence: f.evidence.map((e) => ({ label: label(e.label, lang), value: e.value })) };
    }),
    dates: r.dates.map((d) => ({ source: d.source, sourceLabel: DATE_SOURCES[d.source][lang], text: d.text, tz: d.tz ?? null })),
    camera: r.camera ?? null,
    software: r.software,
    jpegQuality: r.quality ?? null,
    gps: p.exif?.gps ?? null,
    contentCredentials: r.c2pa
      ? {
          verified: false,
          note: 'Read, not verified. Verify at https://contentcredentials.org/verify',
          manifests: r.c2pa.manifests.map((m) => ({ label: m.label, generator: m.generator ?? null, title: m.title ?? null, actions: m.actions, ingredients: m.ingredients, signer: m.signer ?? null, signedAt: m.signedAt ?? null })),
        }
      : null,
    notes: ['Metadata can be removed or faked: no AI label does not mean a photo is real.', 'Thumbnail comparison and the error-level heat map run only in the app.'],
  };
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json(USAGE);
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (limited(req, 30)) return res.status(429).json({ error: 'rate_limited' });

  const q = new URL(req.url ?? '/', 'http://x').searchParams;
  const type = String(req.headers['content-type'] ?? '').toLowerCase();
  let lang: Lang = q.get('lang') === 'bn' ? 'bn' : 'en';
  let name = q.get('name') ?? undefined;
  let bytes: Buffer;
  try {
    if (type.includes('application/json')) {
      const body = await jsonBody(req);
      if (body.lang === 'bn') lang = 'bn';
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!url) return res.status(400).json({ error: 'missing_url_or_image' });
      const f = await fetchImage(url, MAX);
      bytes = f.body;
      name ??= f.name;
    } else {
      const raw = await rawBody(req, MAX);
      if (raw === 'too_large') return res.status(413).json({ error: 'image_too_large' });
      bytes = raw;
    }
  } catch (e) {
    const { code, status } = errorCode(e);
    return res.status(status).json({ error: code });
  }
  if (!bytes.length) return res.status(400).json({ error: 'missing_url_or_image' });
  const report = await inspect(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), { fileName: name });
  if (report.parsed.format === 'unknown') return res.status(415).json({ error: 'not_an_image' });
  return res.status(200).json(toJson(report, lang));
}

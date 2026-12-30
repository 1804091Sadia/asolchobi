// Vercel function: fetch an image from a link so the app can check it in the
// browser (browsers cannot read other sites' files directly). If the link is a
// web page, its main picture (og:image) is fetched instead.
//
//   POST /api/fetch { url } -> the image bytes
//     headers: X-Image-Url, X-Page-Url (if a page), X-File-Name
//
// Nothing is stored or logged. Browsers may call it only from the app's own origins.

import { errorCode, fetchImage, jsonBody, limited, type Req, type Res } from './net.ts';

const MAX = 4_300_000; // Vercel responses are capped at 4.5 MB
const ORIGINS = [/^https:\/\/asolchobi\.vercel\.app$/, /^https:\/\/asolchobi-[\w-]+\.vercel\.app$/, /^https?:\/\/localhost(:\d+)?$/, /^capacitor:\/\/localhost$/];

export default async function handler(req: Req, res: Res) {
  const origin = String(req.headers.origin ?? '');
  const allowed = ORIGINS.some((r) => r.test(origin));
  res.setHeader('Vary', 'Origin');
  if (allowed) res.setHeader('Access-Control-Allow-Origin', origin);
  // other websites can't use this as a free image proxy (their pages could not read it anyway)
  if (origin && !allowed) return res.status(403).json({ error: 'origin' });
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Expose-Headers', 'X-Image-Url, X-Page-Url, X-File-Name');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (limited(req, 20)) return res.status(429).json({ error: 'rate_limited' });

  const body = await jsonBody(req);
  const raw = typeof body.url === 'string' ? body.url.trim() : '';
  if (!raw || raw.length > 4096) return res.status(400).json({ error: 'bad_url' });
  try {
    const f = await fetchImage(raw, MAX);
    res.setHeader('Content-Type', f.type);
    res.setHeader('X-Image-Url', encodeURI(f.imageUrl));
    if (f.pageUrl) res.setHeader('X-Page-Url', encodeURI(f.pageUrl));
    res.setHeader('X-File-Name', encodeURIComponent(f.name));
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200);
    return res.end(f.body);
  } catch (e) {
    const { code, status } = errorCode(e);
    return res.status(status).json({ error: code });
  }
}

// Guarded HTTP fetching for the serverless functions.
//  * http/https on ports 80/443 only, no credentials in the URL
//  * every DNS answer is checked at connection time; private, loopback,
//    link-local, CGNAT, multicast and reserved addresses are refused
//    (blocks SSRF, including DNS-rebinding and redirect tricks)
//  * at most 4 redirects, 9 s per request, size caps

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

export const UA = 'Mozilla/5.0 (compatible; AsolChobiBot/1.0; +https://asolchobi.vercel.app)';

export class Refused extends Error {}

export interface Req {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
  [Symbol.asyncIterator]?: () => AsyncIterator<Buffer>;
}

export interface Res {
  status(code: number): Res;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  end(body?: Buffer | string): void;
}

export function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return privateIp(mapped[1]);
    return /^(fc|fd|fe[89ab]|ff|64:ff9b:|2001:db8|2002:)/.test(x);
  }
  return true;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

function guardedLookup(hostname: string, options: dns.LookupOptions, cb: LookupCb): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err, '');
    const list = addrs as dns.LookupAddress[];
    if (!list.length || list.some((a) => privateIp(a.address))) return cb(new Refused('blocked_address') as NodeJS.ErrnoException, '');
    if (options.all) cb(null, list);
    else cb(null, list[0].address, list[0].family);
  });
}

export function checkUrl(raw: string, base?: URL): URL {
  let u: URL;
  try {
    u = new URL(raw, base);
  } catch {
    throw new Refused('bad_url');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Refused('bad_url');
  if (u.username || u.password) throw new Refused('bad_url');
  if (u.port && u.port !== '80' && u.port !== '443') throw new Refused('blocked_port');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || /\.(local|localhost|internal|home|lan|corp|intranet)$/.test(host)) throw new Refused('blocked_address');
  if (net.isIP(host) && privateIp(host)) throw new Refused('blocked_address');
  return u;
}

export interface Got {
  status: number;
  type: string;
  body: Buffer;
  url: URL;
  truncated: boolean;
}

function once(u: URL, accept: string, max: number): Promise<Got | { redirect: string }> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(
      u,
      {
        lookup: guardedLookup as unknown as typeof dns.lookup,
        timeout: 9000,
        headers: { 'user-agent': UA, accept, 'accept-language': 'en,bn;q=0.8', 'accept-encoding': 'gzip, deflate, br' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          resolve({ redirect: res.headers.location });
          return;
        }
        const enc = String(res.headers['content-encoding'] ?? '').toLowerCase();
        const stream =
          enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        stream.on('data', (c: Buffer) => {
          if (truncated) return;
          size += c.length;
          if (size > max) {
            truncated = true;
            chunks.push(c.subarray(0, c.length - (size - max)));
            req.destroy();
            resolve({ status, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks), url: u, truncated });
            return;
          }
          chunks.push(c);
        });
        stream.on('end', () => resolve({ status, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks), url: u, truncated }));
        stream.on('error', (e) => (truncated ? undefined : reject(e)));
      },
    );
    req.on('timeout', () => req.destroy(new Refused('timeout')));
    req.on('error', reject);
  });
}

export async function get(start: URL, accept: string, max: number): Promise<Got> {
  let u = start;
  for (let hop = 0; hop <= 4; hop++) {
    const r = await once(u, accept, max);
    if ('redirect' in r) {
      u = checkUrl(r.redirect, u);
      continue;
    }
    return r;
  }
  throw new Refused('too_many_redirects');
}

const IMG_ACCEPT = 'image/avif,image/webp,image/apng,image/*,text/html;q=0.8,*/*;q=0.5';

export function isImage(buf: Buffer, type: string): boolean {
  if (/^image\//i.test(type)) return true;
  const h = buf.subarray(0, 12).toString('latin1');
  return h.startsWith('\xff\xd8\xff') || h.startsWith('\x89PNG') || (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') || h.startsWith('GIF8') || h.slice(4, 8) === 'ftyp';
}

/** Find the main picture of a web page: og:image, twitter:image, image_src, then the first big <img>. */
export function pageImage(html: string, base: URL): URL | undefined {
  const head = html.slice(0, 400_000);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const attr = (tag: string, name: string) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
  for (const key of ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']) {
    const tag = metas.find((t) => (attr(t, 'property') ?? attr(t, 'name'))?.toLowerCase() === key);
    const c = tag && attr(tag, 'content');
    if (c) {
      try {
        return checkUrl(c.replace(/&amp;/g, '&'), base);
      } catch {
        /* try the next */
      }
    }
  }
  const link = /<link\b[^>]*rel\s*=\s*["']image_src["'][^>]*>/i.exec(head)?.[0];
  const href = link && attr(link, 'href');
  if (href) {
    try {
      return checkUrl(href.replace(/&amp;/g, '&'), base);
    } catch {
      /* fall through */
    }
  }
  for (const m of head.matchAll(/<img\b[^>]*>/gi)) {
    const src = attr(m[0], 'src');
    if (!src || src.startsWith('data:') || /\.svg(\?|$)/i.test(src) || /logo|icon|sprite|avatar|pixel/i.test(src)) continue;
    const w = Number(attr(m[0], 'width') ?? 0);
    if (w && w < 200) continue;
    try {
      return checkUrl(src.replace(/&amp;/g, '&'), base);
    } catch {
      /* next */
    }
  }
  return undefined;
}

export interface Fetched {
  body: Buffer;
  type: string;
  imageUrl: string;
  pageUrl?: string;
  name: string;
}

function nameFrom(u: URL): string {
  const last = decodeURIComponent(u.pathname.split('/').pop() ?? '').replace(/[^\w.\-() ·]/g, '_').slice(0, 120);
  return last || 'image';
}

/** Fetch an image, or the main image of a web page. */
export async function fetchImage(raw: string, max: number): Promise<Fetched> {
  const target = checkUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  const first = await get(target, IMG_ACCEPT, max);
  if (first.status >= 400) throw new Refused(`upstream_${first.status}`);
  if (isImage(first.body, first.type)) {
    if (first.truncated) throw new Refused('image_too_large');
    return { body: first.body, type: first.type.split(';')[0] || 'application/octet-stream', imageUrl: first.url.href, name: nameFrom(first.url) };
  }
  if (!/html|xml/i.test(first.type) && first.type) throw new Refused('unsupported_type');
  const html = first.body.toString('utf8');
  const img = pageImage(html, first.url);
  if (!img) throw new Refused('no_image');
  const got = await get(img, IMG_ACCEPT, max);
  if (got.status >= 400) throw new Refused(`upstream_${got.status}`);
  if (!isImage(got.body, got.type)) throw new Refused('no_image');
  if (got.truncated) throw new Refused('image_too_large');
  return { body: got.body, type: got.type.split(';')[0] || 'application/octet-stream', imageUrl: got.url.href, pageUrl: first.url.href, name: nameFrom(got.url) };
}

const hits = new Map<string, number[]>();
export function limited(req: Req, perMinute: number): boolean {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > perMinute;
}

export function errorCode(e: unknown): { code: string; status: number } {
  if (e instanceof Refused) return { code: e.message, status: e.message.startsWith('upstream_') ? 502 : e.message === 'image_too_large' ? 413 : 400 };
  const c = (e as { code?: string })?.code;
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return { code: 'not_found', status: 502 };
  return { code: 'fetch_failed', status: 502 };
}

export async function jsonBody(req: Req): Promise<Record<string, unknown>> {
  let body = req.body as Record<string, unknown> | string | undefined;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

export async function rawBody(req: Req, max: number): Promise<Buffer | 'too_large'> {
  // Read the stream first; if the platform already buffered it, fall back to req.body.
  const chunks: Buffer[] = [];
  let size = 0;
  if (req[Symbol.asyncIterator]) {
    try {
      for await (const c of req as unknown as AsyncIterable<Buffer>) {
        size += c.length;
        if (size > max) return 'too_large';
        chunks.push(Buffer.from(c));
      }
    } catch {
      /* stream already consumed */
    }
  }
  if (size === 0) {
    const b = req.body;
    if (Buffer.isBuffer(b)) return b.length > max ? 'too_large' : b;
    if (b instanceof Uint8Array) return b.length > max ? 'too_large' : Buffer.from(b);
  }
  return Buffer.concat(chunks);
}

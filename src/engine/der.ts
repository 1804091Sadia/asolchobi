// Just enough DER/X.509 to read who signed a C2PA manifest (subject and
// issuer names, validity). Nothing here verifies a signature.

import type { C2paSigner } from './types.ts';

interface Tlv {
  tag: number;
  start: number;
  end: number;
  next: number;
}

function tlv(b: Uint8Array, o: number): Tlv | undefined {
  if (o + 2 > b.length) return undefined;
  const tag = b[o];
  let len = b[o + 1];
  let start = o + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || start + n > b.length) return undefined;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[start + i];
    start += n;
  }
  const end = start + len;
  if (end > b.length) return undefined;
  return { tag, start, end, next: end };
}

function children(b: Uint8Array, t: Tlv): Tlv[] {
  const out: Tlv[] = [];
  let o = t.start;
  while (o < t.end && out.length < 64) {
    const c = tlv(b, o);
    if (!c) break;
    out.push(c);
    o = c.next;
  }
  return out;
}

function str(b: Uint8Array, t: Tlv): string {
  const raw = b.subarray(t.start, t.end);
  if (t.tag === 0x1e) {
    let s = '';
    for (let i = 0; i + 1 < raw.length; i += 2) s += String.fromCharCode((raw[i] << 8) | raw[i + 1]);
    return s;
  }
  return new TextDecoder('utf-8').decode(raw);
}

const OIDS: Record<string, 'cn' | 'o' | 'ou' | 'c'> = { '550403': 'cn', '55040a': 'o', '55040b': 'ou', '550406': 'c' };

function hex(b: Uint8Array, t: Tlv): string {
  let s = '';
  for (let i = t.start; i < t.end; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}

function name(b: Uint8Array, t: Tlv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const set of children(b, t)) {
    for (const seq of children(b, set)) {
      const [oid, val] = children(b, seq);
      if (!oid || !val || oid.tag !== 0x06) continue;
      const key = OIDS[hex(b, oid)];
      if (key && !out[key]) out[key] = str(b, val);
    }
  }
  return out;
}

function time(b: Uint8Array, t: Tlv): string | undefined {
  const s = new TextDecoder().decode(b.subarray(t.start, t.end));
  let m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(s);
  if (t.tag === 0x17 && m) {
    const yy = +m[1];
    return `${yy < 50 ? 2000 + yy : 1900 + yy}-${m[2]}-${m[3]}`;
  }
  m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

/** Read subject/issuer names and validity from a DER certificate. */
export function certInfo(b: Uint8Array): C2paSigner | undefined {
  const cert = tlv(b, 0);
  if (!cert || cert.tag !== 0x30) return undefined;
  const [tbs] = children(b, cert);
  if (!tbs || tbs.tag !== 0x30) return undefined;
  let f = children(b, tbs);
  if (f[0]?.tag === 0xa0) f = f.slice(1);
  // serial, signature alg, issuer, validity, subject
  const [, , issuer, validity, subject] = f;
  if (!issuer || !subject) return undefined;
  const iss = name(b, issuer);
  const sub = name(b, subject);
  const out: C2paSigner = { cn: sub.cn, o: sub.o, issuerCn: iss.cn, issuerO: iss.o };
  if (validity) {
    const [nb, na] = children(b, validity);
    if (nb) out.notBefore = time(b, nb);
    if (na) out.notAfter = time(b, na);
  }
  return out;
}

/** Find the first GeneralizedTime (e.g. a time-stamp token's genTime). Heuristic. */
export function firstGeneralizedTime(b: Uint8Array): string | undefined {
  for (let i = 0; i + 17 < b.length; i++) {
    if (b[i] !== 0x18) continue;
    const len = b[i + 1];
    if (len < 15 || len > 23) continue;
    const s = new TextDecoder().decode(b.subarray(i + 2, i + 2 + len));
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(s);
    if (m && +m[1] >= 2015 && +m[1] <= 2100) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  }
  return undefined;
}

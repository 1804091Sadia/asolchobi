// Small helpers for reading binary data.

export function u16(b: Uint8Array, o: number, le = false): number {
  return le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
}

export function u32(b: Uint8Array, o: number, le = false): number {
  return le
    ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000
    : b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
}

export function i32(b: Uint8Array, o: number, le = false): number {
  const v = u32(b, o, le);
  return v > 0x7fffffff ? v - 0x100000000 : v;
}

export function latin1(b: Uint8Array, start = 0, end = b.length): string {
  let s = '';
  const e = Math.min(end, b.length);
  for (let i = start; i < e; i++) s += String.fromCharCode(b[i]);
  return s;
}

const utf8Dec = new TextDecoder('utf-8');

export function utf8(b: Uint8Array, start = 0, end = b.length): string {
  return utf8Dec.decode(b.subarray(start, Math.min(end, b.length)));
}

export function utf16(b: Uint8Array, le: boolean, start = 0, end = b.length): string {
  let s = '';
  for (let i = start; i + 1 < Math.min(end, b.length); i += 2) {
    const c = le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

export function bytesOf(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/** Find `pat` (latin-1 string or bytes) in b. */
export function indexOf(b: Uint8Array, pat: string | Uint8Array, from = 0, to = b.length): number {
  const p = typeof pat === 'string' ? bytesOf(pat) : pat;
  const end = Math.min(to, b.length) - p.length;
  const first = p[0];
  outer: for (let i = Math.max(0, from); i <= end; i++) {
    if (b[i] !== first) continue;
    for (let j = 1; j < p.length; j++) if (b[i + j] !== p[j]) continue outer;
    return i;
  }
  return -1;
}

export function startsWith(b: Uint8Array, o: number, pat: string): boolean {
  if (o + pat.length > b.length) return false;
  for (let i = 0; i < pat.length; i++) if (b[o + i] !== pat.charCodeAt(i)) return false;
  return true;
}

/** Keep printable text only (for showing strings found in files). */
export function clean(s: string, max = 2000): string {
  // drop C0 controls except tab/newline, and trim
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127)) out += ch;
    if (out.length >= max) break;
  }
  return out.replace(/\r\n?/g, '\n').trim();
}

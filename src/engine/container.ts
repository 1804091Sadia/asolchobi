// Read an image file's structure and pull out every metadata block:
// EXIF, XMP, IPTC, PNG text chunks, ICC profile name, C2PA manifest store,
// JPEG quantization tables and anything stored after the image data.

import { clean, indexOf, latin1, startsWith, u16, u32, utf8 } from './bytes.ts';
import { findC2paStore } from './c2pa.ts';
import { parseExif } from './exif.ts';
import { parseXmp, xmpGet } from './xmp.ts';
import type { Format, JpegInfo, Parsed } from './types.ts';

const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

const MIME: Record<Format, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  avif: 'image/avif',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  unknown: 'application/octet-stream',
};

export function detectFormat(b: Uint8Array): Format {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (startsWith(b, 0, '\x89PNG\r\n\x1a\n')) return 'png';
  if (startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP')) return 'webp';
  if (startsWith(b, 0, 'GIF8')) return 'gif';
  if (startsWith(b, 0, 'II*\0') || startsWith(b, 0, 'MM\0*')) return 'tiff';
  if (startsWith(b, 0, 'BM')) return 'bmp';
  if (startsWith(b, 4, 'ftyp')) {
    const brands = latin1(b, 8, Math.min(b.length, 8 + Math.max(8, u32(b, 0) - 8)));
    if (/avi[fs]/.test(brands)) return 'avif';
    if (/hei[cxms]|hev[cx]|mif1|msf1/.test(brands)) return 'heic';
  }
  return 'unknown';
}

async function inflate(data: Uint8Array, cap = 8_000_000): Promise<Uint8Array | undefined> {
  try {
    const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate'));
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > cap) {
        await reader.cancel();
        return undefined;
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  } catch {
    return undefined;
  }
}

/** ICC profile description ("sRGB IEC61966-2.1", "Display P3"…). */
export function iccDescription(b: Uint8Array): string | undefined {
  if (b.length < 132) return undefined;
  const n = u32(b, 128);
  for (let i = 0; i < Math.min(n, 100); i++) {
    const e = 132 + i * 12;
    if (e + 12 > b.length) break;
    if (latin1(b, e, e + 4) !== 'desc') continue;
    const off = u32(b, e + 4);
    const type = latin1(b, off, off + 4);
    if (type === 'desc') {
      const len = u32(b, off + 8);
      return clean(latin1(b, off + 12, off + 12 + Math.min(len, 200)).replace(/\0+$/, '')) || undefined;
    }
    if (type === 'mluc') {
      const count = u32(b, off + 8);
      if (!count) return undefined;
      const len = u32(b, off + 20);
      const at = off + u32(b, off + 24);
      let s = '';
      for (let j = 0; j + 1 < Math.min(len, 400); j += 2) s += String.fromCharCode(u16(b, at + j));
      return clean(s.replace(/\0+$/, '')) || undefined;
    }
  }
  return undefined;
}

const IPTC_NAMES: Record<number, string> = {
  5: 'ObjectName',
  25: 'Keywords',
  40: 'SpecialInstructions',
  55: 'DateCreated',
  60: 'TimeCreated',
  62: 'DigitalCreationDate',
  63: 'DigitalCreationTime',
  65: 'OriginatingProgram',
  80: 'By-line',
  90: 'City',
  101: 'Country',
  103: 'OriginalTransmissionReference',
  105: 'Headline',
  110: 'Credit',
  115: 'Source',
  116: 'CopyrightNotice',
  120: 'Caption-Abstract',
  122: 'Writer-Editor',
};

function parseIptcIim(b: Uint8Array, out: Record<string, string[]>) {
  let o = 0;
  while (o + 5 <= b.length) {
    if (b[o] !== 0x1c) {
      o++;
      continue;
    }
    const rec = b[o + 1];
    const ds = b[o + 2];
    let len = u16(b, o + 3);
    let start = o + 5;
    if (len & 0x8000) {
      const n = len & 0x7fff;
      if (n > 4) break;
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + b[start + i];
      start += n;
    }
    if (start + len > b.length) break;
    if (rec === 2 && IPTC_NAMES[ds]) {
      const raw = b.subarray(start, start + len);
      let s: string;
      try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(raw);
      } catch {
        s = latin1(raw);
      }
      s = clean(s, 4000);
      if (s) (out[IPTC_NAMES[ds]] ??= []).push(s);
    }
    o = start + len;
  }
}

/** Photoshop image resources (APP13): IPTC-IIM and a few flags. */
function parsePhotoshop(b: Uint8Array, p: Parsed, segs: string[]) {
  let o = 0;
  while (o + 12 <= b.length) {
    if (!startsWith(b, o, '8BIM')) break;
    const id = u16(b, o + 4);
    const nameLen = b[o + 6];
    let at = o + 7 + nameLen;
    if ((nameLen + 1) % 2) at++;
    const size = u32(b, at);
    const data = at + 4;
    if (data + size > b.length) break;
    if (id === 0x0404) {
      p.iptc ??= {};
      parseIptcIim(b.subarray(data, data + size), p.iptc);
    } else if (id === 0x040c || id === 0x0409) segs.push('PhotoshopThumb');
    o = data + size + (size % 2);
  }
}

function sampling(comps: { h: number; v: number }[]): string | undefined {
  if (comps.length !== 3) return comps.length === 1 ? 'gray' : undefined;
  const [y, cb] = comps;
  const hr = y.h / cb.h;
  const vr = y.v / cb.v;
  if (hr === 1 && vr === 1) return '4:4:4';
  if (hr === 2 && vr === 1) return '4:2:2';
  if (hr === 2 && vr === 2) return '4:2:0';
  if (hr === 1 && vr === 2) return '4:4:0';
  if (hr === 4 && vr === 1) return '4:1:1';
  return `${y.h}x${y.v},${cb.h}x${cb.v}`;
}

const TRAILER_NAMES = [
  'MotionPhoto_Data',
  'Photo_Editor_Re_Edit_Data',
  'PhotoEditor_Re_Edit_Data',
  'Image_UTC_Data',
  'Original_Path_Hash_Key',
  'Camera_Capture_Mode_Info',
  'Dual_Camera_Info',
  'Color_Display_P3',
  'Single_Take_Data',
  'Burst_Shot_Info',
  'Panorama_Shot_Info',
  'Remaster_Info',
  'Object_Eraser_Info',
  'Generative_Edit_Info',
  'AI_Generated',
];

async function parseJpeg(b: Uint8Array, p: Parsed) {
  const segs: string[] = [];
  const quant: number[][] = [];
  let progressive = false;
  let samp: string | undefined;
  const xmpParts: string[] = [];
  const ext: { off: number; data: Uint8Array }[] = [];
  const icc: { seq: number; data: Uint8Array }[] = [];
  const jumbf = new Map<number, { z: number; data: Uint8Array }[]>();
  let o = 2;
  let eoi = -1;
  let guard = 0;
  while (o + 4 <= b.length && guard++ < 10000) {
    if (b[o] !== 0xff) {
      const next = indexOf(b, '\xff', o);
      if (next < 0) break;
      o = next;
      continue;
    }
    const m = b[o + 1];
    if (m === 0xff) {
      o++;
      continue;
    }
    if (m === 0xd9) {
      eoi = o;
      break;
    }
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01 || m === 0x00) {
      o += 2;
      continue;
    }
    const len = u16(b, o + 2);
    const d = o + 4;
    const end = o + 2 + len;
    if (len < 2 || end > b.length) break;

    if (m === 0xe0) {
      if (startsWith(b, d, 'JFIF\0')) segs.push('JFIF');
    } else if (m === 0xe1) {
      if (startsWith(b, d, 'Exif\0')) {
        segs.push('Exif');
        p.exif ??= parseExif(b.subarray(d + 6, end));
      } else if (startsWith(b, d, 'http://ns.adobe.com/xap/1.0/\0')) {
        segs.push('XMP');
        xmpParts.push(utf8(b, d + 29, end));
      } else if (startsWith(b, d, 'http://ns.adobe.com/xmp/extension/\0')) {
        const s = d + 35;
        ext.push({ off: u32(b, s + 36), data: b.subarray(s + 40, end) });
      }
    } else if (m === 0xe2) {
      if (startsWith(b, d, 'ICC_PROFILE\0')) icc.push({ seq: b[d + 12], data: b.subarray(d + 14, end) });
      else if (startsWith(b, d, 'MPF\0')) segs.push('MPF');
    } else if (m === 0xeb) {
      if (startsWith(b, d, 'JP')) {
        const en = u16(b, d + 2);
        const z = u32(b, d + 4);
        const list = jumbf.get(en) ?? [];
        list.push({ z, data: b.subarray(d + 8, end) });
        jumbf.set(en, list);
      }
    } else if (m === 0xec) {
      if (startsWith(b, d, 'Ducky')) segs.push('Ducky');
    } else if (m === 0xed) {
      if (startsWith(b, d, 'Photoshop 3.0\0')) {
        segs.push('Photoshop');
        parsePhotoshop(b.subarray(d + 14, end), p, segs);
      }
    } else if (m === 0xee) {
      if (startsWith(b, d, 'Adobe')) segs.push('Adobe');
    } else if (m === 0xfe) {
      const c = clean(utf8(b, d, end), 4000);
      if (c) p.comments.push(c);
    } else if (m === 0xdb) {
      let q = d;
      while (q < end) {
        const pq = b[q] >> 4;
        const id = b[q] & 15;
        q++;
        const table = new Array<number>(64);
        for (let i = 0; i < 64; i++) {
          table[ZIGZAG[i]] = pq ? u16(b, q + i * 2) : b[q + i];
        }
        q += pq ? 128 : 64;
        if (id < 4) quant[id] = table;
      }
    } else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (p.height === undefined) {
        p.height = u16(b, d + 1);
        p.width = u16(b, d + 3);
        const n = b[d + 5];
        const comps: { h: number; v: number }[] = [];
        for (let i = 0; i < n; i++) comps.push({ h: b[d + 7 + i * 3] >> 4, v: b[d + 7 + i * 3] & 15 });
        samp = sampling(comps);
        progressive = m === 0xc2 || m === 0xc6 || m === 0xca || m === 0xce;
      }
    } else if (m === 0xda) {
      // entropy-coded data: skip to the next real marker
      let s = end;
      for (;;) {
        s = indexOf(b, '\xff', s);
        if (s < 0 || s + 1 >= b.length) {
          s = -1;
          break;
        }
        const n = b[s + 1];
        if (n === 0x00 || (n >= 0xd0 && n <= 0xd7) || n === 0xff) {
          s += n === 0xff ? 1 : 2;
          continue;
        }
        break;
      }
      if (s < 0) break;
      o = s;
      continue;
    }
    o = end;
  }

  // Extended XMP is split into chunks with offsets
  if (ext.length) {
    ext.sort((a, c) => a.off - c.off);
    xmpParts.push(ext.map((e) => utf8(e.data)).join(''));
  }
  if (xmpParts.length) p.xmp = parseXmp(xmpParts.join('\n'));
  if (icc.length) {
    icc.sort((a, c) => a.seq - c.seq);
    const total = icc.reduce((n, x) => n + x.data.length, 0);
    const all = new Uint8Array(total);
    let at = 0;
    for (const x of icc) {
      all.set(x.data, at);
      at += x.data.length;
    }
    segs.push('ICC');
    p.icc = iccDescription(all);
  }
  for (const [, parts] of jumbf) {
    parts.sort((a, c) => a.z - c.z);
    // later packets repeat the 8-byte box header
    const chunks = parts.map((x, i) => (i === 0 ? x.data : x.data.subarray(8)));
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const all = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.length;
    }
    if (indexOf(all, 'c2pa', 0, 64) >= 0) {
      segs.push('JUMBF');
      p.c2paBytes = all;
    }
  }

  const info: JpegInfo = { quant, progressive, sampling: samp, segments: [...new Set(segs)], trailer: 0, trailerNames: [] };
  if (eoi > 0 && eoi + 2 < b.length) {
    info.trailer = b.length - (eoi + 2);
    const tail = latin1(b, eoi + 2, Math.min(b.length, eoi + 2 + 8_000_000));
    for (const n of TRAILER_NAMES) if (tail.includes(n)) info.trailerNames.push(n);
    if (tail.includes('ftypmp4') || tail.includes('ftypisom') || tail.includes('ftypmp42')) info.trailerNames.push('video');
    const utc = /Image_UTC_Data(1[4-9]\d{11})/.exec(tail);
    if (utc) info.trailerUtcMs = +utc[1];
  }
  p.jpeg = info;
}

async function parsePng(b: Uint8Array, p: Parsed) {
  let o = 8;
  let guard = 0;
  while (o + 12 <= b.length && guard++ < 100000) {
    const len = u32(b, o);
    const type = latin1(b, o + 4, o + 8);
    const d = o + 8;
    const end = d + len;
    if (end + 4 > b.length) break;
    if (type === 'IHDR') {
      p.width = u32(b, d);
      p.height = u32(b, d + 4);
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const z = indexOf(b, '\0', d, end);
      if (z > d) {
        const key = latin1(b, d, z);
        let text: string | undefined;
        if (type === 'tEXt') text = latin1(b, z + 1, end);
        else if (type === 'zTXt') {
          const raw = await inflate(b.subarray(z + 2, end));
          text = raw ? latin1(raw) : undefined;
        } else {
          const comp = b[z + 1];
          const lang = indexOf(b, '\0', z + 3, end);
          const tkey = lang >= 0 ? indexOf(b, '\0', lang + 1, end) : -1;
          if (tkey >= 0) {
            const body = b.subarray(tkey + 1, end);
            const raw = comp ? await inflate(body) : body;
            text = raw ? utf8(raw) : undefined;
          }
        }
        if (text !== undefined) {
          if (key === 'XML:com.adobe.xmp') p.xmp = parseXmp(text);
          else if (key === 'Raw profile type exif' || key === 'Raw profile type APP1') {
            const hex = text.replace(/^\s*\w*\s*\d+\s*/, '').replace(/\s+/g, '');
            const bytes = new Uint8Array(hex.length >> 1);
            for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
            const at = indexOf(bytes, 'Exif\0\0');
            p.exif ??= parseExif(at >= 0 ? bytes.subarray(at + 6) : bytes);
          } else p.text[key] = clean(text, 200000);
        }
      }
    } else if (type === 'eXIf') {
      const at = startsWith(b, d, 'Exif\0\0') ? d + 6 : d;
      p.exif = parseExif(b.subarray(at, end));
    } else if (type === 'tIME' && len >= 7) {
      const pad = (n: number) => String(n).padStart(2, '0');
      p.pngTime = `${u16(b, d)}-${pad(b[d + 2])}-${pad(b[d + 3])}T${pad(b[d + 4])}:${pad(b[d + 5])}:${pad(b[d + 6])}Z`;
    } else if (type === 'iCCP') {
      const z = indexOf(b, '\0', d, end);
      if (z > d) {
        const raw = await inflate(b.subarray(z + 2, end));
        p.icc = (raw && iccDescription(raw)) || latin1(b, d, z);
      }
    } else if (type === 'caBX') {
      p.c2paBytes = b.subarray(d, end);
    } else if (type === 'acTL') {
      p.animated = true;
    } else if (type === 'IEND') break;
    o = end + 4;
  }
}

function parseWebp(b: Uint8Array, p: Parsed) {
  let o = 12;
  const end = Math.min(b.length, 8 + u32(b, 4, true));
  let guard = 0;
  while (o + 8 <= end && guard++ < 10000) {
    const type = latin1(b, o, o + 4);
    const len = u32(b, o + 4, true);
    const d = o + 8;
    if (d + len > b.length) break;
    if (type === 'VP8X') {
      p.width = 1 + (b[d + 4] | (b[d + 5] << 8) | (b[d + 6] << 16));
      p.height = 1 + (b[d + 7] | (b[d + 8] << 8) | (b[d + 9] << 16));
      if (b[d] & 0x02) p.animated = true;
    } else if (type === 'VP8 ' && p.width === undefined) {
      p.width = u16(b, d + 6, true) & 0x3fff;
      p.height = u16(b, d + 8, true) & 0x3fff;
    } else if (type === 'VP8L' && p.width === undefined) {
      const bits = u32(b, d + 1, true);
      p.width = (bits & 0x3fff) + 1;
      p.height = ((bits >> 14) & 0x3fff) + 1;
    } else if (type === 'EXIF') {
      const at = startsWith(b, d, 'Exif\0\0') ? d + 6 : d;
      p.exif = parseExif(b.subarray(at, d + len));
    } else if (type === 'XMP ') {
      p.xmp = parseXmp(utf8(b, d, d + len));
    } else if (type === 'ICCP') {
      p.icc = iccDescription(b.subarray(d, d + len));
    } else if (type === 'C2PA') {
      p.c2paBytes = b.subarray(d, d + len);
    }
    o = d + len + (len % 2);
  }
}

function parseIsoBmff(b: Uint8Array, p: Parsed) {
  // Dimensions: the largest 'ispe' (image spatial extent) box
  let from = 0;
  let best = 0;
  for (let i = 0; i < 64; i++) {
    const at = indexOf(b, 'ispe', from, Math.min(b.length, 2_000_000));
    if (at < 0) break;
    const w = u32(b, at + 8);
    const h = u32(b, at + 12);
    if (w * h > best && w < 100000 && h < 100000) {
      best = w * h;
      p.width = w;
      p.height = h;
    }
    from = at + 4;
  }
  genericScan(b, p);
}

function genericScan(b: Uint8Array, p: Parsed) {
  if (!p.exif) {
    const at = indexOf(b, 'Exif\0\0', 0, Math.min(b.length, 16_000_000));
    if (at >= 0) p.exif = parseExif(b.subarray(at + 6));
  }
  if (!p.xmp) {
    const s = indexOf(b, '<x:xmpmeta', 0, Math.min(b.length, 16_000_000));
    if (s >= 0) {
      const e = indexOf(b, '</x:xmpmeta>', s);
      if (e > s) p.xmp = parseXmp(utf8(b, s, e + 12));
    }
  }
  if (!p.c2paBytes) p.c2paBytes = findC2paStore(b);
}

/** Parse an image file. Never throws: problems are recorded in `warnings`. */
export async function parseImage(input: Uint8Array): Promise<Parsed> {
  const b = input;
  const format = detectFormat(b);
  const p: Parsed = { format, mime: MIME[format], size: b.length, text: {}, comments: [], warnings: [] };
  try {
    if (format === 'jpeg') await parseJpeg(b, p);
    else if (format === 'png') await parsePng(b, p);
    else if (format === 'webp') parseWebp(b, p);
    else if (format === 'heic' || format === 'avif') parseIsoBmff(b, p);
    else if (format === 'tiff') {
      p.exif = parseExif(b);
      const w = p.exif?.tags.ImageWidth;
      const h = p.exif?.tags.ImageHeight;
      if (typeof w === 'number' && typeof h === 'number') {
        p.width = w;
        p.height = h;
      }
      genericScan(b, p);
    } else if (format === 'gif') {
      p.width = u16(b, 6, true);
      p.height = u16(b, 8, true);
      genericScan(b, p);
    } else if (format === 'bmp') {
      p.width = Math.abs(u32(b, 18, true) | 0);
      p.height = Math.abs(u32(b, 22, true) | 0);
    } else genericScan(b, p);
    if (format === 'jpeg' || format === 'png' || format === 'webp') {
      // some writers put C2PA or XMP where the format does not expect them
      if (!p.c2paBytes) p.c2paBytes = findC2paStore(b);
    }
  } catch {
    p.warnings.push('damaged');
  }
  const remote = xmpGet(p.xmp, 'dcterms:provenance');
  if (remote && /^https?:\/\//.test(remote)) p.c2paRemote = remote;
  return p;
}

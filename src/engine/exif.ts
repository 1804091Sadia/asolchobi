// EXIF (TIFF) reader: camera, dates, software, GPS and the embedded thumbnail.

import { clean, latin1, u16, u32, i32, utf16 } from './bytes.ts';
import type { ExifData, ExifValue, Gps } from './types.ts';

const IFD0: Record<number, string> = {
  0x0100: 'ImageWidth',
  0x0101: 'ImageHeight',
  0x010e: 'ImageDescription',
  0x010f: 'Make',
  0x0110: 'Model',
  0x0112: 'Orientation',
  0x0131: 'Software',
  0x0132: 'ModifyDate',
  0x013b: 'Artist',
  0x013c: 'HostComputer',
  0x8298: 'Copyright',
  0x9c9b: 'XPTitle',
  0x9c9c: 'XPComment',
  0x9c9d: 'XPAuthor',
  0x9c9e: 'XPKeywords',
  0x9c9f: 'XPSubject',
};

const EXIF: Record<number, string> = {
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8827: 'ISO',
  0x9003: 'DateTimeOriginal',
  0x9004: 'CreateDate',
  0x9010: 'OffsetTime',
  0x9011: 'OffsetTimeOriginal',
  0x9012: 'OffsetTimeDigitized',
  0x9209: 'Flash',
  0x920a: 'FocalLength',
  0x9286: 'UserComment',
  0x9291: 'SubSecTimeOriginal',
  0xa002: 'PixelXDimension',
  0xa003: 'PixelYDimension',
  0xa404: 'DigitalZoomRatio',
  0xa405: 'FocalLengthIn35mmFormat',
  0xa406: 'SceneCaptureType',
  0xa420: 'ImageUniqueID',
  0xa430: 'CameraOwnerName',
  0xa431: 'BodySerialNumber',
  0xa433: 'LensMake',
  0xa434: 'LensModel',
  0xa435: 'LensSerialNumber',
  0xa460: 'CompositeImage',
};

const GPS: Record<number, string> = {
  0x01: 'GPSLatitudeRef',
  0x02: 'GPSLatitude',
  0x03: 'GPSLongitudeRef',
  0x04: 'GPSLongitude',
  0x05: 'GPSAltitudeRef',
  0x06: 'GPSAltitude',
  0x07: 'GPSTimeStamp',
  0x1d: 'GPSDateStamp',
};

const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const XP = new Set([0x9c9b, 0x9c9c, 0x9c9d, 0x9c9e, 0x9c9f]);

interface Ctx {
  b: Uint8Array;
  le: boolean;
  seen: Set<number>;
}

function readValue(c: Ctx, tag: number, type: number, count: number, at: number): ExifValue | Uint8Array | undefined {
  const { b, le } = c;
  const size = (SIZES[type] ?? 0) * count;
  if (!size || size > 1 << 20) return undefined;
  const off = size <= 4 ? at : u32(b, at, le);
  if (off + size > b.length) return undefined;
  switch (type) {
    case 2: {
      let s = latin1(b, off, off + count);
      const z = s.indexOf('\0');
      if (z >= 0) s = s.slice(0, z);
      // EXIF strings are often UTF-8 in practice
      try {
        s = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(off, off + (z >= 0 ? z : count)));
      } catch {
        /* keep latin-1 */
      }
      return clean(s);
    }
    case 1:
    case 7:
    case 6: {
      const raw = b.subarray(off, off + count);
      if (XP.has(tag)) return clean(utf16(raw, true));
      if (tag === 0x9286) return userComment(raw, le);
      return raw;
    }
    case 3:
    case 8: {
      const out: number[] = [];
      for (let i = 0; i < count; i++) {
        let v = u16(b, off + i * 2, le);
        if (type === 8 && v > 0x7fff) v -= 0x10000;
        out.push(v);
      }
      return out.length === 1 ? out[0] : out;
    }
    case 4:
    case 9: {
      const out: number[] = [];
      for (let i = 0; i < count; i++) out.push(type === 9 ? i32(b, off + i * 4, le) : u32(b, off + i * 4, le));
      return out.length === 1 ? out[0] : out;
    }
    case 5:
    case 10: {
      const out: number[] = [];
      for (let i = 0; i < count; i++) {
        const n = type === 10 ? i32(b, off + i * 8, le) : u32(b, off + i * 8, le);
        const d = type === 10 ? i32(b, off + i * 8 + 4, le) : u32(b, off + i * 8 + 4, le);
        out.push(d ? n / d : 0);
      }
      return out.length === 1 ? out[0] : out;
    }
    default:
      return undefined;
  }
}

function userComment(raw: Uint8Array, le: boolean): string {
  if (raw.length < 8) return '';
  const head = latin1(raw, 0, 8);
  const body = raw.subarray(8);
  if (head.startsWith('UNICODE')) {
    // byte order varies between writers: pick the one that looks like text
    const be = utf16(body, false);
    const lit = utf16(body, true);
    const score = (s: string) => [...s].filter((ch) => ch.charCodeAt(0) < 0x3000).length;
    return clean(score(be) >= score(lit) ? be : lit, 20000);
  }
  if (head.startsWith('ASCII') || head === '\0\0\0\0\0\0\0\0') {
    try {
      return clean(new TextDecoder('utf-8').decode(body), 20000);
    } catch {
      return clean(latin1(body), 20000);
    }
  }
  void le;
  return clean(latin1(body), 20000);
}

function readIfd(c: Ctx, off: number, names: Record<number, string>, out: Record<string, ExifValue>, ptrs: Record<number, number>): number {
  const { b, le } = c;
  if (off <= 0 || off + 2 > b.length || c.seen.has(off)) return 0;
  c.seen.add(off);
  const n = u16(b, off, le);
  if (n > 1000) return 0;
  for (let i = 0; i < n; i++) {
    const e = off + 2 + i * 12;
    if (e + 12 > b.length) break;
    const tag = u16(b, e, le);
    const type = u16(b, e + 2, le);
    const count = u32(b, e + 4, le);
    if (tag === 0x8769 || tag === 0x8825 || tag === 0x0201 || tag === 0x0202 || tag === 0x927c) {
      if (tag === 0x927c) {
        // MakerNote: record its size and vendor only
        const size = (SIZES[type] ?? 1) * count;
        const at = size <= 4 ? e + 8 : u32(b, e + 8, le);
        ptrs[tag] = at;
        ptrs[0x10000] = size;
      } else ptrs[tag] = u32(b, e + 8, le);
      continue;
    }
    const name = names[tag];
    if (!name) continue;
    const v = readValue(c, tag, type, count, e + 8);
    if (v === undefined || v instanceof Uint8Array) continue;
    if (typeof v === 'string' && !v) continue;
    out[name] = v;
  }
  const nextAt = off + 2 + n * 12;
  return nextAt + 4 <= b.length ? u32(b, nextAt, le) : 0;
}

const VENDORS: [string, string][] = [
  ['Apple iOS', 'Apple'],
  ['Nikon', 'Nikon'],
  ['OLYMP', 'Olympus'],
  ['OM SYSTEM', 'OM System'],
  ['FUJIFILM', 'Fujifilm'],
  ['Panasonic', 'Panasonic'],
  ['SONY', 'Sony'],
  ['LEICA', 'Leica'],
  ['PENTAX', 'Pentax'],
  ['SAMSUNG', 'Samsung'],
  ['HUAWEI', 'Huawei'],
  ['QVC', 'Casio'],
  ['Ricoh', 'Ricoh'],
  ['GoPro', 'GoPro'],
];

function dms(v: ExifValue | undefined, ref: ExifValue | undefined): number | undefined {
  if (!Array.isArray(v) || v.length < 3) return typeof v === 'number' ? v : undefined;
  let d = v[0] + v[1] / 60 + v[2] / 3600;
  if (ref === 'S' || ref === 'W') d = -d;
  return Number.isFinite(d) ? d : undefined;
}

/** Parse a TIFF/EXIF block. `b` starts at the TIFF header ("II*\0" or "MM\0*"). */
export function parseExif(b: Uint8Array): ExifData | undefined {
  if (b.length < 8) return undefined;
  const order = latin1(b, 0, 2);
  if (order !== 'II' && order !== 'MM') return undefined;
  const le = order === 'II';
  if (u16(b, 2, le) !== 42) return undefined;
  const c: Ctx = { b, le, seen: new Set() };
  const tags: Record<string, ExifValue> = {};
  const ptrs: Record<number, number> = {};
  const next = readIfd(c, u32(b, 4, le), IFD0, tags, ptrs);
  if (ptrs[0x8769]) readIfd(c, ptrs[0x8769], EXIF, tags, ptrs);
  const gpsTags: Record<string, ExifValue> = {};
  if (ptrs[0x8825]) readIfd(c, ptrs[0x8825], GPS, gpsTags, {});

  const out: ExifData = { tags };

  // IFD1: thumbnail
  const thumbPtrs: Record<number, number> = {};
  if (next) readIfd(c, next, {}, {}, thumbPtrs);
  const tOff = thumbPtrs[0x0201];
  const tLen = thumbPtrs[0x0202];
  if (tOff && tLen && tOff + tLen <= b.length && b[tOff] === 0xff && b[tOff + 1] === 0xd8) {
    out.thumbnail = b.slice(tOff, tOff + tLen);
  }

  if (ptrs[0x927c] && ptrs[0x10000]) {
    const head = latin1(b, ptrs[0x927c], ptrs[0x927c] + 12);
    const vendor = VENDORS.find(([sig]) => head.startsWith(sig))?.[1];
    out.makerNote = { size: ptrs[0x10000], vendor };
  }

  const lat = dms(gpsTags.GPSLatitude, gpsTags.GPSLatitudeRef);
  const lon = dms(gpsTags.GPSLongitude, gpsTags.GPSLongitudeRef);
  if (lat !== undefined && lon !== undefined && !(lat === 0 && lon === 0) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    const gps: Gps = { lat, lon };
    if (typeof gpsTags.GPSAltitude === 'number') gps.alt = gpsTags.GPSAltitudeRef === 1 ? -gpsTags.GPSAltitude : gpsTags.GPSAltitude;
    const ds = gpsTags.GPSDateStamp;
    const ts = gpsTags.GPSTimeStamp;
    if (typeof ds === 'string' && /^\d{4}:\d{2}:\d{2}$/.test(ds)) {
      const [h, m, s] = Array.isArray(ts) ? ts : [0, 0, 0];
      const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
      gps.time = `${ds.replace(/:/g, '-')}T${pad(h)}:${pad(m)}:${pad(s)}Z`;
    }
    out.gps = gps;
  }
  return out;
}

/** Display form of an EXIF value. */
export function showExif(name: string, v: ExifValue): string {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map((x) => +x.toFixed(4)).join(', ');
  switch (name) {
    case 'ExposureTime':
      return v > 0 && v < 1 ? `1/${Math.round(1 / v)} s` : `${+v.toFixed(2)} s`;
    case 'FNumber':
      return `f/${+v.toFixed(1)}`;
    case 'FocalLength':
      return `${+v.toFixed(1)} mm`;
    default:
      return String(+v.toFixed(4));
  }
}

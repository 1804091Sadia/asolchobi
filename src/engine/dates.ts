// Collect every date stored in a file, in one comparable form.

import { fromEpochMs, makeDate } from './filename.ts';
import type { C2pa, DateInfo, DateSource, NameClue, Parsed } from './types.ts';
import { xmpGet } from './xmp.ts';

/** "2019:08:12 10:15:44" (+ optional "+06:00") */
export function exifDate(v: unknown, source: DateSource, offset?: unknown): DateInfo | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(v.trim());
  if (!m || m[1] === '0000') return undefined;
  const tz = typeof offset === 'string' && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : undefined;
  const d = makeDate(+m[1], +m[2], +m[3], m[4] ? +m[4] : undefined, m[5] ? +m[5] : undefined, m[6] ? +m[6] : undefined, { source });
  if (!d) return undefined;
  if (tz) {
    const sign = tz[0] === '-' ? -1 : 1;
    const mins = sign * (+tz.slice(1, 3) * 60 + +tz.slice(4, 6));
    return { ...d, tz, ms: d.ms - mins * 60000 };
  }
  return d;
}

/** ISO 8601 as used by XMP and C2PA: 2024-08-05T10:12:33+06:00, 2024-08-05, 2024-08 */
export function isoDate(v: unknown, source: DateSource): DateInfo | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?/.exec(v.trim());
  if (!m) return undefined;
  const d = makeDate(+m[1], +m[2], m[3] ? +m[3] : 1, m[4] ? +m[4] : undefined, m[5] ? +m[5] : undefined, m[6] ? +m[6] : undefined, { source });
  if (!d) return undefined;
  const z = m[7];
  if (z) {
    if (z === 'Z') return { ...d, tz: 'UTC' };
    const sign = z[0] === '-' ? -1 : 1;
    const digits = z.replace(':', '');
    const mins = sign * (+digits.slice(1, 3) * 60 + +digits.slice(3, 5));
    const tz = `${z[0]}${digits.slice(1, 3)}:${digits.slice(3, 5)}`;
    return { ...d, tz, ms: d.ms - mins * 60000 };
  }
  return d;
}

/** IPTC-IIM: 20190812 + 101544+0600 */
function iptcDate(date: string | undefined, time: string | undefined, source: DateSource): DateInfo | undefined {
  if (!date) return undefined;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(date.trim());
  if (!m) return undefined;
  const t = time ? /^(\d{2})(\d{2})(\d{2})([+-]\d{4})?/.exec(time.trim()) : null;
  const d = makeDate(+m[1], +m[2], +m[3], t ? +t[1] : undefined, t ? +t[2] : undefined, t ? +t[3] : undefined, { source });
  if (!d || !t?.[4]) return d;
  const z = t[4];
  const sign = z[0] === '-' ? -1 : 1;
  const mins = sign * (+z.slice(1, 3) * 60 + +z.slice(3, 5));
  return { ...d, tz: `${z.slice(0, 3)}:${z.slice(3)}`, ms: d.ms - mins * 60000 };
}

export function collectDates(p: Parsed, c2pa: C2pa | undefined, clue: NameClue | undefined): DateInfo[] {
  const out: DateInfo[] = [];
  const push = (d: DateInfo | undefined) => {
    if (d && !out.some((x) => x.source === d.source && x.text === d.text)) out.push(d);
  };
  const t = p.exif?.tags ?? {};
  push(exifDate(t.DateTimeOriginal, 'exif-original', t.OffsetTimeOriginal));
  push(exifDate(t.CreateDate, 'exif-digitized', t.OffsetTimeDigitized));
  push(exifDate(t.ModifyDate, 'exif-modified', t.OffsetTime ?? t.OffsetTimeOriginal));
  if (p.exif?.gps?.time) push(isoDate(p.exif.gps.time, 'gps'));
  push(isoDate(xmpGet(p.xmp, 'xmp:CreateDate', 'exif:DateTimeOriginal'), 'xmp-create'));
  push(isoDate(xmpGet(p.xmp, 'photoshop:DateCreated'), 'photoshop-created'));
  push(isoDate(xmpGet(p.xmp, 'xmp:ModifyDate'), 'xmp-modify'));
  push(isoDate(xmpGet(p.xmp, 'xmp:MetadataDate'), 'xmp-metadata'));
  push(iptcDate(p.iptc?.DateCreated?.[0], p.iptc?.TimeCreated?.[0], 'iptc-created'));
  if (p.pngTime) push(isoDate(p.pngTime, 'png-time'));
  if (p.jpeg?.trailerUtcMs) push(fromEpochMs(p.jpeg.trailerUtcMs, { source: 'phone-trailer' }));
  for (const m of c2pa?.manifests ?? []) {
    for (const a of m.actions) if (a.when && (a.action === 'c2pa.created' || a.digitalSourceType)) push(isoDate(a.when, 'c2pa-action'));
    if (m.signedAt) push({ ...isoDate(m.signedAt, 'c2pa-signed')!, detail: m.signer?.o ?? m.signer?.cn });
  }
  if (clue?.date) push(clue.date);
  return out.filter((d) => Number.isFinite(d.ms));
}

const CAPTURE_ORDER: DateSource[] = ['exif-original', 'exif-digitized', 'photoshop-created', 'xmp-create', 'iptc-created', 'c2pa-action', 'gps', 'phone-trailer'];

/** The best guess for when the picture was taken/made. */
export function captureDate(dates: DateInfo[], clue?: NameClue): DateInfo | undefined {
  for (const s of CAPTURE_ORDER) {
    const d = dates.find((x) => x.source === s);
    if (d) return d;
  }
  if (clue?.date && (clue.kind === 'camera' || clue.kind === 'ai' || clue.kind === 'screenshot')) return clue.date;
  return undefined;
}

/** Wall-clock milliseconds (ignores time zones) for comparing dates when one has no zone. */
export function wallMs(d: DateInfo): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?/.exec(d.text);
  if (!m) return d.ms;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}

/** Difference b - a in ms, using real time when both have a zone, else wall-clock time. */
export function diffMs(a: DateInfo, b: DateInfo): number {
  return a.tz && b.tz ? b.ms - a.ms : wallMs(b) - wallMs(a);
}

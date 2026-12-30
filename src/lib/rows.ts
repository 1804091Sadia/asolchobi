// Turn a report into grouped rows for the "All metadata" table.

import { DATE_SOURCES, prettyDate, showExif } from '../engine/index.ts';
import type { ExifValue, Lang, Report } from '../engine/types.ts';

export type Group = 'file' | 'camera' | 'dates' | 'software' | 'location' | 'ai' | 'people' | 'text' | 'other';

export interface Row {
  label: string;
  value: string;
  long?: boolean;
}

const GROUP_OF: Record<string, Group> = {
  Make: 'camera',
  Model: 'camera',
  LensMake: 'camera',
  LensModel: 'camera',
  ExposureTime: 'camera',
  FNumber: 'camera',
  ISO: 'camera',
  FocalLength: 'camera',
  FocalLengthIn35mmFormat: 'camera',
  Flash: 'camera',
  Orientation: 'camera',
  DigitalZoomRatio: 'camera',
  SceneCaptureType: 'camera',
  HostComputer: 'camera',
  BodySerialNumber: 'camera',
  LensSerialNumber: 'camera',
  ImageUniqueID: 'camera',
  CompositeImage: 'camera',
  PixelXDimension: 'camera',
  PixelYDimension: 'camera',
  Software: 'software',
  Artist: 'people',
  Copyright: 'people',
  XPAuthor: 'people',
  CameraOwnerName: 'people',
  ImageDescription: 'text',
  UserComment: 'text',
  XPComment: 'text',
  XPTitle: 'text',
  XPKeywords: 'text',
  XPSubject: 'text',
};

const SKIP_EXIF = new Set(['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'OffsetTime', 'OffsetTimeOriginal', 'OffsetTimeDigitized', 'SubSecTimeOriginal']);

const XMP_GROUP: [RegExp, Group][] = [
  [/^(xmp:CreatorTool|photoshop:History|xmpMM:|crs:)/, 'software'],
  [/DigitalSourceType|^c2pa|dcterms:provenance|^plus:|AISystem|AIPrompt/i, 'ai'],
  [/^(dc:creator|dc:rights|photoshop:Credit|photoshop:Source|photoshop:AuthorsPosition|xmpRights:|Iptc4xmpCore:CreatorContactInfo)/, 'people'],
  [/^(dc:title|dc:description|dc:subject|photoshop:Headline|Iptc4xmpCore:Location|photoshop:City|photoshop:Country)/, 'text'],
  [/^(tiff:Make|tiff:Model|aux:|exifEX:Lens)/, 'camera'],
  [/Date$/i, 'dates'],
];

const IPTC_GROUP: Record<string, Group> = {
  'By-line': 'people',
  CopyrightNotice: 'people',
  Credit: 'people',
  Source: 'people',
  'Writer-Editor': 'people',
  'Caption-Abstract': 'text',
  Headline: 'text',
  Keywords: 'text',
  ObjectName: 'text',
  City: 'text',
  Country: 'text',
  OriginatingProgram: 'software',
  DateCreated: 'dates',
  TimeCreated: 'dates',
  DigitalCreationDate: 'dates',
  DigitalCreationTime: 'dates',
};

function kb(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function metaRows(r: Report, lang: Lang): Map<Group, Row[]> {
  const out = new Map<Group, Row[]>();
  const add = (g: Group, label: string, value: unknown, long = false) => {
    if (value === undefined || value === null || value === '') return;
    const v = Array.isArray(value) ? value.join(', ') : String(value);
    if (!v.trim()) return;
    const list = out.get(g) ?? [];
    list.push({ label, value: v, long: long || v.length > 120 });
    out.set(g, list);
  };
  const p = r.parsed;

  // file
  add('file', 'Format', `${p.format.toUpperCase()} (${p.mime})`);
  if (r.fileName) add('file', 'File name', r.fileName);
  if (p.width && p.height) add('file', 'Size', `${p.width} × ${p.height} px`);
  add('file', 'File size', kb(p.size));
  add('file', 'Colour profile', p.icc);
  if (r.quality) add('file', 'JPEG quality', `≈ ${r.quality.q} (${r.quality.standard ? 'standard tables' : 'custom tables'})`);
  if (p.jpeg) {
    add('file', 'Encoding', `${p.jpeg.progressive ? 'progressive' : 'baseline'}${p.jpeg.sampling ? `, ${p.jpeg.sampling}` : ''}`);
    add('file', 'Blocks', p.jpeg.segments.join(', '));
    if (p.jpeg.trailer) add('file', 'Data after image', `${kb(p.jpeg.trailer)}${p.jpeg.trailerNames.length ? `: ${p.jpeg.trailerNames.join(', ')}` : ''}`);
  }
  if (p.animated) add('file', 'Animated', 'yes');
  if (p.exif?.thumbnail) add('file', 'Hidden preview', kb(p.exif.thumbnail.length));

  // EXIF
  const t = p.exif?.tags ?? {};
  for (const [k, v] of Object.entries(t) as [string, ExifValue][]) {
    if (SKIP_EXIF.has(k)) continue;
    add(GROUP_OF[k] ?? 'other', k, showExif(k, v), k === 'UserComment');
  }
  if (p.exif?.makerNote) add('camera', 'MakerNote', `${p.exif.makerNote.vendor ?? 'unknown'} · ${kb(p.exif.makerNote.size)}`);

  // dates
  for (const d of r.dates) add('dates', DATE_SOURCES[d.source][lang], `${prettyDate(d.text, lang)}${d.tz ? ` (${d.tz})` : ''}${d.detail ? ` · ${d.detail}` : ''}`);

  // location
  const g = p.exif?.gps;
  if (g) {
    add('location', 'Latitude, longitude', `${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}`);
    if (g.alt !== undefined) add('location', 'Altitude', `${g.alt.toFixed(1)} m`);
    if (g.time) add('location', 'GPS time (UTC)', g.time.replace('T', ' ').replace('Z', ''));
  }

  // software & history
  for (const h of p.xmp?.history ?? []) add('software', `History: ${h.action ?? '?'}`, [h.when, h.agent, h.changed].filter(Boolean).join(' · '));

  // XMP
  for (const [k, vals] of Object.entries(p.xmp?.props ?? {})) {
    if (/^(xmpMM:InstanceID|xmpMM:DocumentID|xmpMM:OriginalDocumentID|stRef:|stEvt:|xmpNote:|x:)/.test(k)) continue;
    const grp = XMP_GROUP.find(([re]) => re.test(k))?.[1] ?? 'other';
    add(grp, k, vals.join(' · '));
  }
  for (const k of ['xmpMM:DocumentID', 'xmpMM:OriginalDocumentID']) {
    const v = p.xmp?.props[k];
    if (v) add('other', k, v.join(', '));
  }

  // IPTC
  for (const [k, vals] of Object.entries(p.iptc ?? {})) add(IPTC_GROUP[k] ?? 'other', `IPTC ${k}`, vals.join(', '));

  // PNG text
  for (const [k, v] of Object.entries(p.text)) add(/parameters|prompt|workflow|Comment|Dream|invokeai|sd-metadata|generation_data/i.test(k) ? 'ai' : 'text', `PNG ${k}`, v, true);
  if (p.pngTime) add('dates', 'PNG tIME', p.pngTime);
  for (const c of p.comments) add('text', 'Comment', c, true);

  // C2PA
  for (const [i, m] of (r.c2pa?.manifests ?? []).entries()) {
    const tag = r.c2pa!.manifests.length > 1 ? ` #${i + 1}${m === r.c2pa!.active ? ' (active)' : ''}` : '';
    add('ai', `C2PA${tag} made with`, m.generator);
    add('ai', `C2PA${tag} title`, m.title);
    add('ai', `C2PA${tag} actions`, m.actions.map((a) => `${a.action.replace(/^c2pa\./, '')}${a.digitalSourceType ? ` [${a.digitalSourceType.split('/').pop()}]` : ''}${a.softwareAgent ? ` (${a.softwareAgent})` : ''}`).join(', '));
    add('ai', `C2PA${tag} ingredients`, m.ingredients.map((x) => [x.title, x.relationship].filter(Boolean).join(' · ')).join(', '));
    add('ai', `C2PA${tag} signer`, [m.signer?.cn, m.signer?.o].filter(Boolean).join(' · '));
    add('ai', `C2PA${tag} certificate`, [m.signer?.issuerO ?? m.signer?.issuerCn, m.signer?.notBefore && m.signer?.notAfter ? `${m.signer.notBefore} → ${m.signer.notAfter}` : ''].filter(Boolean).join(' · '));
    add('ai', `C2PA${tag} signed`, m.signedAt);
    add('ai', `C2PA${tag} algorithm`, m.alg);
  }
  if (p.c2paRemote) add('ai', 'Remote Content Credentials', p.c2paRemote);
  return out;
}

export const GROUP_ORDER: Group[] = ['ai', 'file', 'camera', 'dates', 'software', 'location', 'people', 'text', 'other'];

// Shared types for the AsolChobi engine. The engine is pure TypeScript: it
// reads the bytes of an image file and never needs a browser or a network.

export type Lang = 'en' | 'bn';

export type Format = 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | 'avif' | 'tiff' | 'bmp' | 'unknown';

export type ExifValue = string | number | number[];

export interface Gps {
  lat: number;
  lon: number;
  alt?: number;
  /** UTC time from the GPS clock, ISO string */
  time?: string;
}

export interface ExifData {
  /** Tag name -> value (IFD0, Exif IFD and GPS tags, merged) */
  tags: Record<string, ExifValue>;
  gps?: Gps;
  /** The small JPEG preview cameras store inside the EXIF block */
  thumbnail?: Uint8Array;
  makerNote?: { size: number; vendor?: string };
}

export interface XmpHistoryEvent {
  action?: string;
  agent?: string;
  when?: string;
  changed?: string;
}

export interface XmpData {
  /** Property (prefix:Name) -> values */
  props: Record<string, string[]>;
  history: XmpHistoryEvent[];
  raw: string;
}

export interface JpegInfo {
  /** Quantization tables in natural (row-major) order, by table id */
  quant: number[][];
  progressive: boolean;
  sampling?: string;
  /** Marker segments found, e.g. JFIF, Exif, XMP, ICC, Photoshop, Adobe, MPF, JUMBF, Ducky */
  segments: string[];
  /** Bytes after the end-of-image marker (motion photos, phone trailers) */
  trailer: number;
  trailerNames: string[];
  trailerUtcMs?: number;
}

export interface Parsed {
  format: Format;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  exif?: ExifData;
  xmp?: XmpData;
  iptc?: Record<string, string[]>;
  /** PNG tEXt/zTXt/iTXt chunks, keyword -> text */
  text: Record<string, string>;
  comments: string[];
  /** PNG tIME chunk (last modification, UTC) */
  pngTime?: string;
  /** Raw C2PA manifest store (JUMBF) */
  c2paBytes?: Uint8Array;
  c2paRemote?: string;
  icc?: string;
  jpeg?: JpegInfo;
  animated?: boolean;
  warnings: string[];
}

// ---------------------------------------------------------------- C2PA

export interface C2paAction {
  action: string;
  when?: string;
  softwareAgent?: string;
  digitalSourceType?: string;
  description?: string;
}

export interface C2paIngredient {
  title?: string;
  format?: string;
  relationship?: string;
}

export interface C2paSigner {
  cn?: string;
  o?: string;
  issuerCn?: string;
  issuerO?: string;
  notBefore?: string;
  notAfter?: string;
}

export interface C2paManifest {
  label: string;
  generator?: string;
  title?: string;
  format?: string;
  actions: C2paAction[];
  ingredients: C2paIngredient[];
  authors: string[];
  signer?: C2paSigner;
  alg?: string;
  /** Time from the signature's time-stamp token (not verified) */
  signedAt?: string;
  assertions: string[];
}

export interface C2pa {
  manifests: C2paManifest[];
  /** The active manifest is the last one in the store */
  active?: C2paManifest;
  error?: string;
}

// ---------------------------------------------------------------- results

export type Kind = 'ai' | 'edit' | 'date' | 'origin' | 'privacy' | 'info';
export type Strength = 'strong' | 'medium' | 'weak' | 'info';

export interface Evidence {
  /** message key for the label (see messages.ts) or a literal label */
  label: string;
  value: string;
  /** true if `value` is free text from the file (show as quoted data) */
  quoted?: boolean;
}

export interface Finding {
  id: string;
  kind: Kind;
  strength: Strength;
  /** values substituted into the title/detail templates */
  params: Record<string, string | number>;
  evidence: Evidence[];
}

export type DateSource =
  | 'exif-original'
  | 'exif-digitized'
  | 'exif-modified'
  | 'gps'
  | 'xmp-create'
  | 'xmp-modify'
  | 'xmp-metadata'
  | 'photoshop-created'
  | 'iptc-created'
  | 'png-time'
  | 'c2pa-action'
  | 'c2pa-signed'
  | 'filename'
  | 'phone-trailer'
  | 'history';

export interface DateInfo {
  source: DateSource;
  /** wall-clock text as written in the file, normalised to YYYY-MM-DD HH:MM:SS */
  text: string;
  /** milliseconds; treated as UTC when the file gives no time zone */
  ms: number;
  hasTime: boolean;
  tz?: string;
  detail?: string;
}

export type VerdictKind = 'ai' | 'ai-edit' | 'computer' | 'edited' | 'camera' | 'screenshot' | 'forwarded' | 'unknown';

export interface Verdict {
  kind: VerdictKind;
  /** 'strong' = the file states it; 'medium' = clues point to it */
  level: 'strong' | 'medium';
  /** app or tool name used in the headline, if any */
  name?: string;
  old?: { text: string; days: number };
  location: boolean;
  credentials: boolean;
}

export interface NameClue {
  id: string;
  kind: 'ai' | 'origin' | 'edit' | 'screenshot' | 'camera' | 'design' | 'time';
  app: string;
  strength: Strength;
  date?: DateInfo;
}

export interface PixelChecks {
  thumbnail?: { status: 'same' | 'different' | 'partial' | 'cropped'; diff: number; local: number; aspect: number };
}

export interface Report {
  parsed: Parsed;
  c2pa?: C2pa;
  findings: Finding[];
  dates: DateInfo[];
  verdict: Verdict;
  camera?: string;
  software: string[];
  quality?: { q: number; standard: boolean };
  nameClue?: NameClue;
  fileName?: string;
}

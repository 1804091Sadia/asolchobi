// Getting a picture in: a local file, or a link fetched by /api/fetch.

import { API_BASE } from '../config.ts';
import { MAX_BYTES } from '../engine/index.ts';

export interface Picture {
  blob: Blob;
  bytes: Uint8Array;
  name: string;
  /** where the picture came from, if it was a link */
  imageUrl?: string;
  pageUrl?: string;
}

export class PictureError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export async function fromFile(f: File | Blob, name?: string): Promise<Picture> {
  if (f.size > MAX_BYTES) throw new PictureError('too_big');
  const bytes = new Uint8Array(await f.arrayBuffer());
  return { blob: f, bytes, name: name ?? (f instanceof File ? f.name : 'image') };
}

export function looksLikeUrl(s: string): boolean {
  const t = s.trim();
  return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(t) && !/\s/.test(t);
}

export function normalizeUrl(s: string): string {
  const t = s.trim();
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

export async function fromUrl(raw: string): Promise<Picture> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new PictureError('offline');
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: normalizeUrl(raw) }),
    });
  } catch {
    throw new PictureError('fetch_failed');
  }
  if (!res.ok) {
    let code = 'fetch_failed';
    try {
      code = ((await res.json()) as { error?: string }).error ?? code;
    } catch {
      /* keep default */
    }
    throw new PictureError(code);
  }
  const blob = await res.blob();
  const dec = (h: string | null) => {
    if (!h) return undefined;
    try {
      return decodeURIComponent(h);
    } catch {
      return h;
    }
  };
  const imageUrl = dec(res.headers.get('X-Image-Url'));
  return {
    blob,
    bytes: new Uint8Array(await blob.arrayBuffer()),
    name: dec(res.headers.get('X-File-Name')) ?? 'image',
    imageUrl: imageUrl ? decodeURI(imageUrl) : undefined,
    pageUrl: dec(res.headers.get('X-Page-Url')),
  };
}

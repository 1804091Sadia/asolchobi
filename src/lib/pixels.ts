// Pixel tools that need a browser: decode, compare the hidden EXIF thumbnail
// with the photo, error-level analysis (ELA), and saving a clean copy.

import type { PixelChecks } from '../engine/types.ts';

type Canvas2D = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

function canvas(w: number, h: number): Canvas2D {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  return { canvas: c, ctx };
}

function toBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), type, q));
}

/** Decode an image (EXIF orientation applied). Returns null if the browser can't (e.g. HEIC in Chrome). */
export async function decode(blob: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      const bmp = await createImageBitmap(img);
      URL.revokeObjectURL(url);
      return bmp;
    } catch {
      return null;
    }
  }
}

// ------------------------------------------------------------ thumbnail check

/** Apply EXIF orientation (1-8) to a canvas. */
function orient(src: HTMLCanvasElement, o: number): HTMLCanvasElement {
  if (!o || o === 1) return src;
  const w = src.width;
  const h = src.height;
  const swap = o >= 5;
  const { canvas: c, ctx } = canvas(swap ? h : w, swap ? w : h);
  const t: Record<number, [number, number, number, number, number, number]> = {
    2: [-1, 0, 0, 1, w, 0],
    3: [-1, 0, 0, -1, w, h],
    4: [1, 0, 0, -1, 0, h],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, h, 0],
    7: [0, -1, -1, 0, h, w],
    8: [0, -1, 1, 0, 0, w],
  };
  ctx.setTransform(...t[o]);
  ctx.drawImage(src, 0, 0);
  return c;
}

/** Crop away black bars some cameras add to thumbnails. */
function trimBars(c: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const { data, width: w, height: h } = ctx.getImageData(0, 0, c.width, c.height);
  const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const rowDark = (y: number) => {
    let s = 0;
    for (let x = 0; x < w; x++) s += lum((y * w + x) * 4);
    return s / w < 10;
  };
  const colDark = (x: number) => {
    let s = 0;
    for (let y = 0; y < h; y++) s += lum((y * w + x) * 4);
    return s / h < 10;
  };
  let top = 0;
  let bottom = h - 1;
  let left = 0;
  let right = w - 1;
  while (top < h / 3 && rowDark(top)) top++;
  while (bottom > (h * 2) / 3 && rowDark(bottom)) bottom--;
  while (left < w / 3 && colDark(left)) left++;
  while (right > (w * 2) / 3 && colDark(right)) right--;
  if (top === 0 && left === 0 && bottom === h - 1 && right === w - 1) return c;
  const { canvas: out, ctx: o } = canvas(right - left + 1, bottom - top + 1);
  o.drawImage(c, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

const GRID = 32;

function grayGrid(src: CanvasImageSource, sw: number, sh: number): Float32Array {
  const { ctx } = canvas(GRID, GRID);
  ctx.drawImage(src, 0, 0, sw, sh, 0, 0, GRID, GRID);
  const d = ctx.getImageData(0, 0, GRID, GRID).data;
  const g = new Float32Array(GRID * GRID);
  let mean = 0;
  for (let i = 0; i < g.length; i++) {
    g[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
    mean += g[i];
  }
  mean /= g.length;
  for (let i = 0; i < g.length; i++) g[i] -= mean;
  return g;
}

function compare(a: Float32Array, b: Float32Array): { diff: number; local: number; map: Float32Array } {
  const map = new Float32Array(a.length);
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    map[i] = Math.abs(a[i] - b[i]);
    sum += map[i];
  }
  // worst 4x4 block
  let local = 0;
  const B = 4;
  for (let by = 0; by < GRID; by += B) {
    for (let bx = 0; bx < GRID; bx += B) {
      let s = 0;
      for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) s += map[(by + y) * GRID + bx + x];
      local = Math.max(local, s / (B * B));
    }
  }
  return { diff: sum / a.length, local, map };
}

export interface ThumbResult {
  check: NonNullable<PixelChecks['thumbnail']>;
  thumbUrl: string;
  diffUrl: string;
}

/** Compare the camera's embedded preview with the photo itself. */
export async function checkThumbnail(main: ImageBitmap, thumbBytes: Uint8Array, orientation = 1): Promise<ThumbResult | null> {
  const tb = await decode(new Blob([thumbBytes.slice()], { type: 'image/jpeg' }));
  if (!tb || tb.width < 16 || tb.height < 16) return null;
  const { canvas: raw, ctx } = canvas(tb.width, tb.height);
  ctx.drawImage(tb, 0, 0);
  const trimmed = trimBars(raw);
  const mainAspect = main.width / main.height;
  const mainGrid = grayGrid(main, main.width, main.height);

  let best: { c: HTMLCanvasElement; diff: number; local: number; map: Float32Array; aspect: number } | null = null;
  for (const o of [orientation, 1]) {
    const c = orient(trimmed, o);
    const aspect = c.width / c.height;
    const r = compare(grayGrid(c, c.width, c.height), mainGrid);
    if (!best || r.diff < best.diff) best = { c, aspect, ...r };
    if (o === 1) break;
  }
  if (!best) return null;
  const aspectOff = Math.abs(best.aspect - mainAspect) / mainAspect > 0.06;
  let status: ThumbResult['check']['status'] = 'same';
  if (best.diff > 0.1) status = aspectOff ? 'cropped' : 'different';
  // one area differs much more than the rest: something was added or removed there
  // (re-saving noise is ~0.02 per block; a global tone change raises diff too, so it is not "partial")
  else if (best.local > 0.07 && best.local > 3.5 * best.diff) status = 'partial';
  else if (aspectOff) status = 'cropped';

  // a small heat map of where they differ, over a grey copy of the photo
  const W = 320;
  const H = Math.round(W / mainAspect);
  const { canvas: out, ctx: o } = canvas(W, H);
  o.filter = 'grayscale(1) brightness(0.9)';
  o.drawImage(main, 0, 0, W, H);
  o.filter = 'none';
  const cw = W / GRID;
  const ch = H / GRID;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const v = Math.min(1, best.map[y * GRID + x] * 4);
      if (v < 0.15) continue;
      o.fillStyle = `rgba(230, 40, 40, ${(v * 0.75).toFixed(2)})`;
      o.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
    }
  }
  return {
    check: { status, diff: best.diff, local: best.local, aspect: best.aspect },
    thumbUrl: best.c.toDataURL('image/png'),
    diffUrl: out.toDataURL('image/png'),
  };
}

// ------------------------------------------------------------ ELA

const MAX_ELA = 2048;

function heat(v: number): [number, number, number] {
  // black -> purple -> orange -> yellow
  const t = Math.min(1, v / 255);
  if (t < 0.33) {
    const k = t / 0.33;
    return [Math.round(80 * k), 0, Math.round(110 * k)];
  }
  if (t < 0.66) {
    const k = (t - 0.33) / 0.33;
    return [Math.round(80 + 170 * k), Math.round(90 * k), Math.round(110 - 80 * k)];
  }
  const k = (t - 0.66) / 0.34;
  return [250, Math.round(90 + 160 * k), Math.round(30 + 120 * k)];
}

export interface ElaResult {
  url: string;
  scaled: boolean;
}

/** Re-save at quality 90 and show where the picture changes the most. */
export async function errorLevel(main: ImageBitmap): Promise<ElaResult> {
  const scale = Math.min(1, MAX_ELA / Math.max(main.width, main.height));
  const w = Math.round(main.width * scale);
  const h = Math.round(main.height * scale);
  const a = canvas(w, h);
  a.ctx.drawImage(main, 0, 0, w, h);
  const A = a.ctx.getImageData(0, 0, w, h).data;
  const resaved = await decode(await toBlob(a.canvas, 'image/jpeg', 0.9));
  const b = canvas(w, h);
  if (resaved) b.ctx.drawImage(resaved, 0, 0, w, h);
  const B = b.ctx.getImageData(0, 0, w, h).data;
  const diff = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < A.length; i += 4, p++) {
    const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
    diff[p] = d;
    hist[d]++;
  }
  // gain from the 99.5th percentile so the picture is readable
  let acc = 0;
  let p99 = 1;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= diff.length * 0.995) {
      p99 = Math.max(1, v);
      break;
    }
  }
  const gain = Math.min(30, 220 / p99);
  const out = b.ctx.createImageData(w, h);
  for (let p = 0; p < diff.length; p++) {
    const [r, g, bl] = heat(diff[p] * gain);
    out.data[p * 4] = r;
    out.data[p * 4 + 1] = g;
    out.data[p * 4 + 2] = bl;
    out.data[p * 4 + 3] = 255;
  }
  b.ctx.putImageData(out, 0, 0);
  const blob = await toBlob(b.canvas, 'image/jpeg', 0.92);
  return { url: URL.createObjectURL(blob), scaled: scale < 1 };
}

// ------------------------------------------------------------ export

/** Re-draw the picture to drop every metadata block (EXIF, GPS, XMP, C2PA…). */
export async function cleanCopy(main: ImageBitmap, mime: string): Promise<Blob> {
  const { canvas: c, ctx } = canvas(main.width, main.height);
  ctx.drawImage(main, 0, 0);
  const lossless = mime === 'image/png' || mime === 'image/gif' || mime === 'image/webp';
  return toBlob(c, lossless ? 'image/png' : 'image/jpeg', 0.92);
}

export async function pngBlob(main: ImageBitmap, maxSide = 1600): Promise<Blob> {
  const s = Math.min(1, maxSide / Math.max(main.width, main.height));
  const { canvas: c, ctx } = canvas(main.width * s, main.height * s);
  ctx.drawImage(main, 0, 0, c.width, c.height);
  return toBlob(c, 'image/png');
}

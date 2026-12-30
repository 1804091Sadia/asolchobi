// AsolChobi engine entry point.

import { analyze, type AnalyzeOptions } from './analyze.ts';
import { parseImage } from './container.ts';
import type { Report } from './types.ts';

export { analyze } from './analyze.ts';
export { parseImage, detectFormat } from './container.ts';
export { describe, describeVerdict, label, num, ago, prettyDate, DATE_SOURCES } from './messages.ts';
export { showExif } from './exif.ts';
export type * from './types.ts';

export const MAX_BYTES = 40 * 1024 * 1024;

/** Read an image file and report what it says about itself. */
export async function inspect(bytes: Uint8Array, opts: AnalyzeOptions = {}): Promise<Report> {
  const parsed = await parseImage(bytes.length > MAX_BYTES ? bytes.subarray(0, MAX_BYTES) : bytes);
  return analyze(parsed, opts);
}

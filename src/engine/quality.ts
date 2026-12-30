// Estimate JPEG quality from the quantization tables. Most apps (and every
// social network) use the standard libjpeg tables scaled by a quality
// setting; cameras and Photoshop use their own tables.

const STD_LUMA = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109,
  103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];

const STD_CHROMA = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

function scaled(std: number[], q: number): number[] {
  const s = q < 50 ? 5000 / q : 200 - q * 2;
  return std.map((v) => Math.min(255, Math.max(1, Math.floor((v * s + 50) / 100))));
}

const same = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);

export function jpegQuality(quant: number[][]): { q: number; standard: boolean } | undefined {
  const luma = quant[0];
  if (!luma || luma.length !== 64 || luma.some((v) => v === undefined)) return undefined;
  const chroma = quant[1];
  for (let q = 100; q >= 1; q--) {
    if (same(luma, scaled(STD_LUMA, q)) && (!chroma || same(chroma, scaled(STD_CHROMA, q)))) return { q, standard: true };
  }
  // custom tables: estimate from the average scale against the standard table
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += (luma[i] * 100) / STD_LUMA[i];
  const s = sum / 64;
  const q = s <= 100 ? (200 - s) / 2 : 5000 / s;
  return { q: Math.max(1, Math.min(100, Math.round(q))), standard: false };
}

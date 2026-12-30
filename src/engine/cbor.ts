// Minimal CBOR decoder (RFC 8949), enough for C2PA manifests.
// Maps become plain objects with string keys; byte strings stay Uint8Array;
// tags become { $tag, value }.

export interface Tagged {
  $tag: number;
  value: unknown;
}

const MAX_DEPTH = 48;
const MAX_ITEMS = 200_000;

class Reader {
  o = 0;
  items = 0;
  b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }

  byte(): number {
    if (this.o >= this.b.length) throw new Error('cbor: eof');
    return this.b[this.o++];
  }

  len(info: number): number {
    if (info < 24) return info;
    if (info === 24) return this.byte();
    if (info === 25) return (this.byte() << 8) | this.byte();
    if (info === 26) return this.byte() * 0x1000000 + ((this.byte() << 16) | (this.byte() << 8) | this.byte());
    if (info === 27) {
      let v = 0;
      for (let i = 0; i < 8; i++) v = v * 256 + this.byte();
      return v;
    }
    if (info === 31) return -1;
    throw new Error('cbor: bad length');
  }

  bytes(n: number): Uint8Array {
    if (n < 0 || this.o + n > this.b.length) throw new Error('cbor: eof');
    const out = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return out;
  }

  item(depth: number): unknown {
    if (depth > MAX_DEPTH || ++this.items > MAX_ITEMS) throw new Error('cbor: too deep');
    const ib = this.byte();
    const major = ib >> 5;
    const info = ib & 31;
    switch (major) {
      case 0:
        return this.len(info);
      case 1:
        return -1 - this.len(info);
      case 2:
      case 3: {
        const n = this.len(info);
        let data: Uint8Array;
        if (n === -1) {
          const parts: Uint8Array[] = [];
          while (this.b[this.o] !== 0xff) {
            const ib2 = this.byte();
            parts.push(this.bytes(this.len(ib2 & 31)));
          }
          this.o++;
          const total = parts.reduce((a, p) => a + p.length, 0);
          data = new Uint8Array(total);
          let at = 0;
          for (const p of parts) {
            data.set(p, at);
            at += p.length;
          }
        } else data = this.bytes(n);
        return major === 2 ? data : new TextDecoder('utf-8').decode(data);
      }
      case 4: {
        const n = this.len(info);
        const arr: unknown[] = [];
        if (n === -1) {
          while (this.b[this.o] !== 0xff) arr.push(this.item(depth + 1));
          this.o++;
        } else for (let i = 0; i < n; i++) arr.push(this.item(depth + 1));
        return arr;
      }
      case 5: {
        const n = this.len(info);
        const obj: Record<string, unknown> = {};
        const one = () => {
          const k = this.item(depth + 1);
          obj[typeof k === 'string' ? k : String(k)] = this.item(depth + 1);
        };
        if (n === -1) {
          while (this.b[this.o] !== 0xff) one();
          this.o++;
        } else for (let i = 0; i < n; i++) one();
        return obj;
      }
      case 6: {
        const tag = this.len(info);
        const value = this.item(depth + 1);
        return { $tag: tag, value } satisfies Tagged;
      }
      default: {
        if (info === 20) return false;
        if (info === 21) return true;
        if (info === 22) return null;
        if (info === 23) return undefined;
        if (info === 24) return this.byte();
        if (info === 25) {
          const h = (this.byte() << 8) | this.byte();
          const s = h & 0x8000 ? -1 : 1;
          const e = (h >> 10) & 0x1f;
          const f = h & 0x3ff;
          if (e === 0) return s * 2 ** -14 * (f / 1024);
          if (e === 31) return f ? NaN : s * Infinity;
          return s * 2 ** (e - 15) * (1 + f / 1024);
        }
        if (info === 26) {
          const d = this.bytes(4);
          return new DataView(d.buffer, d.byteOffset, 4).getFloat32(0);
        }
        if (info === 27) {
          const d = this.bytes(8);
          return new DataView(d.buffer, d.byteOffset, 8).getFloat64(0);
        }
        if (info < 20) return info;
        throw new Error('cbor: bad simple');
      }
    }
  }
}

export function decodeCbor(b: Uint8Array): unknown {
  return new Reader(b).item(0);
}

export function isTagged(v: unknown): v is Tagged {
  return typeof v === 'object' && v !== null && '$tag' in v;
}

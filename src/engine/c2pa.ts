// C2PA "Content Credentials" reader. A manifest store is a JUMBF box tree
// holding manifests; each manifest has assertions (actions, ingredients…),
// a claim (who made it, with what) and a COSE signature with the signer's
// certificate. We read what the manifests SAY. We do not verify hashes or
// signatures; the app links to the official verify site for that.

import { latin1, u32, utf8, indexOf } from './bytes.ts';
import { decodeCbor, isTagged } from './cbor.ts';
import { certInfo, firstGeneralizedTime } from './der.ts';
import type { C2pa, C2paAction, C2paIngredient, C2paManifest } from './types.ts';

interface Box {
  type: string;
  start: number;
  content: number;
  end: number;
}

interface Super {
  label: string;
  boxes: Box[];
  subs: Super[];
}

function boxes(b: Uint8Array, start: number, end: number): Box[] {
  const out: Box[] = [];
  let o = start;
  while (o + 8 <= end && out.length < 4000) {
    let len = u32(b, o);
    const type = latin1(b, o + 4, o + 8);
    let content = o + 8;
    if (len === 1) {
      if (o + 16 > end) break;
      len = u32(b, o + 8) * 0x100000000 + u32(b, o + 12);
      content = o + 16;
    } else if (len === 0) len = end - o;
    if (len < content - o || o + len > end) break;
    out.push({ type, start: o, content, end: o + len });
    o += len;
  }
  return out;
}

function parseSuper(b: Uint8Array, box: Box, depth = 0): Super {
  const kids = boxes(b, box.content, box.end);
  let label = '';
  const desc = kids[0];
  if (desc && desc.type === 'jumd') {
    const toggles = b[desc.content + 16];
    if (toggles & 0x02) {
      let e = desc.content + 17;
      while (e < desc.end && b[e] !== 0) e++;
      label = utf8(b, desc.content + 17, e);
    }
  }
  const sup: Super = { label, boxes: [], subs: [] };
  for (const k of kids.slice(desc?.type === 'jumd' ? 1 : 0)) {
    if (k.type === 'jumb' && depth < 12) sup.subs.push(parseSuper(b, k, depth + 1));
    else sup.boxes.push(k);
  }
  return sup;
}

function content(b: Uint8Array, s: Super): unknown {
  for (const box of s.boxes) {
    try {
      if (box.type === 'cbor') return decodeCbor(b.subarray(box.content, box.end));
      if (box.type === 'json') return JSON.parse(utf8(b, box.content, box.end));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const base = (label: string) => label.replace(/__\d+$/, '');

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | undefined => (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) ? (v as Obj) : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : undefined);

function agentName(v: unknown): string | undefined {
  if (typeof v === 'string') return str(v);
  const o = obj(v);
  if (!o) return undefined;
  const n = str(o.name);
  const ver = str(o.version);
  return n ? (ver ? `${n} ${ver}` : n) : undefined;
}

const ALGS: Record<string, string> = { '-7': 'ES256', '-35': 'ES384', '-36': 'ES512', '-37': 'PS256', '-38': 'PS384', '-39': 'PS512', '-8': 'Ed25519' };

function readSignature(b: Uint8Array, s: Super, m: C2paManifest) {
  let v = content(b, s);
  if (isTagged(v)) v = v.value;
  if (!Array.isArray(v) || v.length < 4) return;
  const [prot, unprot] = v;
  let p: Obj | undefined;
  if (prot instanceof Uint8Array && prot.length) {
    try {
      p = obj(decodeCbor(prot));
    } catch {
      p = undefined;
    }
  }
  const u = obj(unprot);
  const alg = p?.['1'];
  if (typeof alg === 'number') m.alg = ALGS[String(alg)] ?? String(alg);
  let chain = p?.['33'] ?? u?.['33'] ?? u?.x5chain;
  if (Array.isArray(chain)) chain = chain[0];
  if (chain instanceof Uint8Array) m.signer = certInfo(chain);
  const tst = obj(u?.sigTst2) ?? obj(u?.sigTst);
  const tokens = tst?.tstTokens;
  if (Array.isArray(tokens)) {
    const val = obj(tokens[0])?.val;
    if (val instanceof Uint8Array) m.signedAt = firstGeneralizedTime(val);
  }
}

function readManifest(b: Uint8Array, s: Super): C2paManifest {
  const m: C2paManifest = { label: s.label, actions: [], ingredients: [], authors: [], assertions: [] };
  for (const sub of s.subs) {
    const lab = base(sub.label);
    if (lab === 'c2pa.assertions') {
      for (const a of sub.subs) {
        const al = base(a.label);
        m.assertions.push(al);
        if (al === 'c2pa.actions' || al === 'c2pa.actions.v2') {
          const list = obj(content(b, a))?.actions;
          if (!Array.isArray(list)) continue;
          for (const it of list.slice(0, 100)) {
            const o = obj(it);
            const action = str(o?.action);
            if (!o || !action) continue;
            const params = obj(o.parameters);
            const act: C2paAction = {
              action,
              when: str(o.when),
              softwareAgent: agentName(o.softwareAgent),
              digitalSourceType: str(o.digitalSourceType) ?? str(params?.digitalSourceType),
              description: str(o.description) ?? str(params?.description),
            };
            m.actions.push(act);
          }
        } else if (al.startsWith('c2pa.ingredient')) {
          const o = obj(content(b, a));
          if (!o) continue;
          const ing: C2paIngredient = { title: str(o['dc:title']) ?? str(o.title), format: str(o['dc:format']), relationship: str(o.relationship) };
          m.ingredients.push(ing);
        } else if (al === 'stds.schema-org.CreativeWork' || al === 'stds.schema-org.creativework') {
          const o = obj(content(b, a));
          const authors = o?.author;
          for (const au of Array.isArray(authors) ? authors : authors ? [authors] : []) {
            const n = str(obj(au)?.name) ?? str(au);
            if (n && !m.authors.includes(n)) m.authors.push(n);
          }
        }
      }
    } else if (lab.startsWith('c2pa.claim')) {
      const c = obj(content(b, sub));
      if (!c) continue;
      const info = c.claim_generator_info;
      const first = Array.isArray(info) ? info[0] : info;
      m.generator = agentName(first) ?? str(c.claim_generator);
      m.title = str(c['dc:title']) ?? str(c.title);
      m.format = str(c['dc:format']);
    } else if (lab === 'c2pa.signature') {
      readSignature(b, sub, m);
    }
  }
  return m;
}

/** Parse a C2PA manifest store from JUMBF bytes (starting at the outer box). */
export function parseC2pa(b: Uint8Array): C2pa {
  try {
    const top = boxes(b, 0, b.length).find((x) => x.type === 'jumb');
    if (!top) return { manifests: [], error: 'no_jumbf' };
    const store = parseSuper(b, top);
    if (store.label !== 'c2pa') return { manifests: [], error: 'not_c2pa' };
    const manifests = store.subs.map((s) => readManifest(b, s));
    return { manifests, active: manifests[manifests.length - 1] };
  } catch {
    return { manifests: [], error: 'unreadable' };
  }
}

/** Look for a C2PA manifest store anywhere in a file (fallback for HEIF/AVIF and unknown containers). */
export function findC2paStore(b: Uint8Array): Uint8Array | undefined {
  let from = 0;
  for (let tries = 0; tries < 20; tries++) {
    const i = indexOf(b, 'jumdc2pa', from);
    if (i < 12) return undefined;
    const start = i - 12;
    if (latin1(b, start + 4, start + 8) === 'jumb') {
      const len = u32(b, start);
      if (len > 16 && start + len <= b.length) return b.subarray(start, start + len);
    }
    from = i + 8;
  }
  return undefined;
}

/** Last path segment of an IPTC digital source type URI. */
export function sourceType(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  const m = /digitalsourcetype\/([A-Za-z]+)/i.exec(uri) ?? /^([A-Za-z]+)$/.exec(uri.trim());
  return m ? m[1] : undefined;
}

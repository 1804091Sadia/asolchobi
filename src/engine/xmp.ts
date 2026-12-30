// XMP reader. XMP is XML (RDF); we read it with regular expressions so the
// same code works in the browser, in Node (API) and in tests.

import { clean } from './bytes.ts';
import type { XmpData, XmpHistoryEvent } from './types.ts';

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

function add(props: Record<string, string[]>, k: string, v: string) {
  const val = clean(unescapeXml(v), 4000);
  if (!val) return;
  const list = (props[k] ??= []);
  if (!list.includes(val) && list.length < 50) list.push(val);
}

const ATTR = /([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;

function attrs(tag: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of tag.matchAll(ATTR)) {
    const k = m[1];
    if (k.startsWith('xmlns:') || k.startsWith('xml:') || k.startsWith('rdf:') || k === 'x:xmptk') continue;
    out.push([k, m[3] ?? m[4] ?? '']);
  }
  return out;
}

function historyEvents(xml: string): XmpHistoryEvent[] {
  const block = /<xmpMM:History\b[^>]*>([\s\S]*?)<\/xmpMM:History>/.exec(xml)?.[1];
  if (!block) return [];
  const out: XmpHistoryEvent[] = [];
  for (const m of block.matchAll(/<rdf:li\b([^>]*?)(?:\/>|>([\s\S]*?)<\/rdf:li>)/g)) {
    const ev: Record<string, string> = {};
    for (const [k, v] of attrs(m[1])) ev[k.split(':')[1]] = unescapeXml(v);
    if (m[2]) {
      for (const [k, v] of attrs(m[2])) ev[k.split(':')[1]] = unescapeXml(v);
      for (const e of m[2].matchAll(/<stEvt:(\w+)>([^<]*)<\/stEvt:\1>/g)) ev[e[1]] = unescapeXml(e[2]);
    }
    if (Object.keys(ev).length) out.push({ action: ev.action, agent: ev.softwareAgent, when: ev.when, changed: ev.changed });
    if (out.length >= 200) break;
  }
  return out;
}

/** Parse one or more XMP packets (joined). */
export function parseXmp(raw: string): XmpData | undefined {
  if (!raw || !/<x:xmpmeta|<rdf:RDF/.test(raw)) return undefined;
  const xml = raw.length > 2_000_000 ? raw.slice(0, 2_000_000) : raw;
  const props: Record<string, string[]> = {};

  // 1) attributes on rdf:Description (simple properties)
  for (const m of xml.matchAll(/<rdf:Description\b([^>]*)>/g)) {
    for (const [k, v] of attrs(m[1])) add(props, k, v);
  }
  // 2) simple elements: <ns:Prop>value</ns:Prop>
  for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]+)<\/\1>/g)) {
    if (m[1].startsWith('rdf:') || m[1].startsWith('stEvt:')) continue;
    add(props, m[1], m[2]);
  }
  // 3) containers: <ns:Prop><rdf:Alt|Seq|Bag><rdf:li>v</rdf:li>…
  for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)(?:\s[^>]*)?>\s*<rdf:(Alt|Seq|Bag)\b[^>]*>([\s\S]*?)<\/rdf:\2>\s*<\/\1>/g)) {
    if (m[1] === 'xmpMM:History') continue;
    for (const li of m[3].matchAll(/<rdf:li\b[^>]*>([^<]*)<\/rdf:li>/g)) add(props, m[1], li[1]);
  }
  // 4) resource-style properties written as attributes of a nested element: <ns:Prop rdf:resource="…"/>
  for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)\s+rdf:resource\s*=\s*"([^"]*)"/g)) add(props, m[1], m[2]);

  return { props, history: historyEvents(xml), raw: xml };
}

/** First value of an XMP property, matching any namespace prefix spelling. */
export function xmpGet(x: XmpData | undefined, ...names: string[]): string | undefined {
  if (!x) return undefined;
  for (const n of names) {
    const v = x.props[n];
    if (v?.length) return v[0];
  }
  // prefix-insensitive fallback (e.g. "Iptc4xmpExt:DigitalSourceType" vs "iptcExt:DigitalSourceType")
  const locals = names.map((n) => n.split(':')[1].toLowerCase());
  for (const [k, v] of Object.entries(x.props)) {
    const local = k.split(':')[1]?.toLowerCase();
    if (local && locals.includes(local) && v.length) return v[0];
  }
  return undefined;
}

export function xmpAll(x: XmpData | undefined, local: string): string[] {
  if (!x) return [];
  const l = local.toLowerCase();
  const out: string[] = [];
  for (const [k, v] of Object.entries(x.props)) if (k.split(':')[1]?.toLowerCase() === l) out.push(...v);
  return out;
}

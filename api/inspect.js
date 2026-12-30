import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
// src/engine/bytes.ts
function u16(b, o, le = false) {
	return le ? b[o] | b[o + 1] << 8 : b[o] << 8 | b[o + 1];
}
function u32(b, o, le = false) {
	return le ? (b[o] | b[o + 1] << 8 | b[o + 2] << 16) + b[o + 3] * 16777216 : b[o] * 16777216 + (b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]);
}
function i32(b, o, le = false) {
	const v = u32(b, o, le);
	return v > 0x7fffffff ? v - 4294967296 : v;
}
function latin1(b, start = 0, end = b.length) {
	let s = "";
	const e = Math.min(end, b.length);
	for (let i = start; i < e; i++) s += String.fromCharCode(b[i]);
	return s;
}
const utf8Dec = new TextDecoder("utf-8");
function utf8(b, start = 0, end = b.length) {
	return utf8Dec.decode(b.subarray(start, Math.min(end, b.length)));
}
function utf16(b, le, start = 0, end = b.length) {
	let s = "";
	for (let i = start; i + 1 < Math.min(end, b.length); i += 2) {
		const c = le ? b[i] | b[i + 1] << 8 : b[i] << 8 | b[i + 1];
		if (c === 0) break;
		s += String.fromCharCode(c);
	}
	return s;
}
function bytesOf(s) {
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
	return out;
}
/** Find `pat` (latin-1 string or bytes) in b. */
function indexOf(b, pat, from = 0, to = b.length) {
	const p = typeof pat === "string" ? bytesOf(pat) : pat;
	const end = Math.min(to, b.length) - p.length;
	const first = p[0];
	outer: for (let i = Math.max(0, from); i <= end; i++) {
		if (b[i] !== first) continue;
		for (let j = 1; j < p.length; j++) if (b[i + j] !== p[j]) continue outer;
		return i;
	}
	return -1;
}
function startsWith(b, o, pat) {
	if (o + pat.length > b.length) return false;
	for (let i = 0; i < pat.length; i++) if (b[o + i] !== pat.charCodeAt(i)) return false;
	return true;
}
/** Keep printable text only (for showing strings found in files). */
function clean(s, max = 2e3) {
	let out = "";
	for (const ch of s) {
		const c = ch.codePointAt(0) ?? 0;
		if (c === 9 || c === 10 || c === 13 || c >= 32 && c !== 127) out += ch;
		if (out.length >= max) break;
	}
	return out.replace(/\r\n?/g, "\n").trim();
}
// src/engine/cbor.ts
const MAX_DEPTH = 48;
const MAX_ITEMS = 2e5;
var Reader = class {
	o = 0;
	items = 0;
	b;
	constructor(b) {
		this.b = b;
	}
	byte() {
		if (this.o >= this.b.length) throw new Error("cbor: eof");
		return this.b[this.o++];
	}
	len(info) {
		if (info < 24) return info;
		if (info === 24) return this.byte();
		if (info === 25) return this.byte() << 8 | this.byte();
		if (info === 26) return this.byte() * 16777216 + (this.byte() << 16 | this.byte() << 8 | this.byte());
		if (info === 27) {
			let v = 0;
			for (let i = 0; i < 8; i++) v = v * 256 + this.byte();
			return v;
		}
		if (info === 31) return -1;
		throw new Error("cbor: bad length");
	}
	bytes(n) {
		if (n < 0 || this.o + n > this.b.length) throw new Error("cbor: eof");
		const out = this.b.subarray(this.o, this.o + n);
		this.o += n;
		return out;
	}
	item(depth) {
		if (depth > MAX_DEPTH || ++this.items > MAX_ITEMS) throw new Error("cbor: too deep");
		const ib = this.byte();
		const major = ib >> 5;
		const info = ib & 31;
		switch (major) {
			case 0: return this.len(info);
			case 1: return -1 - this.len(info);
			case 2:
			case 3: {
				const n = this.len(info);
				let data;
				if (n === -1) {
					const parts = [];
					while (this.b[this.o] !== 255) {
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
				return major === 2 ? data : new TextDecoder("utf-8").decode(data);
			}
			case 4: {
				const n = this.len(info);
				const arr = [];
				if (n === -1) {
					while (this.b[this.o] !== 255) arr.push(this.item(depth + 1));
					this.o++;
				} else for (let i = 0; i < n; i++) arr.push(this.item(depth + 1));
				return arr;
			}
			case 5: {
				const n = this.len(info);
				const obj = {};
				const one = () => {
					const k = this.item(depth + 1);
					obj[typeof k === "string" ? k : String(k)] = this.item(depth + 1);
				};
				if (n === -1) {
					while (this.b[this.o] !== 255) one();
					this.o++;
				} else for (let i = 0; i < n; i++) one();
				return obj;
			}
			case 6: return {
				$tag: this.len(info),
				value: this.item(depth + 1)
			};
			default:
				if (info === 20) return false;
				if (info === 21) return true;
				if (info === 22) return null;
				if (info === 23) return void 0;
				if (info === 24) return this.byte();
				if (info === 25) {
					const h = this.byte() << 8 | this.byte();
					const s = h & 32768 ? -1 : 1;
					const e = h >> 10 & 31;
					const f = h & 1023;
					if (e === 0) return s * 2 ** -14 * (f / 1024);
					if (e === 31) return f ? NaN : s * 1e400;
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
				throw new Error("cbor: bad simple");
		}
	}
};
function decodeCbor(b) {
	return new Reader(b).item(0);
}
function isTagged(v) {
	return typeof v === "object" && v !== null && "$tag" in v;
}
// src/engine/der.ts
function tlv(b, o) {
	if (o + 2 > b.length) return void 0;
	const tag = b[o];
	let len = b[o + 1];
	let start = o + 2;
	if (len & 128) {
		const n = len & 127;
		if (n === 0 || n > 4 || start + n > b.length) return void 0;
		len = 0;
		for (let i = 0; i < n; i++) len = len * 256 + b[start + i];
		start += n;
	}
	const end = start + len;
	if (end > b.length) return void 0;
	return {
		tag,
		start,
		end,
		next: end
	};
}
function children(b, t) {
	const out = [];
	let o = t.start;
	while (o < t.end && out.length < 64) {
		const c = tlv(b, o);
		if (!c) break;
		out.push(c);
		o = c.next;
	}
	return out;
}
function str$1(b, t) {
	const raw = b.subarray(t.start, t.end);
	if (t.tag === 30) {
		let s = "";
		for (let i = 0; i + 1 < raw.length; i += 2) s += String.fromCharCode(raw[i] << 8 | raw[i + 1]);
		return s;
	}
	return new TextDecoder("utf-8").decode(raw);
}
const OIDS = {
	"550403": "cn",
	"55040a": "o",
	"55040b": "ou",
	"550406": "c"
};
function hex(b, t) {
	let s = "";
	for (let i = t.start; i < t.end; i++) s += b[i].toString(16).padStart(2, "0");
	return s;
}
function name(b, t) {
	const out = {};
	for (const set of children(b, t)) for (const seq of children(b, set)) {
		const [oid, val] = children(b, seq);
		if (!oid || !val || oid.tag !== 6) continue;
		const key = OIDS[hex(b, oid)];
		if (key && !out[key]) out[key] = str$1(b, val);
	}
	return out;
}
function time(b, t) {
	const s = new TextDecoder().decode(b.subarray(t.start, t.end));
	let m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(s);
	if (t.tag === 23 && m) {
		const yy = +m[1];
		return `${yy < 50 ? 2e3 + yy : 1900 + yy}-${m[2]}-${m[3]}`;
	}
	m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
	return m ? `${m[1]}-${m[2]}-${m[3]}` : void 0;
}
/** Read subject/issuer names and validity from a DER certificate. */
function certInfo(b) {
	const cert = tlv(b, 0);
	if (!cert || cert.tag !== 48) return void 0;
	const [tbs] = children(b, cert);
	if (!tbs || tbs.tag !== 48) return void 0;
	let f = children(b, tbs);
	if (f[0]?.tag === 160) f = f.slice(1);
	const [, , issuer, validity, subject] = f;
	if (!issuer || !subject) return void 0;
	const iss = name(b, issuer);
	const sub = name(b, subject);
	const out = {
		cn: sub.cn,
		o: sub.o,
		issuerCn: iss.cn,
		issuerO: iss.o
	};
	if (validity) {
		const [nb, na] = children(b, validity);
		if (nb) out.notBefore = time(b, nb);
		if (na) out.notAfter = time(b, na);
	}
	return out;
}
/** Find the first GeneralizedTime (e.g. a time-stamp token's genTime). Heuristic. */
function firstGeneralizedTime(b) {
	for (let i = 0; i + 17 < b.length; i++) {
		if (b[i] !== 24) continue;
		const len = b[i + 1];
		if (len < 15 || len > 23) continue;
		const s = new TextDecoder().decode(b.subarray(i + 2, i + 2 + len));
		const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(s);
		if (m && +m[1] >= 2015 && +m[1] <= 2100) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
	}
}
// src/engine/c2pa.ts
function boxes(b, start, end) {
	const out = [];
	let o = start;
	while (o + 8 <= end && out.length < 4e3) {
		let len = u32(b, o);
		const type = latin1(b, o + 4, o + 8);
		let content = o + 8;
		if (len === 1) {
			if (o + 16 > end) break;
			len = u32(b, o + 8) * 4294967296 + u32(b, o + 12);
			content = o + 16;
		} else if (len === 0) len = end - o;
		if (len < content - o || o + len > end) break;
		out.push({
			type,
			start: o,
			content,
			end: o + len
		});
		o += len;
	}
	return out;
}
function parseSuper(b, box, depth = 0) {
	const kids = boxes(b, box.content, box.end);
	let label = "";
	const desc = kids[0];
	if (desc && desc.type === "jumd") {
		if (b[desc.content + 16] & 2) {
			let e = desc.content + 17;
			while (e < desc.end && b[e] !== 0) e++;
			label = utf8(b, desc.content + 17, e);
		}
	}
	const sup = {
		label,
		boxes: [],
		subs: []
	};
	for (const k of kids.slice(desc?.type === "jumd" ? 1 : 0)) if (k.type === "jumb" && depth < 12) sup.subs.push(parseSuper(b, k, depth + 1));
	else sup.boxes.push(k);
	return sup;
}
function content(b, s) {
	for (const box of s.boxes) try {
		if (box.type === "cbor") return decodeCbor(b.subarray(box.content, box.end));
		if (box.type === "json") return JSON.parse(utf8(b, box.content, box.end));
	} catch {
		return;
	}
}
const base = (label) => label.replace(/__\d+$/, "");
const obj = (v) => v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Uint8Array) ? v : void 0;
const str = (v) => typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : void 0;
function agentName(v) {
	if (typeof v === "string") return str(v);
	const o = obj(v);
	if (!o) return void 0;
	const n = str(o.name);
	const ver = str(o.version);
	return n ? ver ? `${n} ${ver}` : n : void 0;
}
const ALGS = {
	"-7": "ES256",
	"-35": "ES384",
	"-36": "ES512",
	"-37": "PS256",
	"-38": "PS384",
	"-39": "PS512",
	"-8": "Ed25519"
};
function readSignature(b, s, m) {
	let v = content(b, s);
	if (isTagged(v)) v = v.value;
	if (!Array.isArray(v) || v.length < 4) return;
	const [prot, unprot] = v;
	let p;
	if (prot instanceof Uint8Array && prot.length) try {
		p = obj(decodeCbor(prot));
	} catch {
		p = void 0;
	}
	const u = obj(unprot);
	const alg = p?.["1"];
	if (typeof alg === "number") m.alg = ALGS[String(alg)] ?? String(alg);
	let chain = p?.["33"] ?? u?.["33"] ?? u?.x5chain;
	if (Array.isArray(chain)) chain = chain[0];
	if (chain instanceof Uint8Array) m.signer = certInfo(chain);
	const tokens = (obj(u?.sigTst2) ?? obj(u?.sigTst))?.tstTokens;
	if (Array.isArray(tokens)) {
		const val = obj(tokens[0])?.val;
		if (val instanceof Uint8Array) m.signedAt = firstGeneralizedTime(val);
	}
}
function readManifest(b, s) {
	const m = {
		label: s.label,
		actions: [],
		ingredients: [],
		authors: [],
		assertions: []
	};
	for (const sub of s.subs) {
		const lab = base(sub.label);
		if (lab === "c2pa.assertions") for (const a of sub.subs) {
			const al = base(a.label);
			m.assertions.push(al);
			if (al === "c2pa.actions" || al === "c2pa.actions.v2") {
				const list = obj(content(b, a))?.actions;
				if (!Array.isArray(list)) continue;
				for (const it of list.slice(0, 100)) {
					const o = obj(it);
					const action = str(o?.action);
					if (!o || !action) continue;
					const params = obj(o.parameters);
					const act = {
						action,
						when: str(o.when),
						softwareAgent: agentName(o.softwareAgent),
						digitalSourceType: str(o.digitalSourceType) ?? str(params?.digitalSourceType),
						description: str(o.description) ?? str(params?.description)
					};
					m.actions.push(act);
				}
			} else if (al.startsWith("c2pa.ingredient")) {
				const o = obj(content(b, a));
				if (!o) continue;
				const ing = {
					title: str(o["dc:title"]) ?? str(o.title),
					format: str(o["dc:format"]),
					relationship: str(o.relationship)
				};
				m.ingredients.push(ing);
			} else if (al === "stds.schema-org.CreativeWork" || al === "stds.schema-org.creativework") {
				const authors = obj(content(b, a))?.author;
				for (const au of Array.isArray(authors) ? authors : authors ? [authors] : []) {
					const n = str(obj(au)?.name) ?? str(au);
					if (n && !m.authors.includes(n)) m.authors.push(n);
				}
			}
		}
		else if (lab.startsWith("c2pa.claim")) {
			const c = obj(content(b, sub));
			if (!c) continue;
			const info = c.claim_generator_info;
			m.generator = agentName(Array.isArray(info) ? info[0] : info) ?? str(c.claim_generator);
			m.title = str(c["dc:title"]) ?? str(c.title);
			m.format = str(c["dc:format"]);
		} else if (lab === "c2pa.signature") readSignature(b, sub, m);
	}
	return m;
}
/** Parse a C2PA manifest store from JUMBF bytes (starting at the outer box). */
function parseC2pa(b) {
	try {
		const top = boxes(b, 0, b.length).find((x) => x.type === "jumb");
		if (!top) return {
			manifests: [],
			error: "no_jumbf"
		};
		const store = parseSuper(b, top);
		if (store.label !== "c2pa") return {
			manifests: [],
			error: "not_c2pa"
		};
		const manifests = store.subs.map((s) => readManifest(b, s));
		return {
			manifests,
			active: manifests[manifests.length - 1]
		};
	} catch {
		return {
			manifests: [],
			error: "unreadable"
		};
	}
}
/** Look for a C2PA manifest store anywhere in a file (fallback for HEIF/AVIF and unknown containers). */
function findC2paStore(b) {
	let from = 0;
	for (let tries = 0; tries < 20; tries++) {
		const i = indexOf(b, "jumdc2pa", from);
		if (i < 12) return void 0;
		const start = i - 12;
		if (latin1(b, start + 4, start + 8) === "jumb") {
			const len = u32(b, start);
			if (len > 16 && start + len <= b.length) return b.subarray(start, start + len);
		}
		from = i + 8;
	}
}
/** Last path segment of an IPTC digital source type URI. */
function sourceType(uri) {
	if (!uri) return void 0;
	const m = /digitalsourcetype\/([A-Za-z]+)/i.exec(uri) ?? /^([A-Za-z]+)$/.exec(uri.trim());
	return m ? m[1] : void 0;
}
// src/engine/filename.ts
const MONTHS = [
	"jan",
	"feb",
	"mar",
	"apr",
	"may",
	"jun",
	"jul",
	"aug",
	"sep",
	"oct",
	"nov",
	"dec"
];
function makeDate(y, mo, d, h, mi, s, extra = {}) {
	if (!(y >= 1990 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return void 0;
	const hasTime = h !== void 0 && h >= 0 && h < 24 && (mi ?? 0) < 60 && (s ?? 0) < 61;
	const pad = (n) => String(n).padStart(2, "0");
	return {
		source: "filename",
		text: `${y}-${pad(mo)}-${pad(d)}${hasTime ? ` ${pad(h)}:${pad(mi ?? 0)}:${pad(s ?? 0)}` : ""}`,
		ms: Date.UTC(y, mo - 1, d, hasTime ? h : 12, hasTime ? mi ?? 0 : 0, hasTime ? s ?? 0 : 0),
		hasTime,
		...extra
	};
}
function fromEpochMs(ms, extra = {}) {
	if (!(ms > Date.UTC(2005, 0, 1) && ms < Date.UTC(2100, 0, 1))) return void 0;
	const t = new Date(ms).toISOString();
	return {
		source: "filename",
		text: `${t.slice(0, 10)} ${t.slice(11, 19)}`,
		ms,
		hasTime: true,
		tz: "UTC",
		...extra
	};
}
const h12 = (h, ap) => ap ? ap.toUpperCase() === "PM" ? h % 12 + 12 : h % 12 : h;
const PACKAGES = {
	"com.facebook.katana": "Facebook",
	"com.facebook.lite": "Facebook Lite",
	"com.facebook.orca": "Messenger",
	"com.whatsapp": "WhatsApp",
	"com.whatsapp.w4b": "WhatsApp Business",
	"com.instagram.android": "Instagram",
	"com.twitter.android": "X (Twitter)",
	"org.telegram.messenger": "Telegram",
	"com.google.android.youtube": "YouTube",
	"com.android.chrome": "Chrome",
	"com.zhiliaoapp.musically": "TikTok",
	"com.ss.android.ugc.trill": "TikTok",
	"com.imo.android.imoim": "imo",
	"com.viber.voip": "Viber",
	"com.google.android.apps.messaging": "Messages",
	"com.snapchat.android": "Snapchat",
	"com.linkedin.android": "LinkedIn",
	"com.reddit.frontpage": "Reddit",
	"com.google.android.gm": "Gmail",
	"com.opera.browser": "Opera",
	"com.UCMobile.intl": "UC Browser"
};
const ai = (app, strength = "medium", date) => ({
	id: "name.ai",
	kind: "ai",
	app,
	strength,
	date
});
const RULES = [
	[/^DALL[·.\-\s]?E[\s_](\d{4})-(\d{2})-(\d{2})[\s_](\d{2})[.\-](\d{2})[.\-](\d{2})/i, (m) => ai("DALL·E", "medium", makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]))],
	[/^ChatGPT Image ([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4}),? (\d{1,2})[_.:](\d{2})[_.:](\d{2}) ?([AP]M)?/i, (m) => ai("ChatGPT", "medium", makeDate(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], h12(+m[4], m[7]), +m[5], +m[6]))],
	[/^ChatGPT Image/i, () => ai("ChatGPT")],
	[/^Gemini_Generated_Image_/i, () => ai("Google Gemini")],
	[/^image_fx_/i, () => ai("Google ImageFX")],
	[/^ComfyUI_\d{4,6}_?\.(png|jpe?g|webp)$/i, () => ai("ComfyUI")],
	[/^\d{5}-\d{6,10}(?:-[^.]*)?\.png$/i, () => ai("Stable Diffusion (AUTOMATIC1111)", "weak")],
	[/^Firefly[\s_]/i, () => ai("Adobe Firefly")],
	[/^Leonardo_(?:Diffusion|Phoenix|Kino|Vision|Anime|Lightning|Creative|Signature|Select)/i, () => ai("Leonardo.Ai")],
	[/^ideogram[\s_-]/i, () => ai("Ideogram")],
	[/^Designer(?: \(\d+\))?\.(png|jpe?g|webp)$/i, () => ai("Microsoft Designer")],
	[/^OIG\d*(?:\.[A-Za-z0-9_-]+)?\.(jpe?g|png)$/i, () => ai("Bing Image Creator")],
	[/^[a-z0-9_.]+_[a-z0-9_]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_\d)?\.(png|webp|jpe?g)$/i, () => ai("Midjourney")],
	[/^craiyon_/i, () => ai("Craiyon")],
	[/^FaceApp_(\d{13})/i, (m) => ({
		id: "name.aiedit",
		kind: "edit",
		app: "FaceApp",
		strength: "medium",
		date: fromEpochMs(+m[1])
	})],
	[/^Remini[_-]?(\d{4})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/i, (m) => ({
		id: "name.aiedit",
		kind: "edit",
		app: "Remini",
		strength: "medium",
		date: m[1] ? makeDate(+m[1], +m[2], +m[3], m[4] ? +m[4] : void 0, +(m[5] ?? 0), +(m[6] ?? 0)) : void 0
	})],
	[/^Picsart_(\d{2})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i, (m) => ({
		id: "name.edit",
		kind: "edit",
		app: "PicsArt",
		strength: "medium",
		date: makeDate(2e3 + +m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^InShot_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({
		id: "name.edit",
		kind: "edit",
		app: "InShot",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^Polish_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({
		id: "name.edit",
		kind: "edit",
		app: "Polish",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^Snapseed/i, () => ({
		id: "name.edit",
		kind: "edit",
		app: "Snapseed",
		strength: "medium"
	})],
	[/^(?:lv_0_|CapCut_)/i, () => ({
		id: "name.edit",
		kind: "edit",
		app: "CapCut",
		strength: "medium"
	})],
	[/^(?:Meitu|MTXX)/i, () => ({
		id: "name.edit",
		kind: "edit",
		app: "Meitu",
		strength: "medium"
	})],
	[/^Untitled design(?: \(\d+\))?\./i, () => ({
		id: "name.design",
		kind: "design",
		app: "Canva",
		strength: "medium"
	})],
	[/^Untitled_Artwork/i, () => ({
		id: "name.design",
		kind: "design",
		app: "Procreate",
		strength: "medium"
	})],
	[/^Screenshot[_ ](\d{4})-?(\d{2})-?(\d{2})[-_ ](?:at )?(\d{2})[.\-_ ]?(\d{2})[.\-_ ]?(\d{2})(?:[-_ ]\d+)?(?:[_-]([A-Za-z][\w.]*))?/i, (m) => {
		const pkg = m[7]?.replace(/\.(png|jpe?g|webp)$/i, "");
		return {
			id: "name.screenshot",
			kind: "screenshot",
			app: pkg ? PACKAGES[pkg] ?? (pkg.includes(".") ? pkg : pkg.replace(/_/g, " ")) : "",
			strength: "medium",
			date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
		};
	}],
	[/^Screen ?Shot (\d{4})-(\d{2})-(\d{2}) at (\d{1,2})\.(\d{2})\.(\d{2})(?: ?([AP]M))?/i, (m) => ({
		id: "name.screenshot",
		kind: "screenshot",
		app: "",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], h12(+m[4], m[7]), +m[5], +m[6])
	})],
	[/^Screenshot from (\d{4})-(\d{2})-(\d{2}) (\d{2})-(\d{2})-(\d{2})/i, (m) => ({
		id: "name.screenshot",
		kind: "screenshot",
		app: "",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^Screenshot(?:[_ (-]|\.|$)/i, () => ({
		id: "name.screenshot",
		kind: "screenshot",
		app: "",
		strength: "medium"
	})],
	[/^IMG-(\d{4})(\d{2})(\d{2})-WA\d+/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "WhatsApp",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3])
	})],
	[/^WhatsApp Image (\d{4})-(\d{2})-(\d{2}) at (\d{1,2})[.:](\d{2})[.:](\d{2})(?: ?([AP]M))?/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "WhatsApp",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], h12(+m[4], m[7]), +m[5], +m[6])
	})],
	[/^FB_IMG_(\d{13})/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "Facebook",
		strength: "medium",
		date: fromEpochMs(+m[1])
	})],
	[/^received_\d{9,}/i, () => ({
		id: "name.chat",
		kind: "origin",
		app: "Messenger",
		strength: "medium"
	})],
	[/^\d{5,}_\d{5,}_\d{5,}_[nobs]\.(jpe?g|png|webp)$/i, () => ({
		id: "name.chat",
		kind: "origin",
		app: "Facebook / Instagram",
		strength: "medium"
	})],
	[/^photo_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "Telegram",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^signal-(\d{4})-(\d{2})-(\d{2})-(\d{2})-?(\d{2})-?(\d{2})/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "Signal",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^viber_image_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i, (m) => ({
		id: "name.chat",
		kind: "origin",
		app: "Viber",
		strength: "medium",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^Snapchat-\d+/i, () => ({
		id: "name.chat",
		kind: "origin",
		app: "Snapchat",
		strength: "medium"
	})],
	[/^PXL_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({
		id: "name.camera",
		kind: "camera",
		app: "Google Pixel",
		strength: "weak",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], { tz: "UTC" })
	})],
	[/^(?:IMG|MVIMG|PANO|BURST\d*)_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({
		id: "name.camera",
		kind: "camera",
		app: "",
		strength: "weak",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:\(\d+\))?(?:_\w+)?\.(jpe?g|heic|png|dng)$/i, (m) => ({
		id: "name.camera",
		kind: "camera",
		app: "Samsung",
		strength: "weak",
		date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
	})],
	[/^IMG_\d{4}(?:\s?\(\d+\))?\.(jpe?g|heic|png|dng)$/i, () => ({
		id: "name.camera",
		kind: "camera",
		app: "",
		strength: "weak"
	})],
	[/^(?:DSC[_F]?|_DSC|DSCN|DSCF|GOPR|DJI_)\d{3,5}\.(jpe?g|arw|nef|raf|dng)$/i, () => ({
		id: "name.camera",
		kind: "camera",
		app: "",
		strength: "weak"
	})],
	[/(?:^|\D)(1[4-9]\d{11})(?:\D|$)/, (m) => ({
		id: "name.time",
		kind: "time",
		app: "",
		strength: "weak",
		date: fromEpochMs(+m[1])
	})]
];
function nameClue(fileName) {
	if (!fileName) return void 0;
	const name = fileName.split(/[\\/]/).pop().trim();
	if (!name) return void 0;
	for (const [re, make] of RULES) {
		const m = re.exec(name);
		if (!m) continue;
		const c = make(m);
		if (c) {
			if (c.date) c.date = {
				...c.date,
				source: "filename",
				detail: c.app || c.kind
			};
			return c;
		}
	}
}
// src/engine/xmp.ts
const ENT = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: "\"",
	apos: "'"
};
function unescapeXml(s) {
	return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
		if (e[0] === "#") {
			const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return Number.isFinite(n) && n > 0 && n < 1114112 ? String.fromCodePoint(n) : "";
		}
		return ENT[e.toLowerCase()] ?? m;
	});
}
function add(props, k, v) {
	const val = clean(unescapeXml(v), 4e3);
	if (!val) return;
	const list = props[k] ??= [];
	if (!list.includes(val) && list.length < 50) list.push(val);
}
const ATTR = /([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
function attrs(tag) {
	const out = [];
	for (const m of tag.matchAll(ATTR)) {
		const k = m[1];
		if (k.startsWith("xmlns:") || k.startsWith("xml:") || k.startsWith("rdf:") || k === "x:xmptk") continue;
		out.push([k, m[3] ?? m[4] ?? ""]);
	}
	return out;
}
function historyEvents(xml) {
	const block = /<xmpMM:History\b[^>]*>([\s\S]*?)<\/xmpMM:History>/.exec(xml)?.[1];
	if (!block) return [];
	const out = [];
	for (const m of block.matchAll(/<rdf:li\b([^>]*?)(?:\/>|>([\s\S]*?)<\/rdf:li>)/g)) {
		const ev = {};
		for (const [k, v] of attrs(m[1])) ev[k.split(":")[1]] = unescapeXml(v);
		if (m[2]) {
			for (const [k, v] of attrs(m[2])) ev[k.split(":")[1]] = unescapeXml(v);
			for (const e of m[2].matchAll(/<stEvt:(\w+)>([^<]*)<\/stEvt:\1>/g)) ev[e[1]] = unescapeXml(e[2]);
		}
		if (Object.keys(ev).length) out.push({
			action: ev.action,
			agent: ev.softwareAgent,
			when: ev.when,
			changed: ev.changed
		});
		if (out.length >= 200) break;
	}
	return out;
}
/** Parse one or more XMP packets (joined). */
function parseXmp(raw) {
	if (!raw || !/<x:xmpmeta|<rdf:RDF/.test(raw)) return void 0;
	const xml = raw.length > 2e6 ? raw.slice(0, 2e6) : raw;
	const props = {};
	for (const m of xml.matchAll(/<rdf:Description\b([^>]*)>/g)) for (const [k, v] of attrs(m[1])) add(props, k, v);
	for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]+)<\/\1>/g)) {
		if (m[1].startsWith("rdf:") || m[1].startsWith("stEvt:")) continue;
		add(props, m[1], m[2]);
	}
	for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)(?:\s[^>]*)?>\s*<rdf:(Alt|Seq|Bag)\b[^>]*>([\s\S]*?)<\/rdf:\2>\s*<\/\1>/g)) {
		if (m[1] === "xmpMM:History") continue;
		for (const li of m[3].matchAll(/<rdf:li\b[^>]*>([^<]*)<\/rdf:li>/g)) add(props, m[1], li[1]);
	}
	for (const m of xml.matchAll(/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)\s+rdf:resource\s*=\s*"([^"]*)"/g)) add(props, m[1], m[2]);
	return {
		props,
		history: historyEvents(xml),
		raw: xml
	};
}
/** First value of an XMP property, matching any namespace prefix spelling. */
function xmpGet(x, ...names) {
	if (!x) return void 0;
	for (const n of names) {
		const v = x.props[n];
		if (v?.length) return v[0];
	}
	const locals = names.map((n) => n.split(":")[1].toLowerCase());
	for (const [k, v] of Object.entries(x.props)) {
		const local = k.split(":")[1]?.toLowerCase();
		if (local && locals.includes(local) && v.length) return v[0];
	}
}
function xmpAll(x, local) {
	if (!x) return [];
	const l = local.toLowerCase();
	const out = [];
	for (const [k, v] of Object.entries(x.props)) if (k.split(":")[1]?.toLowerCase() === l) out.push(...v);
	return out;
}
// src/engine/dates.ts
/** "2019:08:12 10:15:44" (+ optional "+06:00") */
function exifDate(v, source, offset) {
	if (typeof v !== "string") return void 0;
	const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(v.trim());
	if (!m || m[1] === "0000") return void 0;
	const tz = typeof offset === "string" && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : void 0;
	const d = makeDate(+m[1], +m[2], +m[3], m[4] ? +m[4] : void 0, m[5] ? +m[5] : void 0, m[6] ? +m[6] : void 0, { source });
	if (!d) return void 0;
	if (tz) {
		const mins = (tz[0] === "-" ? -1 : 1) * (+tz.slice(1, 3) * 60 + +tz.slice(4, 6));
		return {
			...d,
			tz,
			ms: d.ms - mins * 6e4
		};
	}
	return d;
}
/** ISO 8601 as used by XMP and C2PA: 2024-08-05T10:12:33+06:00, 2024-08-05, 2024-08 */
function isoDate(v, source) {
	if (typeof v !== "string") return void 0;
	const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?/.exec(v.trim());
	if (!m) return void 0;
	const d = makeDate(+m[1], +m[2], m[3] ? +m[3] : 1, m[4] ? +m[4] : void 0, m[5] ? +m[5] : void 0, m[6] ? +m[6] : void 0, { source });
	if (!d) return void 0;
	const z = m[7];
	if (z) {
		if (z === "Z") return {
			...d,
			tz: "UTC"
		};
		const sign = z[0] === "-" ? -1 : 1;
		const digits = z.replace(":", "");
		const mins = sign * (+digits.slice(1, 3) * 60 + +digits.slice(3, 5));
		const tz = `${z[0]}${digits.slice(1, 3)}:${digits.slice(3, 5)}`;
		return {
			...d,
			tz,
			ms: d.ms - mins * 6e4
		};
	}
	return d;
}
/** IPTC-IIM: 20190812 + 101544+0600 */
function iptcDate(date, time, source) {
	if (!date) return void 0;
	const m = /^(\d{4})(\d{2})(\d{2})$/.exec(date.trim());
	if (!m) return void 0;
	const t = time ? /^(\d{2})(\d{2})(\d{2})([+-]\d{4})?/.exec(time.trim()) : null;
	const d = makeDate(+m[1], +m[2], +m[3], t ? +t[1] : void 0, t ? +t[2] : void 0, t ? +t[3] : void 0, { source });
	if (!d || !t?.[4]) return d;
	const z = t[4];
	const mins = (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(3, 5));
	return {
		...d,
		tz: `${z.slice(0, 3)}:${z.slice(3)}`,
		ms: d.ms - mins * 6e4
	};
}
function collectDates(p, c2pa, clue) {
	const out = [];
	const push = (d) => {
		if (d && !out.some((x) => x.source === d.source && x.text === d.text)) out.push(d);
	};
	const t = p.exif?.tags ?? {};
	push(exifDate(t.DateTimeOriginal, "exif-original", t.OffsetTimeOriginal));
	push(exifDate(t.CreateDate, "exif-digitized", t.OffsetTimeDigitized));
	push(exifDate(t.ModifyDate, "exif-modified", t.OffsetTime ?? t.OffsetTimeOriginal));
	if (p.exif?.gps?.time) push(isoDate(p.exif.gps.time, "gps"));
	push(isoDate(xmpGet(p.xmp, "xmp:CreateDate", "exif:DateTimeOriginal"), "xmp-create"));
	push(isoDate(xmpGet(p.xmp, "photoshop:DateCreated"), "photoshop-created"));
	push(isoDate(xmpGet(p.xmp, "xmp:ModifyDate"), "xmp-modify"));
	push(isoDate(xmpGet(p.xmp, "xmp:MetadataDate"), "xmp-metadata"));
	push(iptcDate(p.iptc?.DateCreated?.[0], p.iptc?.TimeCreated?.[0], "iptc-created"));
	if (p.pngTime) push(isoDate(p.pngTime, "png-time"));
	if (p.jpeg?.trailerUtcMs) push(fromEpochMs(p.jpeg.trailerUtcMs, { source: "phone-trailer" }));
	for (const m of c2pa?.manifests ?? []) {
		for (const a of m.actions) if (a.when && (a.action === "c2pa.created" || a.digitalSourceType)) push(isoDate(a.when, "c2pa-action"));
		if (m.signedAt) push({
			...isoDate(m.signedAt, "c2pa-signed"),
			detail: m.signer?.o ?? m.signer?.cn
		});
	}
	if (clue?.date) push(clue.date);
	return out.filter((d) => Number.isFinite(d.ms));
}
const CAPTURE_ORDER = [
	"exif-original",
	"exif-digitized",
	"photoshop-created",
	"xmp-create",
	"iptc-created",
	"c2pa-action",
	"gps",
	"phone-trailer"
];
/** The best guess for when the picture was taken/made. */
function captureDate(dates, clue) {
	for (const s of CAPTURE_ORDER) {
		const d = dates.find((x) => x.source === s);
		if (d) return d;
	}
	if (clue?.date && (clue.kind === "camera" || clue.kind === "ai" || clue.kind === "screenshot")) return clue.date;
}
/** Wall-clock milliseconds (ignores time zones) for comparing dates when one has no zone. */
function wallMs(d) {
	const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?/.exec(d.text);
	if (!m) return d.ms;
	return Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}
/** Difference b - a in ms, using real time when both have a zone, else wall-clock time. */
function diffMs(a, b) {
	return a.tz && b.tz ? b.ms - a.ms : wallMs(b) - wallMs(a);
}
// src/engine/quality.ts
const STD_LUMA = [
	16,
	11,
	10,
	16,
	24,
	40,
	51,
	61,
	12,
	12,
	14,
	19,
	26,
	58,
	60,
	55,
	14,
	13,
	16,
	24,
	40,
	57,
	69,
	56,
	14,
	17,
	22,
	29,
	51,
	87,
	80,
	62,
	18,
	22,
	37,
	56,
	68,
	109,
	103,
	77,
	24,
	35,
	55,
	64,
	81,
	104,
	113,
	92,
	49,
	64,
	78,
	87,
	103,
	121,
	120,
	101,
	72,
	92,
	95,
	98,
	112,
	100,
	103,
	99
];
const STD_CHROMA = [
	17,
	18,
	24,
	47,
	99,
	99,
	99,
	99,
	18,
	21,
	26,
	66,
	99,
	99,
	99,
	99,
	24,
	26,
	56,
	99,
	99,
	99,
	99,
	99,
	47,
	66,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99,
	99
];
function scaled(std, q) {
	const s = q < 50 ? 5e3 / q : 200 - q * 2;
	return std.map((v) => Math.min(255, Math.max(1, Math.floor((v * s + 50) / 100))));
}
const same = (a, b) => a.every((v, i) => v === b[i]);
function jpegQuality(quant) {
	const luma = quant[0];
	if (!luma || luma.length !== 64 || luma.some((v) => v === void 0)) return void 0;
	const chroma = quant[1];
	for (let q = 100; q >= 1; q--) if (same(luma, scaled(STD_LUMA, q)) && (!chroma || same(chroma, scaled(STD_CHROMA, q)))) return {
		q,
		standard: true
	};
	let sum = 0;
	for (let i = 0; i < 64; i++) sum += luma[i] * 100 / STD_LUMA[i];
	const s = sum / 64;
	const q = s <= 100 ? (200 - s) / 2 : 5e3 / s;
	return {
		q: Math.max(1, Math.min(100, Math.round(q))),
		standard: false
	};
}
// src/engine/analyze.ts
const AI_TOOLS = [
	[/firefly/i, "Adobe Firefly"],
	[/dall[·\-\s.]?e/i, "DALL·E"],
	[/\bopenai\b|chatgpt|gpt-?4o|gpt-image|\bsora\b/i, "OpenAI"],
	[/midjourney/i, "Midjourney"],
	[/stable.?diffusion|\bsdxl\b|automatic1111|stability\s?ai|dreamstudio|sd\.next|\bforge\b.*diffusion/i, "Stable Diffusion"],
	[/comfyui/i, "ComfyUI"],
	[/novelai/i, "NovelAI"],
	[/invokeai/i, "InvokeAI"],
	[/fooocus/i, "Fooocus"],
	[/\bimagen\b|imagefx|\bgemini\b|google ai|nano.?banana|whisk/i, "Google AI"],
	[/leonardo\.?ai|leonardo diffusion/i, "Leonardo.Ai"],
	[/ideogram/i, "Ideogram"],
	[/\bflux(\.1)?\b|black forest labs/i, "FLUX"],
	[/runway\s?(ml|gen)/i, "Runway"],
	[/bing image creator|image creator|microsoft designer|\bcopilot\b/i, "Microsoft Designer / Copilot"],
	[/meta ai|imagined with ai|imagine with meta/i, "Meta AI"],
	[/\bgrok\b|\bxai\b/i, "Grok (xAI)"],
	[/recraft/i, "Recraft"],
	[/\bkrea\b/i, "Krea"],
	[/playground\s?(ai|v\d)/i, "Playground"],
	[/nightcafe/i, "NightCafe"],
	[/craiyon/i, "Craiyon"],
	[/draw things/i, "Draw Things"],
	[/diffusionbee/i, "DiffusionBee"],
	[/magic media|dream lab/i, "Canva AI"]
];
const AI_LABEL = /made with (google )?ai|imagined with ai|generated (by|with|using) (an? )?(ai|artificial intelligence)|created (by|with|using) (an? )?(ai|artificial intelligence)|ai[- ]generated|generative ai|edited with (google )?ai|এআই দিয়ে (তৈরি|বানানো)/i;
const EDITORS = [
	[/lightroom/i, "Adobe Lightroom"],
	[/camera raw/i, "Adobe Camera Raw"],
	[/photoshop express/i, "Photoshop Express"],
	[/photoshop/i, "Adobe Photoshop"],
	[/adobe express|adobe spark/i, "Adobe Express"],
	[/illustrator/i, "Adobe Illustrator"],
	[/\bgimp\b/i, "GIMP"],
	[/snapseed/i, "Snapseed"],
	[/picsart/i, "PicsArt"],
	[/\bcanva\b/i, "Canva"],
	[/pixelmator/i, "Pixelmator"],
	[/affinity/i, "Affinity Photo"],
	[/paint\.net/i, "Paint.NET"],
	[/photoscape/i, "PhotoScape"],
	[/fotor/i, "Fotor"],
	[/polarr/i, "Polarr"],
	[/\bvsco\b/i, "VSCO"],
	[/meitu/i, "Meitu"],
	[/beautyplus/i, "BeautyPlus"],
	[/facetune/i, "Facetune"],
	[/photoroom/i, "PhotoRoom"],
	[/capcut/i, "CapCut"],
	[/inshot/i, "InShot"],
	[/luminar/i, "Luminar"],
	[/aurora hdr/i, "Aurora HDR"],
	[/capture one/i, "Capture One"],
	[/darktable/i, "darktable"],
	[/rawtherapee/i, "RawTherapee"],
	[/\bdxo\b/i, "DxO"],
	[/acdsee/i, "ACDSee"],
	[/paintshop|corel/i, "Corel PaintShop"],
	[/krita/i, "Krita"],
	[/procreate/i, "Procreate"],
	[/photopea/i, "Photopea"],
	[/pixlr/i, "Pixlr"],
	[/microsoft photos|windows photo editor|photos legacy/i, "Microsoft Photos"],
	[/^photos \d/i, "Apple Photos"],
	[/picasa/i, "Picasa"]
];
const AI_EDITORS = [
	[/remini/i, "Remini"],
	[/faceapp/i, "FaceApp"],
	[/lensa/i, "Lensa"]
];
const TOOLS = [
	[/imagemagick/i, "ImageMagick"],
	[/graphicsmagick/i, "GraphicsMagick"],
	[/libvips/i, "libvips"],
	[/pillow|\bpil\b/i, "Python Pillow"],
	[/irfanview/i, "IrfanView"],
	[/xnview/i, "XnView"]
];
const AI_EDIT_IDS = /* @__PURE__ */ new Set([
	"ai.c2pa.edit",
	"ai.iptc.edit",
	"ai.app.edit",
	"ai.phone.edit"
]);
const AI_SIZES = /* @__PURE__ */ new Set([
	"1024x1024",
	"1792x1024",
	"1024x1792",
	"1536x1024",
	"1024x1536",
	"1344x768",
	"768x1344",
	"1216x832",
	"832x1216",
	"1152x896",
	"896x1152",
	"512x512",
	"768x768",
	"2048x2048",
	"1456x816",
	"816x1456",
	"1232x928",
	"928x1232",
	"1664x928",
	"928x1664",
	"1248x832",
	"832x1248"
]);
const match = (list, s) => s ? list.find(([re]) => re.test(s))?.[1] : void 0;
const BENIGN_ACTIONS = /* @__PURE__ */ new Set([
	"c2pa.created",
	"c2pa.opened",
	"c2pa.converted",
	"c2pa.transcoded",
	"c2pa.repackaged",
	"c2pa.resized",
	"c2pa.orientation",
	"c2pa.published",
	"c2pa.watermarked",
	"c2pa.edited.metadata",
	"c2pa.managed",
	"c2pa.unknown",
	"c2pa.placed.metadata"
]);
function cut(s, n = 280) {
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
function cameraName(make, model) {
	const mk = typeof make === "string" ? make.trim() : "";
	const md = typeof model === "string" ? model.trim() : "";
	if (!mk && !md) return void 0;
	const nice = mk.length > 2 && mk === mk.toUpperCase() ? mk[0] + mk.slice(1).toLowerCase() : mk ? mk[0].toUpperCase() + mk.slice(1) : "";
	if (!md) return nice;
	if (!nice || md.toLowerCase().startsWith(mk.toLowerCase().split(" ")[0])) return md;
	return `${nice} ${md}`;
}
/** Parse AUTOMATIC1111-style "parameters" text. */
function sdParams(text) {
	const out = {};
	const neg = text.indexOf("\nNegative prompt:");
	const steps = text.search(/\n?Steps: \d+/);
	const promptEnd = neg >= 0 ? neg : steps >= 0 ? steps : text.length;
	out.prompt = text.slice(0, promptEnd).trim();
	if (neg >= 0) out.negative = text.slice(neg + 17, steps > neg ? steps : void 0).trim();
	const tail = steps >= 0 ? text.slice(steps) : "";
	for (const [k, re] of [
		["model", /Model: ([^,\n]+)/],
		["seed", /Seed: (\d+)/],
		["steps", /Steps: (\d+)/],
		["sampler", /Sampler: ([^,\n]+)/],
		["version", /Version: ([^,\n]+)/]
	]) {
		const m = re.exec(tail);
		if (m) out[k] = m[1].trim();
	}
	return out;
}
function comfyInfo(json) {
	try {
		const data = JSON.parse(json);
		let model;
		let prompt;
		for (const node of Object.values(data)) {
			const inp = node?.inputs ?? {};
			if (!model && typeof inp.ckpt_name === "string") model = inp.ckpt_name;
			if (!model && typeof inp.unet_name === "string") model = inp.unet_name;
			if (!prompt && /CLIPTextEncode/i.test(node?.class_type ?? "") && typeof inp.text === "string" && inp.text.trim()) prompt = inp.text.trim();
		}
		return {
			model,
			prompt
		};
	} catch {
		return {};
	}
}
function analyze(p, opts = {}) {
	const now = opts.now ?? Date.now();
	const findings = [];
	const add = (id, kind, strength, params = {}, evidence = []) => {
		if (!findings.some((f) => f.id === id)) findings.push({
			id,
			kind,
			strength,
			params,
			evidence
		});
	};
	const ev = (label, value, quoted = false) => value === void 0 || value === "" ? [] : [{
		label,
		value: String(value),
		quoted
	}];
	const t = p.exif?.tags ?? {};
	const xmp = p.xmp;
	const iptc = p.iptc ?? {};
	const clue = nameClue(opts.fileName);
	let c2pa;
	if (p.c2paBytes) {
		c2pa = parseC2pa(p.c2paBytes);
		if (c2pa.error || !c2pa.active) add("info.c2pa.unreadable", "info", "info");
	}
	const active = c2pa?.active;
	if (active) {
		const signer = active.signer?.o ?? active.signer?.cn ?? "";
		const e = [
			...ev("c2paGenerator", active.generator),
			...ev("c2paSigner", [active.signer?.cn, active.signer?.o].filter((x, i, a) => x && a.indexOf(x) === i).join(" · ")),
			...ev("c2paIssuer", active.signer?.issuerO ?? active.signer?.issuerCn),
			...ev("c2paSigned", active.signedAt?.replace("T", " ").replace("Z", " UTC")),
			...ev("c2paActions", active.actions.map((a) => a.action.replace(/^c2pa\./, "")).join(", ")),
			...ev("c2paIngredients", active.ingredients.map((i) => i.title).filter(Boolean).join(", ")),
			...ev("c2paManifests", c2pa.manifests.length > 1 ? c2pa.manifests.length : void 0)
		];
		add("info.c2pa", "info", "info", {
			generator: active.generator ?? "",
			signer
		}, e);
		let aiTool;
		let aiEditTool;
		let algoTool;
		let capture;
		let screen = false;
		for (const m of c2pa.manifests) for (const a of m.actions) {
			const st = sourceType(a.digitalSourceType);
			const tool = a.softwareAgent ?? m.generator ?? "";
			if (st === "trainedAlgorithmicMedia" && a.action === "c2pa.created") aiTool ??= tool;
			else if (st === "trainedAlgorithmicMedia" || st === "compositeWithTrainedAlgorithmicMedia") aiEditTool ??= tool;
			else if (st === "algorithmicMedia" || st === "compositeSynthetic") algoTool ??= tool;
			else if (st === "digitalCapture" || st === "computationalCapture") capture ??= m.generator ?? tool;
			else if (st === "screenCapture") screen = true;
		}
		if (aiTool !== void 0) add("ai.c2pa", "ai", "strong", { tool: aiTool }, ev("c2paSigner", signer));
		if (aiEditTool !== void 0) add("ai.c2pa.edit", "ai", "strong", { tool: aiEditTool }, ev("c2paSigner", signer));
		if (algoTool !== void 0) add("origin.c2pa.algo", "origin", "medium", { tool: algoTool });
		if (capture !== void 0) add("origin.c2pa.capture", "origin", "info", {
			tool: capture,
			signer
		});
		if (screen) add("origin.screenshot", "origin", "strong", { app: "" }, ev("c2paActions", "screenCapture"));
		const edits = [...new Set(active.actions.map((a) => a.action).filter((a) => !BENIGN_ACTIONS.has(a)))];
		if (edits.length) add("edit.c2pa", "edit", "medium", { actions: edits.map((a) => a.replace(/^c2pa\./, "")).join(", ") });
	}
	if (p.c2paRemote) add("info.c2pa.remote", "info", "info", { url: p.c2paRemote });
	const dst = sourceType(xmpGet(xmp, "Iptc4xmpExt:DigitalSourceType", "iptcExt:DigitalSourceType"));
	if (dst === "trainedAlgorithmicMedia") add("ai.iptc", "ai", "strong", {}, ev("digitalSourceType", dst));
	else if (dst === "compositeWithTrainedAlgorithmicMedia") add("ai.iptc.edit", "ai", "strong", {}, ev("digitalSourceType", dst));
	else if (dst === "algorithmicMedia" || dst === "compositeSynthetic") add("origin.iptc.algo", "origin", "medium", {}, ev("digitalSourceType", dst));
	else if (dst === "screenCapture") add("origin.screenshot", "origin", "strong", { app: "" }, ev("digitalSourceType", dst));
	const txt = p.text;
	const userComment = typeof t.UserComment === "string" ? t.UserComment : "";
	const params = txt.parameters ?? (/Steps: \d+.*Sampler: /s.test(userComment) ? userComment : void 0);
	if (params) {
		let tool = "Stable Diffusion";
		const e = [];
		if (params.trim().startsWith("{")) try {
			const j = JSON.parse(params);
			tool = j.version && String(j.version).includes("Fooocus") ? "Fooocus" : tool;
			e.push(...ev("prompt", typeof j.prompt === "string" ? cut(j.prompt) : void 0, true), ...ev("model", typeof j.base_model === "string" ? j.base_model : void 0));
		} catch {}
		else {
			const s = sdParams(params);
			if (txt.fooocus_scheme || /fooocus/i.test(params)) tool = "Fooocus";
			else if (s.version?.startsWith("f")) tool = "Stable Diffusion (Forge)";
			else if (s.version) tool = "Stable Diffusion (AUTOMATIC1111)";
			e.push(...ev("prompt", s.prompt ? cut(s.prompt) : void 0, true), ...ev("negative", s.negative ? cut(s.negative, 120) : void 0, true));
			e.push(...ev("model", s.model), ...ev("seed", s.seed), ...ev("steps", s.steps), ...ev("sampler", s.sampler));
		}
		add("ai.params", "ai", "strong", { tool }, e);
	} else if (txt.prompt || txt.workflow) {
		const info = comfyInfo(txt.prompt ?? "");
		add("ai.params", "ai", "strong", { tool: "ComfyUI" }, [...ev("prompt", info.prompt ? cut(info.prompt) : void 0, true), ...ev("model", info.model)]);
	} else if (/novelai/i.test(txt.Software ?? "") || /novelai/i.test(txt.Source ?? "")) add("ai.params", "ai", "strong", { tool: "NovelAI" }, [...ev("prompt", txt.Description ? cut(txt.Description) : void 0, true), ...ev("model", txt.Source)]);
	else if (txt.invokeai_metadata || txt["sd-metadata"] || txt.Dream) add("ai.params", "ai", "strong", { tool: "InvokeAI" });
	else if (txt.generation_data) add("ai.params", "ai", "strong", { tool: "AI image generator" });
	const descs = [
		txt.Description,
		txt.Comment,
		xmpGet(xmp, "dc:description"),
		typeof t.ImageDescription === "string" ? t.ImageDescription : void 0,
		...iptc["Caption-Abstract"] ?? []
	].filter((x) => Boolean(x));
	const job = descs.map((d) => /Job ID:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(d)).find(Boolean);
	if (job) add("ai.mj", "ai", "strong", { tool: "Midjourney" }, [...ev("prompt", cut(job.input.slice(0, job.index).trim() || job.input), true), ...ev("jobId", job[1])]);
	const softwareFields = [];
	const pushSw = (where, v) => {
		if (typeof v === "string" && v.trim()) softwareFields.push({
			where,
			value: v.trim()
		});
	};
	pushSw("EXIF Software", t.Software);
	pushSw("XMP CreatorTool", xmpGet(xmp, "xmp:CreatorTool"));
	pushSw("PNG Software", txt.Software);
	for (const s of iptc.OriginatingProgram ?? []) pushSw("IPTC", s);
	for (const h of xmp?.history ?? []) pushSw("XMP history", h.agent);
	for (const m of c2pa?.manifests ?? []) {
		pushSw("C2PA", m.generator);
		for (const a of m.actions) pushSw("C2PA", a.softwareAgent);
	}
	const software = [...new Set(softwareFields.map((s) => s.value))];
	if (!findings.some((f) => f.kind === "ai" && f.strength === "strong" && !AI_EDIT_IDS.has(f.id))) {
		const hit = softwareFields.map((s) => ({
			...s,
			tool: match(AI_TOOLS, s.value)
		})).find((s) => s.tool);
		if (hit) add("ai.software", "ai", "strong", { tool: hit.tool }, ev(hit.where, hit.value, true));
	}
	const label = [
		...xmpAll(xmp, "Credit") ?? [],
		...iptc.Credit ?? [],
		...descs,
		...xmpAll(xmp, "subject"),
		...iptc.Keywords ?? [],
		typeof t.XPKeywords === "string" ? t.XPKeywords : "",
		txt.Title ?? ""
	].filter(Boolean).find((l) => AI_LABEL.test(l));
	if (label && !findings.some((f) => f.id === "ai.iptc" || f.id === "ai.c2pa")) add("ai.label", "ai", "strong", {}, ev("label", cut(label, 160), true));
	const aiEditor = softwareFields.map((s) => match(AI_EDITORS, s.value)).find(Boolean);
	if (aiEditor) add("ai.app.edit", "ai", "medium", { tool: aiEditor });
	const trailer = p.jpeg?.trailerNames ?? [];
	if (trailer.includes("Generative_Edit_Info") || trailer.includes("AI_Generated")) add("ai.phone.edit", "ai", "strong");
	if (trailer.includes("Photo_Editor_Re_Edit_Data") || trailer.includes("PhotoEditor_Re_Edit_Data")) add("edit.phone", "edit", "medium");
	if (trailer.includes("Object_Eraser_Info")) add("edit.eraser", "edit", "medium");
	const editors = [...new Set(softwareFields.map((s) => match(EDITORS, s.value)).filter((x) => Boolean(x)))];
	if (editors.length) add("edit.software", "edit", "medium", { tools: editors.join(", ") }, softwareFields.filter((s) => match(EDITORS, s.value)).slice(0, 4).map((s) => ({
		label: s.where,
		value: s.value,
		quoted: true
	})));
	const tools = [...new Set(softwareFields.map((s) => match(TOOLS, s.value)).filter((x) => Boolean(x)))];
	if (tools.length) add("origin.processed", "origin", "weak", { tools: tools.join(", ") });
	const hist = (xmp?.history ?? []).filter((h) => h.action && h.action !== "created");
	if (hist.length) {
		const agents = [...new Set(hist.map((h) => h.agent).filter((x) => Boolean(x)))];
		add("edit.history", "edit", "medium", {
			count: hist.length,
			tools: agents.join(", ")
		}, hist.slice(-6).map((h) => ({
			label: h.action ?? "",
			value: [
				h.when?.replace("T", " "),
				h.agent,
				h.changed && h.changed !== "/" ? h.changed : ""
			].filter(Boolean).join(" · "),
			quoted: true
		})));
	}
	if (xmpGet(xmp, "crs:Version", "crs:ProcessVersion") || xmpGet(xmp, "crs:HasSettings") === "True") add("edit.crs", "edit", "medium");
	const ancestors = xmpAll(xmp, "DocumentAncestors").length;
	if (ancestors) add("edit.ancestors", "edit", "medium", { n: ancestors });
	const segs = p.jpeg?.segments ?? [];
	if (!editors.length && (segs.includes("Ducky") || segs.includes("PhotoshopThumb"))) add("edit.photoshop", "edit", "weak");
	if (clue) {
		const date = clue.date?.text ?? "";
		if (clue.kind === "ai") add("ai.name", "ai", clue.strength, { tool: clue.app }, ev("fileName", opts.fileName, true));
		else if (clue.id === "name.aiedit") add("ai.app.edit", "ai", "medium", { tool: clue.app }, ev("fileName", opts.fileName, true));
		else if (clue.kind === "edit") add("edit.name", "edit", "medium", { app: clue.app }, ev("fileName", opts.fileName, true));
		else if (clue.kind === "design") add("edit.design", "edit", "medium", { app: clue.app }, ev("fileName", opts.fileName, true));
		else if (clue.kind === "screenshot") add("origin.screenshot", "origin", "medium", { app: clue.app }, [...ev("fileName", opts.fileName, true), ...ev("date", date)]);
		else if (clue.kind === "origin") add("origin.chat", "origin", "medium", { app: clue.app }, ev("fileName", opts.fileName, true));
	}
	if (/^screenshot$/i.test(userComment.trim()) || /^screenshot$/i.test(xmpGet(xmp, "exif:UserComment") ?? "")) add("origin.screenshot", "origin", "strong", { app: "" }, ev("UserComment", "Screenshot"));
	const fbmd = [...iptc.OriginalTransmissionReference ?? [], ...iptc.SpecialInstructions ?? []].find((s) => /^FBMD/.test(s));
	if (fbmd) add("origin.facebook", "origin", "medium", {}, ev("IPTC", cut(fbmd, 60)));
	const camera = cameraName(t.Make, t.Model) ?? cameraName(xmpGet(xmp, "tiff:Make"), xmpGet(xmp, "tiff:Model"));
	if (camera) {
		const e = [
			...ev("camera", camera),
			...ev("lens", typeof t.LensModel === "string" ? t.LensModel : void 0),
			...ev("settings", [
				t.FNumber ? `f/${+(+t.FNumber).toFixed(1)}` : "",
				typeof t.ExposureTime === "number" && t.ExposureTime > 0 ? t.ExposureTime < 1 ? `1/${Math.round(1 / t.ExposureTime)} s` : `${t.ExposureTime} s` : "",
				t.ISO ? `ISO ${t.ISO}` : "",
				typeof t.FocalLength === "number" ? `${+t.FocalLength.toFixed(1)} mm` : ""
			].filter(Boolean).join(" · ")),
			...ev("makerNote", p.exif?.makerNote ? `${p.exif.makerNote.vendor ?? ""} ${Math.round(p.exif.makerNote.size / 1024)} KB`.trim() : void 0)
		];
		add("origin.camera", "origin", "info", { camera }, e);
	}
	if (trailer.includes("MotionPhoto_Data") || trailer.includes("video") || xmpGet(xmp, "GCamera:MotionPhoto", "GCamera:MicroVideo")) add("origin.motion", "origin", "info");
	const cw = typeof t.PixelXDimension === "number" ? t.PixelXDimension : void 0;
	const ch = typeof t.PixelYDimension === "number" ? t.PixelYDimension : void 0;
	if (camera && cw && ch && p.width && p.height && cw > 0 && ch > 0) {
		const swapped = cw === p.height && ch === p.width;
		if (!(cw === p.width && ch === p.height) && !swapped) {
			const a1 = Math.max(cw, ch) / Math.min(cw, ch);
			const a2 = Math.max(p.width, p.height) / Math.min(p.width, p.height);
			if (Math.abs(a1 - a2) / a1 > .02) add("edit.cropped", "edit", "medium", {
				cw,
				ch,
				w: p.width,
				h: p.height
			});
			else if (p.width * p.height < cw * ch) add("edit.resized", "edit", "weak", {
				cw,
				ch,
				w: p.width,
				h: p.height
			});
		}
	}
	const th = opts.pixel?.thumbnail;
	if (th) {
		if (th.status === "different") add("edit.thumbnail", "edit", "strong", { diff: Math.round(th.diff * 100) });
		else if (th.status === "partial") add("edit.thumbpart", "edit", "strong", { diff: Math.round(th.local * 100) });
		else if (th.status === "cropped") add("edit.thumbcrop", "edit", "medium");
	}
	const dates = collectDates(p, c2pa, clue);
	const taken = captureDate(dates, clue);
	const DAY = 864e5;
	let old;
	if (taken) {
		const days = Math.floor((now - taken.ms) / DAY);
		const params = {
			date: taken.text,
			source: taken.source,
			days
		};
		if (taken.ms > now + 2 * DAY) add("date.future", "date", "weak", params);
		else if (days > 30) {
			add("date.old", "date", "medium", params);
			old = {
				text: taken.text,
				days
			};
		} else add("date.taken", "date", "info", params);
	}
	if (clue?.date && clue.kind === "origin") {
		const days = Math.floor((now - clue.date.ms) / DAY);
		add("date.saved", "date", days > 30 ? "medium" : "info", {
			date: clue.date.text,
			app: clue.app,
			days
		});
		if (days > 30 && (!old || days > old.days)) old = {
			text: clue.date.text,
			days
		};
		if (taken && diffMs(taken, clue.date) < -864e5) add("date.conflict", "date", "medium", {
			a: taken.text,
			b: clue.date.text
		});
	}
	const modified = dates.find((d) => d.source === "exif-modified" || d.source === "xmp-modify");
	if (taken && modified && diffMs(taken, modified) > 36e5 && taken.source !== modified.source) {
		const hours = Math.round(diffMs(taken, modified) / 36e5);
		add("edit.later", "edit", software.length || editors.length ? "medium" : "weak", {
			date: modified.text,
			hours
		});
	}
	const gps = p.exif?.gps;
	if (gps) add("privacy.gps", "privacy", "medium", {
		lat: +gps.lat.toFixed(5),
		lon: +gps.lon.toFixed(5)
	});
	const names = [
		t.Artist,
		t.Copyright,
		t.XPAuthor,
		t.CameraOwnerName,
		...xmpAll(xmp, "creator"),
		...iptc["By-line"] ?? [],
		...active?.authors ?? []
	].filter((x) => typeof x === "string" && x.trim().length > 1);
	if (names.length) add("privacy.names", "privacy", "info", { names: [...new Set(names)].slice(0, 4).join(", ") });
	if (t.BodySerialNumber || t.LensSerialNumber) add("privacy.serial", "privacy", "info");
	const quality = p.jpeg ? jpegQuality(p.jpeg.quant) : void 0;
	if (!Boolean(p.exif || p.xmp || p.c2paBytes || Object.keys(iptc).length || Object.keys(txt).length)) add("origin.stripped", "origin", "info");
	if (quality && quality.standard && quality.q <= 90 && !p.exif) add("origin.resaved", "origin", "weak", { q: quality.q });
	if (quality) add("info.quality", "info", "info", {
		q: quality.q,
		standard: quality.standard ? 1 : 0
	});
	if (!camera && !findings.some((f) => f.kind === "ai") && p.width && p.height && AI_SIZES.has(`${p.width}x${p.height}`) && p.format !== "gif") add("ai.size", "ai", "weak", {
		w: p.width,
		h: p.height
	});
	if (p.warnings.includes("damaged")) add("info.damaged", "info", "info");
	const has = (pred) => findings.find(pred);
	const aiStrong = has((f) => f.kind === "ai" && f.strength === "strong" && !AI_EDIT_IDS.has(f.id));
	const aiEditStrong = has((f) => AI_EDIT_IDS.has(f.id) && f.strength === "strong");
	const aiMedium = has((f) => f.kind === "ai" && f.strength === "medium" && !AI_EDIT_IDS.has(f.id));
	const aiEditMedium = has((f) => AI_EDIT_IDS.has(f.id) && f.strength === "medium");
	const editStrong = has((f) => f.kind === "edit" && f.strength === "strong");
	const editMedium = has((f) => f.kind === "edit" && f.strength === "medium");
	const shot = has((f) => f.id === "origin.screenshot");
	const cam = has((f) => f.id === "origin.camera" || f.id === "origin.c2pa.capture");
	const synthetic = has((f) => f.id === "origin.c2pa.algo" || f.id === "origin.iptc.algo");
	const fwd = has((f) => f.id === "origin.chat" || f.id === "origin.facebook");
	const base = {
		location: Boolean(gps),
		credentials: Boolean(active),
		old
	};
	const name = (f) => String(f?.params.tool ?? f?.params.app ?? f?.params.tools ?? "") || void 0;
	let verdict;
	if (aiStrong) verdict = {
		kind: "ai",
		level: "strong",
		name: name(aiStrong),
		...base
	};
	else if (aiEditStrong) verdict = {
		kind: "ai-edit",
		level: "strong",
		name: name(aiEditStrong),
		...base
	};
	else if (aiMedium) verdict = {
		kind: "ai",
		level: "medium",
		name: name(aiMedium),
		...base
	};
	else if (aiEditMedium) verdict = {
		kind: "ai-edit",
		level: "medium",
		name: name(aiEditMedium),
		...base
	};
	else if (synthetic) verdict = {
		kind: "computer",
		level: "strong",
		name: name(synthetic),
		...base
	};
	else if (editStrong) verdict = {
		kind: "edited",
		level: "strong",
		name: name(has((f) => f.id === "edit.software")),
		...base
	};
	else if (editMedium) verdict = {
		kind: "edited",
		level: "medium",
		name: name(has((f) => f.id === "edit.software")) ?? name(editMedium),
		...base
	};
	else if (shot) verdict = {
		kind: "screenshot",
		level: shot.strength === "strong" ? "strong" : "medium",
		name: name(shot),
		...base
	};
	else if (cam) verdict = {
		kind: "camera",
		level: "medium",
		name: camera,
		...base
	};
	else if (fwd) verdict = {
		kind: "forwarded",
		level: "medium",
		name: name(fwd) ?? "Facebook / Instagram",
		...base
	};
	else verdict = {
		kind: "unknown",
		level: "medium",
		...base
	};
	return {
		parsed: p,
		c2pa,
		findings: sortFindings(findings),
		dates: dates.sort((a, b) => a.ms - b.ms),
		verdict,
		camera,
		software,
		quality,
		nameClue: clue,
		fileName: opts.fileName
	};
}
const KIND_ORDER = [
	"ai",
	"edit",
	"date",
	"origin",
	"privacy",
	"info"
];
const STRENGTH_ORDER = [
	"strong",
	"medium",
	"weak",
	"info"
];
function sortFindings(list) {
	return list.sort((a, b) => {
		const s = STRENGTH_ORDER.indexOf(a.strength) - STRENGTH_ORDER.indexOf(b.strength);
		if (a.kind === "privacy" || b.kind === "privacy" || a.kind === "info" || b.kind === "info") {
			const k = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
			if (k) return k;
		}
		return s || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
	});
}
// src/engine/exif.ts
const IFD0 = {
	256: "ImageWidth",
	257: "ImageHeight",
	270: "ImageDescription",
	271: "Make",
	272: "Model",
	274: "Orientation",
	305: "Software",
	306: "ModifyDate",
	315: "Artist",
	316: "HostComputer",
	33432: "Copyright",
	40091: "XPTitle",
	40092: "XPComment",
	40093: "XPAuthor",
	40094: "XPKeywords",
	40095: "XPSubject"
};
const EXIF = {
	33434: "ExposureTime",
	33437: "FNumber",
	34855: "ISO",
	36867: "DateTimeOriginal",
	36868: "CreateDate",
	36880: "OffsetTime",
	36881: "OffsetTimeOriginal",
	36882: "OffsetTimeDigitized",
	37385: "Flash",
	37386: "FocalLength",
	37510: "UserComment",
	37521: "SubSecTimeOriginal",
	40962: "PixelXDimension",
	40963: "PixelYDimension",
	41988: "DigitalZoomRatio",
	41989: "FocalLengthIn35mmFormat",
	41990: "SceneCaptureType",
	42016: "ImageUniqueID",
	42032: "CameraOwnerName",
	42033: "BodySerialNumber",
	42035: "LensMake",
	42036: "LensModel",
	42037: "LensSerialNumber",
	42080: "CompositeImage"
};
const GPS = {
	1: "GPSLatitudeRef",
	2: "GPSLatitude",
	3: "GPSLongitudeRef",
	4: "GPSLongitude",
	5: "GPSAltitudeRef",
	6: "GPSAltitude",
	7: "GPSTimeStamp",
	29: "GPSDateStamp"
};
const SIZES = [
	0,
	1,
	1,
	2,
	4,
	8,
	1,
	1,
	2,
	4,
	8,
	4,
	8
];
const XP = /* @__PURE__ */ new Set([
	40091,
	40092,
	40093,
	40094,
	40095
]);
function readValue(c, tag, type, count, at) {
	const { b, le } = c;
	const size = (SIZES[type] ?? 0) * count;
	if (!size || size > 1 << 20) return void 0;
	const off = size <= 4 ? at : u32(b, at, le);
	if (off + size > b.length) return void 0;
	switch (type) {
		case 2: {
			let s = latin1(b, off, off + count);
			const z = s.indexOf("\0");
			if (z >= 0) s = s.slice(0, z);
			try {
				s = new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(off, off + (z >= 0 ? z : count)));
			} catch {}
			return clean(s);
		}
		case 1:
		case 7:
		case 6: {
			const raw = b.subarray(off, off + count);
			if (XP.has(tag)) return clean(utf16(raw, true));
			if (tag === 37510) return userComment(raw, le);
			return raw;
		}
		case 3:
		case 8: {
			const out = [];
			for (let i = 0; i < count; i++) {
				let v = u16(b, off + i * 2, le);
				if (type === 8 && v > 32767) v -= 65536;
				out.push(v);
			}
			return out.length === 1 ? out[0] : out;
		}
		case 4:
		case 9: {
			const out = [];
			for (let i = 0; i < count; i++) out.push(type === 9 ? i32(b, off + i * 4, le) : u32(b, off + i * 4, le));
			return out.length === 1 ? out[0] : out;
		}
		case 5:
		case 10: {
			const out = [];
			for (let i = 0; i < count; i++) {
				const n = type === 10 ? i32(b, off + i * 8, le) : u32(b, off + i * 8, le);
				const d = type === 10 ? i32(b, off + i * 8 + 4, le) : u32(b, off + i * 8 + 4, le);
				out.push(d ? n / d : 0);
			}
			return out.length === 1 ? out[0] : out;
		}
		default: return;
	}
}
function userComment(raw, le) {
	if (raw.length < 8) return "";
	const head = latin1(raw, 0, 8);
	const body = raw.subarray(8);
	if (head.startsWith("UNICODE")) {
		const be = utf16(body, false);
		const lit = utf16(body, true);
		const score = (s) => [...s].filter((ch) => ch.charCodeAt(0) < 12288).length;
		return clean(score(be) >= score(lit) ? be : lit, 2e4);
	}
	if (head.startsWith("ASCII") || head === "\0\0\0\0\0\0\0\0") try {
		return clean(new TextDecoder("utf-8").decode(body), 2e4);
	} catch {
		return clean(latin1(body), 2e4);
	}
	return clean(latin1(body), 2e4);
}
function readIfd(c, off, names, out, ptrs) {
	const { b, le } = c;
	if (off <= 0 || off + 2 > b.length || c.seen.has(off)) return 0;
	c.seen.add(off);
	const n = u16(b, off, le);
	if (n > 1e3) return 0;
	for (let i = 0; i < n; i++) {
		const e = off + 2 + i * 12;
		if (e + 12 > b.length) break;
		const tag = u16(b, e, le);
		const type = u16(b, e + 2, le);
		const count = u32(b, e + 4, le);
		if (tag === 34665 || tag === 34853 || tag === 513 || tag === 514 || tag === 37500) {
			if (tag === 37500) {
				const size = (SIZES[type] ?? 1) * count;
				ptrs[tag] = size <= 4 ? e + 8 : u32(b, e + 8, le);
				ptrs[65536] = size;
			} else ptrs[tag] = u32(b, e + 8, le);
			continue;
		}
		const name = names[tag];
		if (!name) continue;
		const v = readValue(c, tag, type, count, e + 8);
		if (v === void 0 || v instanceof Uint8Array) continue;
		if (typeof v === "string" && !v) continue;
		out[name] = v;
	}
	const nextAt = off + 2 + n * 12;
	return nextAt + 4 <= b.length ? u32(b, nextAt, le) : 0;
}
const VENDORS = [
	["Apple iOS", "Apple"],
	["Nikon", "Nikon"],
	["OLYMP", "Olympus"],
	["OM SYSTEM", "OM System"],
	["FUJIFILM", "Fujifilm"],
	["Panasonic", "Panasonic"],
	["SONY", "Sony"],
	["LEICA", "Leica"],
	["PENTAX", "Pentax"],
	["SAMSUNG", "Samsung"],
	["HUAWEI", "Huawei"],
	["QVC", "Casio"],
	["Ricoh", "Ricoh"],
	["GoPro", "GoPro"]
];
function dms(v, ref) {
	if (!Array.isArray(v) || v.length < 3) return typeof v === "number" ? v : void 0;
	let d = v[0] + v[1] / 60 + v[2] / 3600;
	if (ref === "S" || ref === "W") d = -d;
	return Number.isFinite(d) ? d : void 0;
}
/** Parse a TIFF/EXIF block. `b` starts at the TIFF header ("II*\0" or "MM\0*"). */
function parseExif(b) {
	if (b.length < 8) return void 0;
	const order = latin1(b, 0, 2);
	if (order !== "II" && order !== "MM") return void 0;
	const le = order === "II";
	if (u16(b, 2, le) !== 42) return void 0;
	const c = {
		b,
		le,
		seen: /* @__PURE__ */ new Set()
	};
	const tags = {};
	const ptrs = {};
	const next = readIfd(c, u32(b, 4, le), IFD0, tags, ptrs);
	if (ptrs[34665]) readIfd(c, ptrs[34665], EXIF, tags, ptrs);
	const gpsTags = {};
	if (ptrs[34853]) readIfd(c, ptrs[34853], GPS, gpsTags, {});
	const out = { tags };
	const thumbPtrs = {};
	if (next) readIfd(c, next, {}, {}, thumbPtrs);
	const tOff = thumbPtrs[513];
	const tLen = thumbPtrs[514];
	if (tOff && tLen && tOff + tLen <= b.length && b[tOff] === 255 && b[tOff + 1] === 216) out.thumbnail = b.slice(tOff, tOff + tLen);
	if (ptrs[37500] && ptrs[65536]) {
		const head = latin1(b, ptrs[37500], ptrs[37500] + 12);
		const vendor = VENDORS.find(([sig]) => head.startsWith(sig))?.[1];
		out.makerNote = {
			size: ptrs[65536],
			vendor
		};
	}
	const lat = dms(gpsTags.GPSLatitude, gpsTags.GPSLatitudeRef);
	const lon = dms(gpsTags.GPSLongitude, gpsTags.GPSLongitudeRef);
	if (lat !== void 0 && lon !== void 0 && !(lat === 0 && lon === 0) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
		const gps = {
			lat,
			lon
		};
		if (typeof gpsTags.GPSAltitude === "number") gps.alt = gpsTags.GPSAltitudeRef === 1 ? -gpsTags.GPSAltitude : gpsTags.GPSAltitude;
		const ds = gpsTags.GPSDateStamp;
		const ts = gpsTags.GPSTimeStamp;
		if (typeof ds === "string" && /^\d{4}:\d{2}:\d{2}$/.test(ds)) {
			const [h, m, s] = Array.isArray(ts) ? ts : [
				0,
				0,
				0
			];
			const pad = (n) => String(Math.floor(n)).padStart(2, "0");
			gps.time = `${ds.replace(/:/g, "-")}T${pad(h)}:${pad(m)}:${pad(s)}Z`;
		}
		out.gps = gps;
	}
	return out;
}
// src/engine/container.ts
const ZIGZAG = [
	0,
	1,
	8,
	16,
	9,
	2,
	3,
	10,
	17,
	24,
	32,
	25,
	18,
	11,
	4,
	5,
	12,
	19,
	26,
	33,
	40,
	48,
	41,
	34,
	27,
	20,
	13,
	6,
	7,
	14,
	21,
	28,
	35,
	42,
	49,
	56,
	57,
	50,
	43,
	36,
	29,
	22,
	15,
	23,
	30,
	37,
	44,
	51,
	58,
	59,
	52,
	45,
	38,
	31,
	39,
	46,
	53,
	60,
	61,
	54,
	47,
	55,
	62,
	63
];
const MIME = {
	jpeg: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
	gif: "image/gif",
	heic: "image/heic",
	avif: "image/avif",
	tiff: "image/tiff",
	bmp: "image/bmp",
	unknown: "application/octet-stream"
};
function detectFormat(b) {
	if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpeg";
	if (startsWith(b, 0, "PNG\r\n\n")) return "png";
	if (startsWith(b, 0, "RIFF") && startsWith(b, 8, "WEBP")) return "webp";
	if (startsWith(b, 0, "GIF8")) return "gif";
	if (startsWith(b, 0, "II*\0") || startsWith(b, 0, "MM\0*")) return "tiff";
	if (startsWith(b, 0, "BM")) return "bmp";
	if (startsWith(b, 4, "ftyp")) {
		const brands = latin1(b, 8, Math.min(b.length, 8 + Math.max(8, u32(b, 0) - 8)));
		if (/avi[fs]/.test(brands)) return "avif";
		if (/hei[cxms]|hev[cx]|mif1|msf1/.test(brands)) return "heic";
	}
	return "unknown";
}
async function inflate(data, cap = 8e6) {
	try {
		const reader = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
		const parts = [];
		let total = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.length;
			if (total > cap) {
				await reader.cancel();
				return;
			}
			parts.push(value);
		}
		const out = new Uint8Array(total);
		let at = 0;
		for (const p of parts) {
			out.set(p, at);
			at += p.length;
		}
		return out;
	} catch {
		return;
	}
}
/** ICC profile description ("sRGB IEC61966-2.1", "Display P3"…). */
function iccDescription(b) {
	if (b.length < 132) return void 0;
	const n = u32(b, 128);
	for (let i = 0; i < Math.min(n, 100); i++) {
		const e = 132 + i * 12;
		if (e + 12 > b.length) break;
		if (latin1(b, e, e + 4) !== "desc") continue;
		const off = u32(b, e + 4);
		const type = latin1(b, off, off + 4);
		if (type === "desc") {
			const len = u32(b, off + 8);
			return clean(latin1(b, off + 12, off + 12 + Math.min(len, 200)).replace(/\0+$/, "")) || void 0;
		}
		if (type === "mluc") {
			if (!u32(b, off + 8)) return void 0;
			const len = u32(b, off + 20);
			const at = off + u32(b, off + 24);
			let s = "";
			for (let j = 0; j + 1 < Math.min(len, 400); j += 2) s += String.fromCharCode(u16(b, at + j));
			return clean(s.replace(/\0+$/, "")) || void 0;
		}
	}
}
const IPTC_NAMES = {
	5: "ObjectName",
	25: "Keywords",
	40: "SpecialInstructions",
	55: "DateCreated",
	60: "TimeCreated",
	62: "DigitalCreationDate",
	63: "DigitalCreationTime",
	65: "OriginatingProgram",
	80: "By-line",
	90: "City",
	101: "Country",
	103: "OriginalTransmissionReference",
	105: "Headline",
	110: "Credit",
	115: "Source",
	116: "CopyrightNotice",
	120: "Caption-Abstract",
	122: "Writer-Editor"
};
function parseIptcIim(b, out) {
	let o = 0;
	while (o + 5 <= b.length) {
		if (b[o] !== 28) {
			o++;
			continue;
		}
		const rec = b[o + 1];
		const ds = b[o + 2];
		let len = u16(b, o + 3);
		let start = o + 5;
		if (len & 32768) {
			const n = len & 32767;
			if (n > 4) break;
			len = 0;
			for (let i = 0; i < n; i++) len = len * 256 + b[start + i];
			start += n;
		}
		if (start + len > b.length) break;
		if (rec === 2 && IPTC_NAMES[ds]) {
			const raw = b.subarray(start, start + len);
			let s;
			try {
				s = new TextDecoder("utf-8", { fatal: true }).decode(raw);
			} catch {
				s = latin1(raw);
			}
			s = clean(s, 4e3);
			if (s) (out[IPTC_NAMES[ds]] ??= []).push(s);
		}
		o = start + len;
	}
}
/** Photoshop image resources (APP13): IPTC-IIM and a few flags. */
function parsePhotoshop(b, p, segs) {
	let o = 0;
	while (o + 12 <= b.length) {
		if (!startsWith(b, o, "8BIM")) break;
		const id = u16(b, o + 4);
		const nameLen = b[o + 6];
		let at = o + 7 + nameLen;
		if ((nameLen + 1) % 2) at++;
		const size = u32(b, at);
		const data = at + 4;
		if (data + size > b.length) break;
		if (id === 1028) {
			p.iptc ??= {};
			parseIptcIim(b.subarray(data, data + size), p.iptc);
		} else if (id === 1036 || id === 1033) segs.push("PhotoshopThumb");
		o = data + size + size % 2;
	}
}
function sampling(comps) {
	if (comps.length !== 3) return comps.length === 1 ? "gray" : void 0;
	const [y, cb] = comps;
	const hr = y.h / cb.h;
	const vr = y.v / cb.v;
	if (hr === 1 && vr === 1) return "4:4:4";
	if (hr === 2 && vr === 1) return "4:2:2";
	if (hr === 2 && vr === 2) return "4:2:0";
	if (hr === 1 && vr === 2) return "4:4:0";
	if (hr === 4 && vr === 1) return "4:1:1";
	return `${y.h}x${y.v},${cb.h}x${cb.v}`;
}
const TRAILER_NAMES = [
	"MotionPhoto_Data",
	"Photo_Editor_Re_Edit_Data",
	"PhotoEditor_Re_Edit_Data",
	"Image_UTC_Data",
	"Original_Path_Hash_Key",
	"Camera_Capture_Mode_Info",
	"Dual_Camera_Info",
	"Color_Display_P3",
	"Single_Take_Data",
	"Burst_Shot_Info",
	"Panorama_Shot_Info",
	"Remaster_Info",
	"Object_Eraser_Info",
	"Generative_Edit_Info",
	"AI_Generated"
];
async function parseJpeg(b, p) {
	const segs = [];
	const quant = [];
	let progressive = false;
	let samp;
	const xmpParts = [];
	const ext = [];
	const icc = [];
	const jumbf = /* @__PURE__ */ new Map();
	let o = 2;
	let eoi = -1;
	let guard = 0;
	while (o + 4 <= b.length && guard++ < 1e4) {
		if (b[o] !== 255) {
			const next = indexOf(b, "ÿ", o);
			if (next < 0) break;
			o = next;
			continue;
		}
		const m = b[o + 1];
		if (m === 255) {
			o++;
			continue;
		}
		if (m === 217) {
			eoi = o;
			break;
		}
		if (m >= 208 && m <= 215 || m === 1 || m === 0) {
			o += 2;
			continue;
		}
		const len = u16(b, o + 2);
		const d = o + 4;
		const end = o + 2 + len;
		if (len < 2 || end > b.length) break;
		if (m === 224) {
			if (startsWith(b, d, "JFIF\0")) segs.push("JFIF");
		} else if (m === 225) {
			if (startsWith(b, d, "Exif\0")) {
				segs.push("Exif");
				p.exif ??= parseExif(b.subarray(d + 6, end));
			} else if (startsWith(b, d, "http://ns.adobe.com/xap/1.0/\0")) {
				segs.push("XMP");
				xmpParts.push(utf8(b, d + 29, end));
			} else if (startsWith(b, d, "http://ns.adobe.com/xmp/extension/\0")) {
				const s = d + 35;
				ext.push({
					off: u32(b, s + 36),
					data: b.subarray(s + 40, end)
				});
			}
		} else if (m === 226) {
			if (startsWith(b, d, "ICC_PROFILE\0")) icc.push({
				seq: b[d + 12],
				data: b.subarray(d + 14, end)
			});
			else if (startsWith(b, d, "MPF\0")) segs.push("MPF");
		} else if (m === 235) {
			if (startsWith(b, d, "JP")) {
				const en = u16(b, d + 2);
				const z = u32(b, d + 4);
				const list = jumbf.get(en) ?? [];
				list.push({
					z,
					data: b.subarray(d + 8, end)
				});
				jumbf.set(en, list);
			}
		} else if (m === 236) {
			if (startsWith(b, d, "Ducky")) segs.push("Ducky");
		} else if (m === 237) {
			if (startsWith(b, d, "Photoshop 3.0\0")) {
				segs.push("Photoshop");
				parsePhotoshop(b.subarray(d + 14, end), p, segs);
			}
		} else if (m === 238) {
			if (startsWith(b, d, "Adobe")) segs.push("Adobe");
		} else if (m === 254) {
			const c = clean(utf8(b, d, end), 4e3);
			if (c) p.comments.push(c);
		} else if (m === 219) {
			let q = d;
			while (q < end) {
				const pq = b[q] >> 4;
				const id = b[q] & 15;
				q++;
				const table = new Array(64);
				for (let i = 0; i < 64; i++) table[ZIGZAG[i]] = pq ? u16(b, q + i * 2) : b[q + i];
				q += pq ? 128 : 64;
				if (id < 4) quant[id] = table;
			}
		} else if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) {
			if (p.height === void 0) {
				p.height = u16(b, d + 1);
				p.width = u16(b, d + 3);
				const n = b[d + 5];
				const comps = [];
				for (let i = 0; i < n; i++) comps.push({
					h: b[d + 7 + i * 3] >> 4,
					v: b[d + 7 + i * 3] & 15
				});
				samp = sampling(comps);
				progressive = m === 194 || m === 198 || m === 202 || m === 206;
			}
		} else if (m === 218) {
			let s = end;
			for (;;) {
				s = indexOf(b, "ÿ", s);
				if (s < 0 || s + 1 >= b.length) {
					s = -1;
					break;
				}
				const n = b[s + 1];
				if (n === 0 || n >= 208 && n <= 215 || n === 255) {
					s += n === 255 ? 1 : 2;
					continue;
				}
				break;
			}
			if (s < 0) break;
			o = s;
			continue;
		}
		o = end;
	}
	if (ext.length) {
		ext.sort((a, c) => a.off - c.off);
		xmpParts.push(ext.map((e) => utf8(e.data)).join(""));
	}
	if (xmpParts.length) p.xmp = parseXmp(xmpParts.join("\n"));
	if (icc.length) {
		icc.sort((a, c) => a.seq - c.seq);
		const total = icc.reduce((n, x) => n + x.data.length, 0);
		const all = new Uint8Array(total);
		let at = 0;
		for (const x of icc) {
			all.set(x.data, at);
			at += x.data.length;
		}
		segs.push("ICC");
		p.icc = iccDescription(all);
	}
	for (const [, parts] of jumbf) {
		parts.sort((a, c) => a.z - c.z);
		const chunks = parts.map((x, i) => i === 0 ? x.data : x.data.subarray(8));
		const total = chunks.reduce((n, c) => n + c.length, 0);
		const all = new Uint8Array(total);
		let at = 0;
		for (const c of chunks) {
			all.set(c, at);
			at += c.length;
		}
		if (indexOf(all, "c2pa", 0, 64) >= 0) {
			segs.push("JUMBF");
			p.c2paBytes = all;
		}
	}
	const info = {
		quant,
		progressive,
		sampling: samp,
		segments: [...new Set(segs)],
		trailer: 0,
		trailerNames: []
	};
	if (eoi > 0 && eoi + 2 < b.length) {
		info.trailer = b.length - (eoi + 2);
		const tail = latin1(b, eoi + 2, Math.min(b.length, eoi + 2 + 8e6));
		for (const n of TRAILER_NAMES) if (tail.includes(n)) info.trailerNames.push(n);
		if (tail.includes("ftypmp4") || tail.includes("ftypisom") || tail.includes("ftypmp42")) info.trailerNames.push("video");
		const utc = /Image_UTC_Data(1[4-9]\d{11})/.exec(tail);
		if (utc) info.trailerUtcMs = +utc[1];
	}
	p.jpeg = info;
}
async function parsePng(b, p) {
	let o = 8;
	let guard = 0;
	while (o + 12 <= b.length && guard++ < 1e5) {
		const len = u32(b, o);
		const type = latin1(b, o + 4, o + 8);
		const d = o + 8;
		const end = d + len;
		if (end + 4 > b.length) break;
		if (type === "IHDR") {
			p.width = u32(b, d);
			p.height = u32(b, d + 4);
		} else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
			const z = indexOf(b, "\0", d, end);
			if (z > d) {
				const key = latin1(b, d, z);
				let text;
				if (type === "tEXt") text = latin1(b, z + 1, end);
				else if (type === "zTXt") {
					const raw = await inflate(b.subarray(z + 2, end));
					text = raw ? latin1(raw) : void 0;
				} else {
					const comp = b[z + 1];
					const lang = indexOf(b, "\0", z + 3, end);
					const tkey = lang >= 0 ? indexOf(b, "\0", lang + 1, end) : -1;
					if (tkey >= 0) {
						const body = b.subarray(tkey + 1, end);
						const raw = comp ? await inflate(body) : body;
						text = raw ? utf8(raw) : void 0;
					}
				}
				if (text !== void 0) {
					if (key === "XML:com.adobe.xmp") p.xmp = parseXmp(text);
					else if (key === "Raw profile type exif" || key === "Raw profile type APP1") {
						const hex = text.replace(/^\s*\w*\s*\d+\s*/, "").replace(/\s+/g, "");
						const bytes = new Uint8Array(hex.length >> 1);
						for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
						const at = indexOf(bytes, "Exif\0\0");
						p.exif ??= parseExif(at >= 0 ? bytes.subarray(at + 6) : bytes);
					} else p.text[key] = clean(text, 2e5);
				}
			}
		} else if (type === "eXIf") {
			const at = startsWith(b, d, "Exif\0\0") ? d + 6 : d;
			p.exif = parseExif(b.subarray(at, end));
		} else if (type === "tIME" && len >= 7) {
			const pad = (n) => String(n).padStart(2, "0");
			p.pngTime = `${u16(b, d)}-${pad(b[d + 2])}-${pad(b[d + 3])}T${pad(b[d + 4])}:${pad(b[d + 5])}:${pad(b[d + 6])}Z`;
		} else if (type === "iCCP") {
			const z = indexOf(b, "\0", d, end);
			if (z > d) {
				const raw = await inflate(b.subarray(z + 2, end));
				p.icc = raw && iccDescription(raw) || latin1(b, d, z);
			}
		} else if (type === "caBX") p.c2paBytes = b.subarray(d, end);
		else if (type === "acTL") p.animated = true;
		else if (type === "IEND") break;
		o = end + 4;
	}
}
function parseWebp(b, p) {
	let o = 12;
	const end = Math.min(b.length, 8 + u32(b, 4, true));
	let guard = 0;
	while (o + 8 <= end && guard++ < 1e4) {
		const type = latin1(b, o, o + 4);
		const len = u32(b, o + 4, true);
		const d = o + 8;
		if (d + len > b.length) break;
		if (type === "VP8X") {
			p.width = 1 + (b[d + 4] | b[d + 5] << 8 | b[d + 6] << 16);
			p.height = 1 + (b[d + 7] | b[d + 8] << 8 | b[d + 9] << 16);
			if (b[d] & 2) p.animated = true;
		} else if (type === "VP8 " && p.width === void 0) {
			p.width = u16(b, d + 6, true) & 16383;
			p.height = u16(b, d + 8, true) & 16383;
		} else if (type === "VP8L" && p.width === void 0) {
			const bits = u32(b, d + 1, true);
			p.width = (bits & 16383) + 1;
			p.height = (bits >> 14 & 16383) + 1;
		} else if (type === "EXIF") {
			const at = startsWith(b, d, "Exif\0\0") ? d + 6 : d;
			p.exif = parseExif(b.subarray(at, d + len));
		} else if (type === "XMP ") p.xmp = parseXmp(utf8(b, d, d + len));
		else if (type === "ICCP") p.icc = iccDescription(b.subarray(d, d + len));
		else if (type === "C2PA") p.c2paBytes = b.subarray(d, d + len);
		o = d + len + len % 2;
	}
}
function parseIsoBmff(b, p) {
	let from = 0;
	let best = 0;
	for (let i = 0; i < 64; i++) {
		const at = indexOf(b, "ispe", from, Math.min(b.length, 2e6));
		if (at < 0) break;
		const w = u32(b, at + 8);
		const h = u32(b, at + 12);
		if (w * h > best && w < 1e5 && h < 1e5) {
			best = w * h;
			p.width = w;
			p.height = h;
		}
		from = at + 4;
	}
	genericScan(b, p);
}
function genericScan(b, p) {
	if (!p.exif) {
		const at = indexOf(b, "Exif\0\0", 0, Math.min(b.length, 16e6));
		if (at >= 0) p.exif = parseExif(b.subarray(at + 6));
	}
	if (!p.xmp) {
		const s = indexOf(b, "<x:xmpmeta", 0, Math.min(b.length, 16e6));
		if (s >= 0) {
			const e = indexOf(b, "</x:xmpmeta>", s);
			if (e > s) p.xmp = parseXmp(utf8(b, s, e + 12));
		}
	}
	if (!p.c2paBytes) p.c2paBytes = findC2paStore(b);
}
/** Parse an image file. Never throws: problems are recorded in `warnings`. */
async function parseImage(input) {
	const b = input;
	const format = detectFormat(b);
	const p = {
		format,
		mime: MIME[format],
		size: b.length,
		text: {},
		comments: [],
		warnings: []
	};
	try {
		if (format === "jpeg") await parseJpeg(b, p);
		else if (format === "png") await parsePng(b, p);
		else if (format === "webp") parseWebp(b, p);
		else if (format === "heic" || format === "avif") parseIsoBmff(b, p);
		else if (format === "tiff") {
			p.exif = parseExif(b);
			const w = p.exif?.tags.ImageWidth;
			const h = p.exif?.tags.ImageHeight;
			if (typeof w === "number" && typeof h === "number") {
				p.width = w;
				p.height = h;
			}
			genericScan(b, p);
		} else if (format === "gif") {
			p.width = u16(b, 6, true);
			p.height = u16(b, 8, true);
			genericScan(b, p);
		} else if (format === "bmp") {
			p.width = Math.abs(u32(b, 18, true) | 0);
			p.height = Math.abs(u32(b, 22, true) | 0);
		} else genericScan(b, p);
		if (format === "jpeg" || format === "png" || format === "webp") {
			if (!p.c2paBytes) p.c2paBytes = findC2paStore(b);
		}
	} catch {
		p.warnings.push("damaged");
	}
	const remote = xmpGet(p.xmp, "dcterms:provenance");
	if (remote && /^https?:\/\//.test(remote)) p.c2paRemote = remote;
	return p;
}
// src/engine/messages.ts
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function num(v, lang) {
	const s = String(v);
	return lang === "bn" ? s.replace(/\d/g, (d) => BN_DIGITS[+d]) : s;
}
function ago(days, lang) {
	const bn = lang === "bn";
	if (days < 1) return bn ? "এক দিনেরও কম" : "less than a day";
	if (days < 60) return bn ? `${num(days, lang)} দিন` : `${days} day${days === 1 ? "" : "s"}`;
	const years = days / 365.25;
	if (years < 2) {
		const m = Math.round(days / 30.44);
		return bn ? `${num(m, lang)} মাস` : `${m} months`;
	}
	const y = Math.floor(years);
	return bn ? `${num(y, lang)} বছর` : `${y} years`;
}
const UNITS = {
	days: {
		en: "days",
		bn: "দিন"
	},
	hours: {
		en: "hours",
		bn: "ঘণ্টা"
	}
};
const DATE_SOURCES = {
	"exif-original": {
		en: "the camera",
		bn: "ক্যামেরা"
	},
	"exif-digitized": {
		en: "the camera (digitized)",
		bn: "ক্যামেরা (ডিজিটাইজড)"
	},
	"exif-modified": {
		en: "the last-saved date",
		bn: "শেষ সেভের তারিখ"
	},
	gps: {
		en: "the GPS clock",
		bn: "জিপিএস ঘড়ি"
	},
	"xmp-create": {
		en: "the XMP creation date",
		bn: "XMP তৈরির তারিখ"
	},
	"xmp-modify": {
		en: "the XMP modify date",
		bn: "XMP পরিবর্তনের তারিখ"
	},
	"xmp-metadata": {
		en: "the XMP metadata date",
		bn: "XMP মেটাডেটার তারিখ"
	},
	"photoshop-created": {
		en: "the Photoshop creation date",
		bn: "ফটোশপের তৈরির তারিখ"
	},
	"iptc-created": {
		en: "the IPTC creation date",
		bn: "IPTC তৈরির তারিখ"
	},
	"png-time": {
		en: "the PNG last-modified time",
		bn: "PNG শেষ পরিবর্তনের সময়"
	},
	"c2pa-action": {
		en: "Content Credentials",
		bn: "কনটেন্ট ক্রেডেনশিয়াল"
	},
	"c2pa-signed": {
		en: "the Content Credentials signature time",
		bn: "কনটেন্ট ক্রেডেনশিয়ালে স্বাক্ষরের সময়"
	},
	filename: {
		en: "the file name",
		bn: "ফাইলের নাম"
	},
	"phone-trailer": {
		en: "the phone camera data",
		bn: "ফোন ক্যামেরার তথ্য"
	},
	history: {
		en: "the edit history",
		bn: "এডিটের ইতিহাস"
	}
};
const LABELS = {
	camera: {
		en: "Camera",
		bn: "ক্যামেরা"
	},
	lens: {
		en: "Lens",
		bn: "লেন্স"
	},
	settings: {
		en: "Settings",
		bn: "সেটিংস"
	},
	makerNote: {
		en: "Maker data",
		bn: "নির্মাতার তথ্য"
	},
	prompt: {
		en: "Prompt",
		bn: "প্রম্পট"
	},
	negative: {
		en: "Negative prompt",
		bn: "নেগেটিভ প্রম্পট"
	},
	model: {
		en: "Model",
		bn: "মডেল"
	},
	seed: {
		en: "Seed",
		bn: "সিড"
	},
	steps: {
		en: "Steps",
		bn: "ধাপ"
	},
	sampler: {
		en: "Sampler",
		bn: "স্যাম্পলার"
	},
	jobId: {
		en: "Job ID",
		bn: "জব আইডি"
	},
	fileName: {
		en: "File name",
		bn: "ফাইলের নাম"
	},
	date: {
		en: "Date",
		bn: "তারিখ"
	},
	label: {
		en: "Label",
		bn: "লেবেল"
	},
	digitalSourceType: {
		en: "Digital source type",
		bn: "ডিজিটাল উৎসের ধরন"
	},
	c2paGenerator: {
		en: "Made with",
		bn: "যা দিয়ে তৈরি"
	},
	c2paSigner: {
		en: "Signed by",
		bn: "স্বাক্ষরকারী"
	},
	c2paIssuer: {
		en: "Certificate from",
		bn: "সার্টিফিকেট দাতা"
	},
	c2paSigned: {
		en: "Signed at",
		bn: "স্বাক্ষরের সময়"
	},
	c2paActions: {
		en: "Actions",
		bn: "কাজগুলো"
	},
	c2paIngredients: {
		en: "Ingredients",
		bn: "উপাদান"
	},
	c2paManifests: {
		en: "Manifests",
		bn: "ম্যানিফেস্ট"
	},
	created: {
		en: "created",
		bn: "তৈরি"
	},
	saved: {
		en: "saved",
		bn: "সেভ"
	},
	converted: {
		en: "converted",
		bn: "রূপান্তর"
	},
	derived: {
		en: "derived",
		bn: "অন্য ফাইল থেকে"
	}
};
function label(key, lang) {
	return LABELS[key]?.[lang] ?? key;
}
const F = {
	"ai.c2pa": {
		t: {
			en: "Content Credentials say AI generated it",
			bn: "কনটেন্ট ক্রেডেনশিয়াল বলছে এটি এআই-তে তৈরি"
		},
		d: {
			en: "The signed C2PA record in the file says the picture was created by generative AI[[ (“{tool}”)]]. You can check the signature on the official verify site.",
			bn: "ফাইলের স্বাক্ষরিত C2PA রেকর্ডে লেখা, ছবিটি জেনারেটিভ এআই দিয়ে তৈরি[[ (“{tool}”)]]। স্বাক্ষরটি অফিসিয়াল যাচাই সাইটে দেখে নিতে পারেন।"
		}
	},
	"ai.c2pa.edit": {
		t: {
			en: "Content Credentials say AI changed part of it",
			bn: "কনটেন্ট ক্রেডেনশিয়াল বলছে এআই দিয়ে কিছু অংশ বদলানো"
		},
		d: {
			en: "The signed C2PA record lists an AI edit, such as generative fill or object removal[[ (“{tool}”)]].",
			bn: "স্বাক্ষরিত C2PA রেকর্ডে এআই এডিটের কথা আছে, যেমন জেনারেটিভ ফিল বা কিছু মুছে ফেলা[[ (“{tool}”)]]।"
		}
	},
	"origin.c2pa.algo": {
		t: {
			en: "Content Credentials say it was computer-generated",
			bn: "কনটেন্ট ক্রেডেনশিয়াল বলছে এটি কম্পিউটারে তৈরি"
		},
		d: {
			en: "Made by software (for example 3D rendering), not by a camera[[ (“{tool}”)]].",
			bn: "ক্যামেরায় তোলা নয়, সফটওয়্যারে তৈরি (যেমন থ্রিডি রেন্ডারিং)[[ (“{tool}”)]]।"
		}
	},
	"ai.iptc": {
		t: {
			en: "Labeled “made with generative AI”",
			bn: "“জেনারেটিভ এআই দিয়ে তৈরি” লেবেল আছে"
		},
		d: {
			en: "The file carries the standard IPTC label for AI-generated pictures (trainedAlgorithmicMedia). Several AI image services add it to the pictures they make.",
			bn: "ফাইলে এআই-তে তৈরি ছবির আন্তর্জাতিক IPTC লেবেল আছে (trainedAlgorithmicMedia)। কয়েকটি এআই ছবি সেবা তাদের বানানো ছবিতে এটি যোগ করে।"
		}
	},
	"ai.iptc.edit": {
		t: {
			en: "Labeled “edited with AI”",
			bn: "“এআই দিয়ে এডিট করা” লেবেল আছে"
		},
		d: {
			en: "The IPTC label says this is a composite that includes AI-generated parts (compositeWithTrainedAlgorithmicMedia).",
			bn: "IPTC লেবেল বলছে এটি একটি মিশ্র ছবি, যাতে এআই-তে তৈরি অংশ আছে (compositeWithTrainedAlgorithmicMedia)।"
		}
	},
	"origin.iptc.algo": {
		t: {
			en: "Labeled “computer-generated”",
			bn: "“কম্পিউটারে তৈরি” লেবেল আছে"
		},
		d: {
			en: "The IPTC label says software made this, not a camera.",
			bn: "IPTC লেবেল বলছে এটি ক্যামেরায় নয়, সফটওয়্যারে তৈরি।"
		}
	},
	"ai.params": {
		t: {
			en: "Contains AI generator settings ({tool})",
			bn: "এআই জেনারেটরের সেটিংস আছে ({tool})"
		},
		d: {
			en: "The prompt and settings used to generate this picture are still in the file. Camera photos never contain these.",
			bn: "ছবিটি বানাতে যে প্রম্পট ও সেটিংস ব্যবহার হয়েছিল, তা ফাইলে রয়ে গেছে। ক্যামেরায় তোলা ছবিতে এগুলো থাকে না।"
		}
	},
	"ai.mj": {
		t: {
			en: "Contains a Midjourney job ID",
			bn: "মিডজার্নির জব আইডি আছে"
		},
		d: {
			en: "Midjourney writes the prompt and a job ID into the pictures it makes.",
			bn: "মিডজার্নি তার বানানো ছবিতে প্রম্পট আর একটি জব আইডি লিখে দেয়।"
		}
	},
	"ai.software": {
		t: {
			en: "Made with an AI tool: {tool}",
			bn: "এআই টুল দিয়ে তৈরি: {tool}"
		},
		d: {
			en: "A software field in the file names an AI image generator.",
			bn: "ফাইলের সফটওয়্যারের ঘরে একটি এআই ছবি জেনারেটরের নাম লেখা আছে।"
		}
	},
	"ai.label": {
		t: {
			en: "Labeled as made with AI",
			bn: "এআই-তে তৈরি বলে লেবেল আছে"
		},
		d: {
			en: "A caption, credit or keyword in the file says the picture was made with AI.",
			bn: "ফাইলের ক্যাপশন, ক্রেডিট বা কিওয়ার্ডে লেখা আছে ছবিটি এআই দিয়ে বানানো।"
		}
	},
	"ai.name": {
		t: {
			en: "The file name matches {tool}",
			bn: "ফাইলের নাম {tool}-এর মতো"
		},
		d: {
			en: "{tool} gives downloaded pictures names like this. Names can be changed, so treat it as a clue.",
			bn: "{tool} ডাউনলোড করা ছবির এমন নাম দেয়। নাম বদলানো যায়, তাই এটি শুধু একটি সূত্র।"
		}
	},
	"ai.app.edit": {
		t: {
			en: "Processed with an AI photo app: {tool}",
			bn: "এআই ফটো অ্যাপে প্রসেস করা: {tool}"
		},
		d: {
			en: "Apps like this redraw faces and details with AI, so the result is not the original photo.",
			bn: "এ ধরনের অ্যাপ এআই দিয়ে মুখ ও খুঁটিনাটি নতুন করে আঁকে, তাই ফলাফলটি মূল ছবি নয়।"
		}
	},
	"ai.phone.edit": {
		t: {
			en: "The phone marked an AI edit",
			bn: "ফোন এআই এডিট চিহ্নিত করেছে"
		},
		d: {
			en: "The phone’s gallery app stored a note that a generative AI edit was applied.",
			bn: "ফোনের গ্যালারি অ্যাপ লিখে রেখেছে যে জেনারেটিভ এআই এডিট করা হয়েছে।"
		}
	},
	"ai.size": {
		t: {
			en: "A typical AI picture size ({w}×{h})",
			bn: "এআই ছবির সাধারণ মাপ ({w}×{h})"
		},
		d: {
			en: "AI generators often make pictures exactly this size. Many other pictures have it too, so this is only a weak hint.",
			bn: "এআই জেনারেটর প্রায়ই ঠিক এই মাপের ছবি বানায়। অন্য অনেক ছবিরও এই মাপ হয়, তাই এটি দুর্বল ইঙ্গিত মাত্র।"
		}
	},
	"edit.thumbnail": {
		t: {
			en: "The hidden preview shows a different picture",
			bn: "লুকানো প্রিভিউতে অন্য ছবি"
		},
		d: {
			en: "Cameras save a small preview inside the file. Here it doesn’t match the photo (difference {diff}%): the photo was probably changed and the old preview left behind. Compare them below.",
			bn: "ক্যামেরা ফাইলের ভেতরে একটি ছোট প্রিভিউ রাখে। এখানে সেটি ছবির সাথে মেলে না (পার্থক্য {diff}%): সম্ভবত ছবি বদলানো হয়েছে আর পুরনো প্রিভিউ রয়ে গেছে। নিচে মিলিয়ে দেখুন।"
		}
	},
	"edit.thumbpart": {
		t: {
			en: "Part of the hidden preview is different",
			bn: "লুকানো প্রিভিউর একটি অংশ আলাদা"
		},
		d: {
			en: "Most of the photo matches its saved preview, but one area doesn’t (difference {diff}%). Something may have been added or removed there. Compare below.",
			bn: "ছবির বেশিরভাগ অংশ প্রিভিউর সাথে মেলে, কিন্তু একটি জায়গা মেলে না (পার্থক্য {diff}%)। সেখানে কিছু যোগ বা মোছা হয়ে থাকতে পারে। নিচে মিলিয়ে দেখুন।"
		}
	},
	"edit.thumbcrop": {
		t: {
			en: "The hidden preview has a different shape",
			bn: "লুকানো প্রিভিউর আকার আলাদা"
		},
		d: {
			en: "The saved preview shows a wider or taller scene than the photo: it was probably cropped.",
			bn: "প্রিভিউতে ছবির চেয়ে চওড়া বা লম্বা দৃশ্য: ছবিটি সম্ভবত ক্রপ করা।"
		}
	},
	"edit.software": {
		t: {
			en: "Saved with editing software: {tools}",
			bn: "এডিটিং সফটওয়্যারে সেভ করা: {tools}"
		},
		d: {
			en: "The file was opened and saved in an editor. That may be harmless (brightness, size) or not.",
			bn: "ফাইলটি কোনো এডিটরে খুলে সেভ করা হয়েছে। এটা নিরীহ হতে পারে (আলো, মাপ), আবার না-ও হতে পারে।"
		}
	},
	"edit.history": {
		t: {
			en: "Edit history: {count} steps",
			bn: "এডিটের ইতিহাস: {count}টি ধাপ"
		},
		d: {
			en: "The file recorded its own editing steps[[ in {tools}]].",
			bn: "ফাইলটি নিজের এডিটের ধাপগুলো লিখে রেখেছে[[ ({tools})]]।"
		}
	},
	"edit.crs": {
		t: {
			en: "Has photo-editing settings (Lightroom / Camera Raw)",
			bn: "ফটো এডিটের সেটিংস আছে (লাইটরুম / ক্যামেরা র)"
		},
		d: {
			en: "Adobe’s raw editor stored its adjustments (exposure, colour and so on) in the file.",
			bn: "অ্যাডোবির র এডিটর ফাইলে তার পরিবর্তনগুলো (আলো, রং ইত্যাদি) লিখে রেখেছে।"
		}
	},
	"edit.ancestors": {
		t: {
			en: "Built from {n} other files",
			bn: "আরও {n}টি ফাইল মিলিয়ে তৈরি"
		},
		d: {
			en: "Photoshop recorded other documents that were pasted or placed into this one: a sign of a composite picture.",
			bn: "ফটোশপ লিখে রেখেছে এতে অন্য ফাইল বসানো বা পেস্ট করা হয়েছে — মিশ্র ছবির লক্ষণ।"
		}
	},
	"edit.c2pa": {
		t: {
			en: "Content Credentials list edits: {actions}",
			bn: "কনটেন্ট ক্রেডেনশিয়ালে এডিটের তালিকা: {actions}"
		},
		d: {
			en: "The signed record says these changes were made.",
			bn: "স্বাক্ষরিত রেকর্ড বলছে এই পরিবর্তনগুলো করা হয়েছে।"
		}
	},
	"edit.later": {
		t: {
			en: "Saved again {gap} after it was taken",
			bn: "তোলার {gap} পরে আবার সেভ করা"
		},
		d: {
			en: "The file was saved again on {date}. Re-saving often means editing, but phones and backup apps also do it.",
			bn: "{date} তারিখে ফাইলটি আবার সেভ করা হয়েছে। আবার সেভ করা মানে প্রায়ই এডিট, তবে ফোন বা ব্যাকআপ অ্যাপও এমন করে।"
		}
	},
	"edit.cropped": {
		t: {
			en: "Cropped after it was taken",
			bn: "তোলার পরে ক্রপ করা"
		},
		d: {
			en: "The camera recorded {cw}×{ch} pixels, but the picture is {w}×{h}, with a different shape.",
			bn: "ক্যামেরা লিখেছিল {cw}×{ch} পিক্সেল, কিন্তু ছবিটি {w}×{h} — আকারও আলাদা।"
		}
	},
	"edit.resized": {
		t: {
			en: "Made smaller after it was taken",
			bn: "তোলার পরে ছোট করা"
		},
		d: {
			en: "The camera recorded {cw}×{ch} pixels; the picture is now {w}×{h}. Apps often do this when sharing.",
			bn: "ক্যামেরা লিখেছিল {cw}×{ch} পিক্সেল; এখন ছবিটি {w}×{h}। শেয়ার করার সময় অ্যাপগুলো প্রায়ই এমন করে।"
		}
	},
	"edit.phone": {
		t: {
			en: "Edited in the phone’s gallery",
			bn: "ফোনের গ্যালারিতে এডিট করা"
		},
		d: {
			en: "The phone stored data for undoing an edit made in its gallery app.",
			bn: "ফোনের গ্যালারি অ্যাপে করা এডিট ফিরিয়ে আনার তথ্য ফাইলে রয়ে গেছে।"
		}
	},
	"edit.eraser": {
		t: {
			en: "Something was erased from the photo",
			bn: "ছবি থেকে কিছু মুছে ফেলা হয়েছে"
		},
		d: {
			en: "The phone stored data from its object-eraser tool.",
			bn: "ফোনের অবজেক্ট ইরেজার টুলের তথ্য ফাইলে আছে।"
		}
	},
	"edit.name": {
		t: {
			en: "The file name points to an editing app: {app}",
			bn: "ফাইলের নাম একটি এডিটিং অ্যাপ নির্দেশ করে: {app}"
		},
		d: {
			en: "{app} names the pictures it saves like this.",
			bn: "{app} তার সেভ করা ছবির এমন নাম দেয়।"
		}
	},
	"edit.design": {
		t: {
			en: "Looks like a design made in {app}",
			bn: "{app}-এ বানানো ডিজাইনের মতো"
		},
		d: {
			en: "This is {app}’s default name for exported designs. Text and pictures in it may have been put together by hand.",
			bn: "এটি {app}-এর এক্সপোর্ট করা ডিজাইনের সাধারণ নাম। এতে লেখা ও ছবি জুড়ে দেওয়া হয়ে থাকতে পারে।"
		}
	},
	"edit.photoshop": {
		t: {
			en: "Saved with Photoshop",
			bn: "ফটোশপে সেভ করা"
		},
		d: {
			en: "The file has blocks that Photoshop adds when saving.",
			bn: "ফাইলে এমন অংশ আছে যা ফটোশপ সেভ করার সময় যোগ করে।"
		}
	},
	"date.taken": {
		t: {
			en: "Taken on {date}",
			bn: "তোলা হয়েছে {date}"
		},
		d: {
			en: "According to {source}.",
			bn: "সূত্র: {source}।"
		}
	},
	"date.old": {
		t: {
			en: "This picture is {ago} old",
			bn: "ছবিটি {ago} পুরনো"
		},
		d: {
			en: "According to {source}, it dates from {date}. If it’s being shared as something that happened today, be careful: old photos are often reused with new stories.",
			bn: "{source} অনুযায়ী তারিখ {date}। আজকের ঘটনা বলে শেয়ার হলে সাবধান: পুরনো ছবি প্রায়ই নতুন গল্পে চালানো হয়।"
		}
	},
	"date.saved": {
		t: {
			en: "Saved from {app} on {date}",
			bn: "{date} তারিখে {app} থেকে সেভ করা"
		},
		d: {
			en: "The file name holds the date it was saved.",
			bn: "ফাইলের নামে সেভ করার তারিখ আছে।"
		}
	},
	"date.saved.old": {
		t: {
			en: "Saved from {app} on {date}, {ago} ago",
			bn: "{date} তারিখে {app} থেকে সেভ করা, {ago} আগে"
		},
		d: {
			en: "So the picture already existed {ago} ago. If it’s being shared as new, be careful.",
			bn: "মানে ছবিটি {ago} আগেও ছিল। নতুন বলে শেয়ার হলে সাবধান।"
		}
	},
	"date.conflict": {
		t: {
			en: "The dates don’t agree",
			bn: "তারিখগুলো মিলছে না"
		},
		d: {
			en: "The picture is dated {a}, but the file name says it was saved on {b}, which is earlier. One of them is wrong or was changed.",
			bn: "ছবির তারিখ {a}, কিন্তু ফাইলের নাম বলছে সেভ হয়েছে {b} — যা আগের। কোনো একটি ভুল বা বদলানো।"
		}
	},
	"date.future": {
		t: {
			en: "Dated in the future ({date})",
			bn: "ভবিষ্যতের তারিখ ({date})"
		},
		d: {
			en: "The device clock was probably wrong, or the date was edited.",
			bn: "সম্ভবত যন্ত্রের ঘড়ি ভুল ছিল, বা তারিখ বদলানো হয়েছে।"
		}
	},
	"origin.camera": {
		t: {
			en: "Camera: {camera}",
			bn: "ক্যামেরা: {camera}"
		},
		d: {
			en: "The file has the camera’s details. Apps and fakers can copy or write these, so they support, but don’t prove, that this is an original photo.",
			bn: "ফাইলে ক্যামেরার তথ্য আছে। অ্যাপ বা প্রতারকও এগুলো কপি করতে বা লিখতে পারে, তাই এটি মূল ছবি হওয়ার পক্ষে সূত্র, প্রমাণ নয়।"
		}
	},
	"origin.c2pa.capture": {
		t: {
			en: "Content Credentials say a camera took it",
			bn: "কনটেন্ট ক্রেডেনশিয়াল বলছে ক্যামেরায় তোলা"
		},
		d: {
			en: "The signed record says this was captured by a camera[[ ({tool})]]. Verify the signature on the official site.",
			bn: "স্বাক্ষরিত রেকর্ড বলছে এটি ক্যামেরায় তোলা[[ ({tool})]]। অফিসিয়াল সাইটে স্বাক্ষর যাচাই করুন।"
		}
	},
	"origin.screenshot": {
		t: {
			en: "A screenshot[[ of {app}]]",
			bn: "স্ক্রিনশট[[ ({app})]]"
		},
		d: {
			en: "Someone captured their screen. The original post, its date and its author are not in the file: look for them.",
			bn: "কেউ নিজের স্ক্রিনের ছবি তুলেছে। মূল পোস্ট, তার তারিখ ও লেখকের তথ্য ফাইলে নেই — সেগুলো খুঁজে দেখুন।"
		}
	},
	"origin.facebook": {
		t: {
			en: "Downloaded from Facebook or Instagram",
			bn: "ফেসবুক বা ইনস্টাগ্রাম থেকে ডাউনলোড করা"
		},
		d: {
			en: "These sites add a special code (FBMD) to the images they serve, and remove the original camera details.",
			bn: "এই সাইটগুলো তাদের ছবিতে একটি বিশেষ কোড (FBMD) যোগ করে এবং মূল ক্যামেরার তথ্য মুছে দেয়।"
		}
	},
	"origin.chat": {
		t: {
			en: "Came through {app}",
			bn: "{app} হয়ে এসেছে"
		},
		d: {
			en: "This is how {app} names saved pictures. Chat apps remove camera details and compress photos.",
			bn: "{app} সেভ করা ছবির ঠিক এমন নাম দেয়। চ্যাট অ্যাপ ক্যামেরার তথ্য মুছে ছবি ছোট করে দেয়।"
		}
	},
	"origin.stripped": {
		t: {
			en: "No metadata at all",
			bn: "কোনো মেটাডেটা নেই"
		},
		d: {
			en: "No camera, date, software or AI details. Social media and chat apps remove them, so this is common and proves nothing either way.",
			bn: "ক্যামেরা, তারিখ, সফটওয়্যার বা এআই — কোনো তথ্যই নেই। সোশ্যাল মিডিয়া ও চ্যাট অ্যাপ এগুলো মুছে দেয়, তাই এটা সাধারণ; এতে কিছুই প্রমাণ হয় না।"
		}
	},
	"origin.resaved": {
		t: {
			en: "Re-compressed (quality ≈ {q})",
			bn: "আবার কমপ্রেস করা (মান ≈ {q})"
		},
		d: {
			en: "Saved by a standard encoder at medium quality, with no camera data: typical of photos passed through apps and websites.",
			bn: "সাধারণ এনকোডারে মাঝারি মানে সেভ করা, ক্যামেরার তথ্য নেই — অ্যাপ ও ওয়েবসাইট ঘুরে আসা ছবিতে এমন হয়।"
		}
	},
	"origin.motion": {
		t: {
			en: "A motion photo from a phone camera",
			bn: "ফোন ক্যামেরার মোশন ফটো"
		},
		d: {
			en: "The file still carries the short video phones record with the photo. Editing apps usually remove it.",
			bn: "ফোন ছবির সাথে যে ছোট ভিডিও রাখে, তা ফাইলে এখনও আছে। এডিটিং অ্যাপ সাধারণত এটি মুছে দেয়।"
		}
	},
	"origin.processed": {
		t: {
			en: "Processed by software: {tools}",
			bn: "সফটওয়্যারে প্রসেস করা: {tools}"
		},
		d: {
			en: "Websites often use these tools to resize pictures.",
			bn: "ওয়েবসাইটগুলো প্রায়ই ছবি ছোট করতে এগুলো ব্যবহার করে।"
		}
	},
	"privacy.gps": {
		t: {
			en: "The exact location is inside",
			bn: "সঠিক লোকেশন ফাইলে আছে"
		},
		d: {
			en: "GPS {lat}, {lon}. Anyone you send this original file to can see where it was taken. Use “Remove details” before sharing.",
			bn: "জিপিএস {lat}, {lon}। যাকে এই মূল ফাইল পাঠাবেন, সে-ই দেখতে পারবে ছবিটি কোথায় তোলা। শেয়ারের আগে “তথ্য মুছুন” ব্যবহার করুন।"
		}
	},
	"privacy.names": {
		t: {
			en: "Names inside: {names}",
			bn: "ভেতরে নাম আছে: {names}"
		},
		d: {
			en: "Author or owner names are stored in the file.",
			bn: "লেখক বা মালিকের নাম ফাইলে লেখা আছে।"
		}
	},
	"privacy.serial": {
		t: {
			en: "Camera serial number inside",
			bn: "ক্যামেরার সিরিয়াল নম্বর আছে"
		},
		d: {
			en: "It can link this photo to other photos from the same camera.",
			bn: "এটি একই ক্যামেরার অন্য ছবির সাথে এই ছবিকে যুক্ত করতে পারে।"
		}
	},
	"info.c2pa": {
		t: {
			en: "Has Content Credentials (C2PA)",
			bn: "কনটেন্ট ক্রেডেনশিয়াল (C2PA) আছে"
		},
		d: {
			en: "A signed record of who made the file and how[[, signed by {signer}]]. AsolChobi reads it but does not check the signature: do that on contentcredentials.org/verify.",
			bn: "ফাইলটি কে, কীভাবে বানিয়েছে তার স্বাক্ষরিত রেকর্ড[[, স্বাক্ষর করেছে {signer}]]। আসল ছবি এটি পড়ে, কিন্তু স্বাক্ষর যাচাই করে না: সেটি contentcredentials.org/verify-এ করুন।"
		}
	},
	"info.c2pa.unreadable": {
		t: {
			en: "Content Credentials found, but unreadable",
			bn: "কনটেন্ট ক্রেডেনশিয়াল আছে, কিন্তু পড়া গেল না"
		},
		d: {
			en: "Try the official verify site.",
			bn: "অফিসিয়াল যাচাই সাইটে চেষ্টা করুন।"
		}
	},
	"info.c2pa.remote": {
		t: {
			en: "Links to Content Credentials stored online",
			bn: "অনলাইনে রাখা কনটেন্ট ক্রেডেনশিয়ালের লিংক আছে"
		},
		d: {
			en: "{url}",
			bn: "{url}"
		}
	},
	"info.quality": {
		t: {
			en: "JPEG quality ≈ {q}",
			bn: "JPEG মান ≈ {q}"
		},
		d: {
			en: "{tables}",
			bn: "{tables}"
		}
	},
	"info.damaged": {
		t: {
			en: "The file looks damaged",
			bn: "ফাইলটি ক্ষতিগ্রস্ত মনে হচ্ছে"
		},
		d: {
			en: "Some parts could not be read.",
			bn: "কিছু অংশ পড়া যায়নি।"
		}
	}
};
function fill(tpl, params) {
	const sub = (s) => s.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? "");
	return sub(tpl.replace(/\[\[([\s\S]*?)\]\]/g, (_, inner) => {
		return [...inner.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).every((k) => params[k]) ? inner : "";
	}));
}
function prettyDate(text, lang) {
	const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(text);
	if (!m) return num(text, lang);
	const month = (lang === "bn" ? [
		"জানুয়ারি",
		"ফেব্রুয়ারি",
		"মার্চ",
		"এপ্রিল",
		"মে",
		"জুন",
		"জুলাই",
		"আগস্ট",
		"সেপ্টেম্বর",
		"অক্টোবর",
		"নভেম্বর",
		"ডিসেম্বর"
	] : [
		"Jan",
		"Feb",
		"Mar",
		"Apr",
		"May",
		"Jun",
		"Jul",
		"Aug",
		"Sep",
		"Oct",
		"Nov",
		"Dec"
	])[+m[2] - 1];
	const day = num(+m[3], lang);
	const time = m[4] ? `, ${num(`${m[4]}:${m[5]}`, lang)}` : "";
	return `${day} ${month} ${num(m[1], lang)}${time}`;
}
function describe(f, lang) {
	const msg = F[f.id === "date.saved" && f.strength === "medium" ? "date.saved.old" : f.id];
	if (!msg) return {
		title: f.id,
		detail: ""
	};
	const p = {};
	for (const [k, v] of Object.entries(f.params)) p[k] = typeof v === "number" ? num(v, lang) : v;
	if (typeof f.params.date === "string") p.date = prettyDate(f.params.date, lang);
	if (typeof f.params.a === "string") p.a = prettyDate(f.params.a, lang);
	if (typeof f.params.b === "string") p.b = prettyDate(f.params.b, lang);
	if (typeof f.params.days === "number") p.ago = ago(f.params.days, lang);
	if (typeof f.params.source === "string") p.source = DATE_SOURCES[f.params.source]?.[lang] ?? f.params.source;
	if (typeof f.params.hours === "number") {
		const h = f.params.hours;
		p.gap = h < 48 ? `${num(h, lang)} ${UNITS.hours[lang]}` : ago(Math.round(h / 24), lang);
	}
	if (f.id === "info.quality") p.tables = f.params.standard === 1 ? lang === "bn" ? "সাধারণ এনকোডারের টেবিল (বেশিরভাগ অ্যাপ ও ওয়েবসাইট এটি ব্যবহার করে)।" : "Standard encoder tables (used by most apps and websites)." : lang === "bn" ? "নিজস্ব টেবিল (ক্যামেরা ও কিছু এডিটরে এমন হয়)।" : "Custom tables (typical of cameras and some editors).";
	return {
		title: fill(msg.t[lang], p),
		detail: fill(msg.d[lang], p)
	};
}
const V = {
	"ai.strong": {
		t: {
			en: "The file says AI made this picture",
			bn: "ফাইলের তথ্য বলছে ছবিটি এআই দিয়ে বানানো"
		},
		d: {
			en: "The maker is recorded in the file[[: {name}]]. A real camera photo would not say this.",
			bn: "নির্মাতার নাম ফাইলে লেখা আছে[[: {name}]]। ক্যামেরায় তোলা আসল ছবিতে এমন লেখা থাকে না।"
		}
	},
	"ai.medium": {
		t: {
			en: "Signs this picture was made with AI",
			bn: "ছবিটি এআই দিয়ে বানানোর লক্ষণ আছে"
		},
		d: {
			en: "Clue[[: {name}]]. Names and labels can be changed, so check further before you trust or share it.",
			bn: "সূত্র[[: {name}]]। নাম বা লেবেল বদলানো যায়, তাই বিশ্বাস বা শেয়ারের আগে আরও যাচাই করুন।"
		}
	},
	"ai-edit.strong": {
		t: {
			en: "Part of this picture was changed with AI",
			bn: "ছবির কিছু অংশ এআই দিয়ে বদলানো হয়েছে"
		},
		d: {
			en: "The file records an AI edit[[ ({name})]]. Things in it may not have been there.",
			bn: "ফাইলে এআই এডিটের রেকর্ড আছে[[ ({name})]]। ছবির কিছু জিনিস হয়তো আসলে ছিলই না।"
		}
	},
	"ai-edit.medium": {
		t: {
			en: "Signs this photo was changed with an AI app",
			bn: "ছবিটি এআই অ্যাপ দিয়ে বদলানোর লক্ষণ আছে"
		},
		d: {
			en: "Clue[[: {name}]]. Faces and details may have been redrawn.",
			bn: "সূত্র[[: {name}]]। মুখ বা খুঁটিনাটি নতুন করে আঁকা হয়ে থাকতে পারে।"
		}
	},
	"edited.strong": {
		t: {
			en: "This photo was changed after it was taken",
			bn: "তোলার পরে ছবিটি বদলানো হয়েছে"
		},
		d: {
			en: "The file contains proof of a change. See the details below, and look for the original.",
			bn: "ফাইলে পরিবর্তনের প্রমাণ আছে। নিচের বিস্তারিত দেখুন, আর মূল ছবিটি খুঁজুন।"
		}
	},
	"edited.medium": {
		t: {
			en: "Signs this photo was edited or re-saved",
			bn: "ছবিটি এডিট বা নতুন করে সেভ করার চিহ্ন আছে"
		},
		d: {
			en: "Editing can be harmless (brightness, crop), or not[[. Software: {name}]]. Compare with the original if you can.",
			bn: "এডিট নিরীহও হতে পারে (আলো, ক্রপ), আবার না-ও হতে পারে[[। সফটওয়্যার: {name}]]। পারলে মূল ছবির সাথে মিলিয়ে দেখুন।"
		}
	},
	"computer.strong": {
		t: {
			en: "The file says software made this picture, not a camera",
			bn: "ফাইলের তথ্য বলছে ছবিটি ক্যামেরায় নয়, সফটওয়্যারে তৈরি"
		},
		d: {
			en: "It is labeled computer-generated (for example a 3D render)[[: {name}]]. It is not a photo of a real scene.",
			bn: "এতে কম্পিউটারে তৈরি লেবেল আছে (যেমন থ্রিডি রেন্ডার)[[: {name}]]। এটি কোনো বাস্তব দৃশ্যের ছবি নয়।"
		}
	},
	"screenshot.strong": {
		t: {
			en: "This is a screenshot",
			bn: "এটি একটি স্ক্রিনশট"
		},
		d: {
			en: "A screenshot hides where the picture first came from. Find the original post.",
			bn: "স্ক্রিনশটে ছবির আসল উৎস হারিয়ে যায়। মূল পোস্টটি খুঁজে দেখুন।"
		}
	},
	"screenshot.medium": {
		t: {
			en: "This looks like a screenshot[[ of {name}]]",
			bn: "এটি একটি স্ক্রিনশট বলে মনে হচ্ছে[[ ({name})]]"
		},
		d: {
			en: "A screenshot hides where the picture first came from. Find the original post.",
			bn: "স্ক্রিনশটে ছবির আসল উৎস হারিয়ে যায়। মূল পোস্টটি খুঁজে দেখুন।"
		}
	},
	"camera.medium": {
		t: {
			en: "Camera details found, no signs of editing in the file",
			bn: "ক্যামেরার তথ্য আছে, ফাইলে এডিটের চিহ্ন নেই"
		},
		d: {
			en: "Details can be faked, and they can’t show whether a scene was staged. If it matters, search where else it appears.",
			bn: "এসব তথ্য নকল করা যায়, আর দৃশ্যটা সাজানো কিনা তা-ও বলতে পারে না। জরুরি হলে ছবিটি আর কোথায় আছে খুঁজুন।"
		}
	},
	"forwarded.medium": {
		t: {
			en: "Came through {name}; original details removed",
			bn: "{name} হয়ে এসেছে; মূল তথ্য মুছে গেছে"
		},
		d: {
			en: "Apps strip camera details when sharing. That’s normal: it doesn’t mean fake or real. Search where else it appears.",
			bn: "শেয়ার করার সময় অ্যাপগুলো ক্যামেরার তথ্য মুছে দেয়। এটা স্বাভাবিক — এতে আসল বা নকল কিছুই প্রমাণ হয় না। ছবিটি আর কোথায় আছে খুঁজে দেখুন।"
		}
	},
	"unknown.medium": {
		t: {
			en: "No history left in this file",
			bn: "এই ফাইলে কোনো ইতিহাস নেই"
		},
		d: {
			en: "Normal for photos from Facebook, WhatsApp or X. It doesn’t mean fake or real. Search where else it appears.",
			bn: "ফেসবুক, হোয়াটসঅ্যাপ বা এক্স থেকে আসা ছবিতে এটা স্বাভাবিক। এতে আসল বা নকল কিছুই প্রমাণ হয় না। ছবিটি আর কোথায় আছে খুঁজে দেখুন।"
		}
	}
};
function describeVerdict(v, lang) {
	const key = `${v.kind}.${v.level}`;
	const msg = V[key] ?? V[`${v.kind}.medium`] ?? V["unknown.medium"];
	const p = { name: v.name ?? "" };
	return {
		title: fill(msg.t[lang], p),
		detail: fill(msg.d[lang], p)
	};
}
// src/engine/index.ts
const MAX_BYTES = 41943040;
/** Read an image file and report what it says about itself. */
async function inspect(bytes, opts = {}) {
	return analyze(await parseImage(bytes.length > 41943040 ? bytes.subarray(0, MAX_BYTES) : bytes), opts);
}
// server/net.ts
const UA = "Mozilla/5.0 (compatible; AsolChobiBot/1.0; +https://asolchobi.vercel.app)";
var Refused = class extends Error {};
function privateIp(ip) {
	if (net.isIPv4(ip)) {
		const [a, b] = ip.split(".").map(Number);
		return a === 0 || a === 10 || a === 127 || a >= 224 || a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0) || a === 198 && (b === 18 || b === 19);
	}
	if (net.isIPv6(ip)) {
		const x = ip.toLowerCase();
		if (x === "::" || x === "::1") return true;
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
		if (mapped) return privateIp(mapped[1]);
		return /^(fc|fd|fe[89ab]|ff|64:ff9b:|2001:db8|2002:)/.test(x);
	}
	return true;
}
function guardedLookup(hostname, options, cb) {
	dns.lookup(hostname, {
		...options,
		all: true
	}, (err, addrs) => {
		if (err) return cb(err, "");
		const list = addrs;
		if (!list.length || list.some((a) => privateIp(a.address))) return cb(new Refused("blocked_address"), "");
		if (options.all) cb(null, list);
		else cb(null, list[0].address, list[0].family);
	});
}
function checkUrl(raw, base) {
	let u;
	try {
		u = new URL(raw, base);
	} catch {
		throw new Refused("bad_url");
	}
	if (u.protocol !== "http:" && u.protocol !== "https:") throw new Refused("bad_url");
	if (u.username || u.password) throw new Refused("bad_url");
	if (u.port && u.port !== "80" && u.port !== "443") throw new Refused("blocked_port");
	const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
	if (!host || host === "localhost" || /\.(local|localhost|internal|home|lan|corp|intranet)$/.test(host)) throw new Refused("blocked_address");
	if (net.isIP(host) && privateIp(host)) throw new Refused("blocked_address");
	return u;
}
function once(u, accept, max) {
	return new Promise((resolve, reject) => {
		const req = (u.protocol === "https:" ? https : http).get(u, {
			lookup: guardedLookup,
			timeout: 9e3,
			headers: {
				"user-agent": UA,
				accept,
				"accept-language": "en,bn;q=0.8",
				"accept-encoding": "gzip, deflate, br"
			}
		}, (res) => {
			const status = res.statusCode ?? 0;
			if (status >= 300 && status < 400 && res.headers.location) {
				res.resume();
				resolve({ redirect: res.headers.location });
				return;
			}
			const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
			const stream = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
			const chunks = [];
			let size = 0;
			let truncated = false;
			stream.on("data", (c) => {
				if (truncated) return;
				size += c.length;
				if (size > max) {
					truncated = true;
					chunks.push(c.subarray(0, c.length - (size - max)));
					req.destroy();
					resolve({
						status,
						type: String(res.headers["content-type"] ?? ""),
						body: Buffer.concat(chunks),
						url: u,
						truncated
					});
					return;
				}
				chunks.push(c);
			});
			stream.on("end", () => resolve({
				status,
				type: String(res.headers["content-type"] ?? ""),
				body: Buffer.concat(chunks),
				url: u,
				truncated
			}));
			stream.on("error", (e) => truncated ? void 0 : reject(e));
		});
		req.on("timeout", () => req.destroy(new Refused("timeout")));
		req.on("error", reject);
	});
}
async function get(start, accept, max) {
	let u = start;
	for (let hop = 0; hop <= 4; hop++) {
		const r = await once(u, accept, max);
		if ("redirect" in r) {
			u = checkUrl(r.redirect, u);
			continue;
		}
		return r;
	}
	throw new Refused("too_many_redirects");
}
const IMG_ACCEPT = "image/avif,image/webp,image/apng,image/*,text/html;q=0.8,*/*;q=0.5";
function isImage(buf, type) {
	if (/^image\//i.test(type)) return true;
	const h = buf.subarray(0, 12).toString("latin1");
	return h.startsWith("ÿØÿ") || h.startsWith("PNG") || h.startsWith("RIFF") && h.slice(8, 12) === "WEBP" || h.startsWith("GIF8") || h.slice(4, 8) === "ftyp";
}
/** Find the main picture of a web page: og:image, twitter:image, image_src, then the first big <img>. */
function pageImage(html, base) {
	const head = html.slice(0, 4e5);
	const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
	const attr = (tag, name) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
	for (const key of [
		"og:image:secure_url",
		"og:image",
		"og:image:url",
		"twitter:image",
		"twitter:image:src"
	]) {
		const tag = metas.find((t) => (attr(t, "property") ?? attr(t, "name"))?.toLowerCase() === key);
		const c = tag && attr(tag, "content");
		if (c) try {
			return checkUrl(c.replace(/&amp;/g, "&"), base);
		} catch {}
	}
	const link = /<link\b[^>]*rel\s*=\s*["']image_src["'][^>]*>/i.exec(head)?.[0];
	const href = link && attr(link, "href");
	if (href) try {
		return checkUrl(href.replace(/&amp;/g, "&"), base);
	} catch {}
	for (const m of head.matchAll(/<img\b[^>]*>/gi)) {
		const src = attr(m[0], "src");
		if (!src || src.startsWith("data:") || /\.svg(\?|$)/i.test(src) || /logo|icon|sprite|avatar|pixel/i.test(src)) continue;
		const w = Number(attr(m[0], "width") ?? 0);
		if (w && w < 200) continue;
		try {
			return checkUrl(src.replace(/&amp;/g, "&"), base);
		} catch {}
	}
}
function nameFrom(u) {
	return decodeURIComponent(u.pathname.split("/").pop() ?? "").replace(/[^\w.\-() ·]/g, "_").slice(0, 120) || "image";
}
/** Fetch an image, or the main image of a web page. */
async function fetchImage(raw, max) {
	const first = await get(checkUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`), IMG_ACCEPT, max);
	if (first.status >= 400) throw new Refused(`upstream_${first.status}`);
	if (isImage(first.body, first.type)) {
		if (first.truncated) throw new Refused("image_too_large");
		return {
			body: first.body,
			type: first.type.split(";")[0] || "application/octet-stream",
			imageUrl: first.url.href,
			name: nameFrom(first.url)
		};
	}
	if (!/html|xml/i.test(first.type) && first.type) throw new Refused("unsupported_type");
	const img = pageImage(first.body.toString("utf8"), first.url);
	if (!img) throw new Refused("no_image");
	const got = await get(img, IMG_ACCEPT, max);
	if (got.status >= 400) throw new Refused(`upstream_${got.status}`);
	if (!isImage(got.body, got.type)) throw new Refused("no_image");
	if (got.truncated) throw new Refused("image_too_large");
	return {
		body: got.body,
		type: got.type.split(";")[0] || "application/octet-stream",
		imageUrl: got.url.href,
		pageUrl: first.url.href,
		name: nameFrom(got.url)
	};
}
const hits = /* @__PURE__ */ new Map();
function limited(req, perMinute) {
	const ip = String(req.headers["x-forwarded-for"] ?? req.socket?.remoteAddress ?? "").split(",")[0].trim();
	const now = Date.now();
	const list = (hits.get(ip) ?? []).filter((t) => now - t < 6e4);
	list.push(now);
	hits.set(ip, list);
	if (hits.size > 5e3) hits.clear();
	return list.length > perMinute;
}
function errorCode(e) {
	if (e instanceof Refused) return {
		code: e.message,
		status: e.message.startsWith("upstream_") ? 502 : e.message === "image_too_large" ? 413 : 400
	};
	const c = e?.code;
	if (c === "ENOTFOUND" || c === "EAI_AGAIN") return {
		code: "not_found",
		status: 502
	};
	return {
		code: "fetch_failed",
		status: 502
	};
}
async function jsonBody(req) {
	let body = req.body;
	if (typeof body === "string") try {
		body = JSON.parse(body);
	} catch {
		body = {};
	}
	return body && typeof body === "object" ? body : {};
}
async function rawBody(req, max) {
	const chunks = [];
	let size = 0;
	if (req[Symbol.asyncIterator]) try {
		for await (const c of req) {
			size += c.length;
			if (size > max) return "too_large";
			chunks.push(Buffer.from(c));
		}
	} catch {}
	if (size === 0) {
		const b = req.body;
		if (Buffer.isBuffer(b)) return b.length > max ? "too_large" : b;
		if (b instanceof Uint8Array) return b.length > max ? "too_large" : Buffer.from(b);
	}
	return Buffer.concat(chunks);
}
// server/inspect.ts
const MAX = 44e5;
const USAGE = {
	name: "AsolChobi API",
	about: "Check what an image file says about itself: AI labels (C2PA, IPTC), generator settings, editing software, dates, camera and location.",
	usage: ["POST /api/inspect?lang=en&name=photo.jpg  (body: raw image bytes, Content-Type: image/*, max 4 MB)", "POST /api/inspect  {\"url\": \"https://example.com/photo.jpg\", \"lang\": \"bn\"}"],
	docs: "https://asolchobi.vercel.app/?tab=api",
	source: "https://github.com/1804091Sadia/asolchobi"
};
function toJson(r, lang) {
	const v = describeVerdict(r.verdict, lang);
	const p = r.parsed;
	return {
		format: p.format,
		mime: p.mime,
		width: p.width ?? null,
		height: p.height ?? null,
		size: p.size,
		fileName: r.fileName ?? null,
		verdict: {
			...r.verdict,
			title: v.title,
			detail: v.detail
		},
		findings: r.findings.map((f) => {
			const d = describe(f, lang);
			return {
				id: f.id,
				kind: f.kind,
				strength: f.strength,
				title: d.title,
				detail: d.detail,
				evidence: f.evidence.map((e) => ({
					label: label(e.label, lang),
					value: e.value
				}))
			};
		}),
		dates: r.dates.map((d) => ({
			source: d.source,
			sourceLabel: DATE_SOURCES[d.source][lang],
			text: d.text,
			tz: d.tz ?? null
		})),
		camera: r.camera ?? null,
		software: r.software,
		jpegQuality: r.quality ?? null,
		gps: p.exif?.gps ?? null,
		contentCredentials: r.c2pa ? {
			verified: false,
			note: "Read, not verified. Verify at https://contentcredentials.org/verify",
			manifests: r.c2pa.manifests.map((m) => ({
				label: m.label,
				generator: m.generator ?? null,
				title: m.title ?? null,
				actions: m.actions,
				ingredients: m.ingredients,
				signer: m.signer ?? null,
				signedAt: m.signedAt ?? null
			}))
		} : null,
		notes: ["Metadata can be removed or faked: no AI label does not mean a photo is real.", "Thumbnail comparison and the error-level heat map run only in the app."]
	};
}
async function handler(req, res) {
	res.setHeader("Access-Control-Allow-Origin", "*");
	res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
	res.setHeader("Access-Control-Allow-Headers", "content-type");
	res.setHeader("Cache-Control", "no-store");
	if (req.method === "OPTIONS") return res.status(204).end();
	if (req.method === "GET") return res.status(200).json(USAGE);
	if (req.method !== "POST") return res.status(405).json({ error: "method" });
	if (limited(req, 30)) return res.status(429).json({ error: "rate_limited" });
	const q = new URL(req.url ?? "/", "http://x").searchParams;
	const type = String(req.headers["content-type"] ?? "").toLowerCase();
	let lang = q.get("lang") === "bn" ? "bn" : "en";
	let name = q.get("name") ?? void 0;
	let bytes;
	try {
		if (type.includes("application/json")) {
			const body = await jsonBody(req);
			if (body.lang === "bn") lang = "bn";
			const url = typeof body.url === "string" ? body.url.trim() : "";
			if (!url) return res.status(400).json({ error: "missing_url_or_image" });
			const f = await fetchImage(url, MAX);
			bytes = f.body;
			name ??= f.name;
		} else {
			const raw = await rawBody(req, MAX);
			if (raw === "too_large") return res.status(413).json({ error: "image_too_large" });
			bytes = raw;
		}
	} catch (e) {
		const { code, status } = errorCode(e);
		return res.status(status).json({ error: code });
	}
	if (!bytes.length) return res.status(400).json({ error: "missing_url_or_image" });
	const report = await inspect(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), { fileName: name });
	if (report.parsed.format === "unknown") return res.status(415).json({ error: "not_an_image" });
	return res.status(200).json(toJson(report, lang));
}
export { handler as default };

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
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
// server/fetch.ts
const MAX = 43e5;
const ORIGINS = [
	/^https:\/\/asolchobi\.vercel\.app$/,
	/^https:\/\/asolchobi-[\w-]+\.vercel\.app$/,
	/^https?:\/\/localhost(:\d+)?$/,
	/^capacitor:\/\/localhost$/
];
async function handler(req, res) {
	const origin = String(req.headers.origin ?? "");
	const allowed = ORIGINS.some((r) => r.test(origin));
	res.setHeader("Vary", "Origin");
	if (allowed) res.setHeader("Access-Control-Allow-Origin", origin);
	if (origin && !allowed) return res.status(403).json({ error: "origin" });
	res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
	res.setHeader("Access-Control-Allow-Headers", "content-type");
	res.setHeader("Access-Control-Expose-Headers", "X-Image-Url, X-Page-Url, X-File-Name");
	res.setHeader("Cache-Control", "no-store");
	if (req.method === "OPTIONS") return res.status(204).end();
	if (req.method !== "POST") return res.status(405).json({ error: "method" });
	if (limited(req, 20)) return res.status(429).json({ error: "rate_limited" });
	const body = await jsonBody(req);
	const raw = typeof body.url === "string" ? body.url.trim() : "";
	if (!raw || raw.length > 4096) return res.status(400).json({ error: "bad_url" });
	try {
		const f = await fetchImage(raw, MAX);
		res.setHeader("Content-Type", f.type);
		res.setHeader("X-Image-Url", encodeURI(f.imageUrl));
		if (f.pageUrl) res.setHeader("X-Page-Url", encodeURI(f.pageUrl));
		res.setHeader("X-File-Name", encodeURIComponent(f.name));
		res.setHeader("Content-Disposition", "inline");
		res.setHeader("X-Content-Type-Options", "nosniff");
		res.status(200);
		return res.end(f.body);
	} catch (e) {
		const { code, status } = errorCode(e);
		return res.status(status).json({ error: code });
	}
}
export { handler as default };

// Brand Reader: fetch a site's homepage HTML and the CSS it links, return theme color, brand CSS variables,
// header/nav and button colors, the logo (as a data URI) and a suggested Navigation/Buttons pair.
// Same rules as the brand-reader skill's Python script. No dependencies; Node 18+.
import dns from "node:dns/promises";
import net from "node:net";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 BrandReader/1.0";
const MAX_HTML = 2_000_000, MAX_CSS = 1_500_000, MAX_IMG = 150_000, MAX_SHEETS = 8, TIMEOUT = 8000;

/* ---------- safe fetching: public http(s) only, size and time caps ---------- */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  return s === "::1" || s === "::" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80") || s.startsWith("::ffff:") && privateIp(s.slice(7));
}
async function assertPublic(u) {
  const url = new URL(u);
  if (!/^https?:$/.test(url.protocol)) throw new Error("only http(s) URLs");
  if (process.env.BRAND_READER_ALLOW_PRIVATE === "1") return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map(a => a.address);
  if (!addrs.length || addrs.some(privateIp)) throw new Error("host is not a public address");
  return url;
}
async function get(u, limit, accept = "*/*", hops = 0) {
  await assertPublic(u);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(u, { headers: { "User-Agent": UA, Accept: accept }, redirect: "manual", signal: ctl.signal });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      if (hops > 4) throw new Error("too many redirects");
      return get(new URL(r.headers.get("location"), u).href, limit, accept, hops + 1);
    }
    if (!r.ok) throw new Error("HTTP " + r.status);
    const reader = r.body.getReader(), chunks = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > limit) { chunks.push(value.slice(0, value.length - (n - limit))); reader.cancel(); break; } chunks.push(value); }
    return { buf: Buffer.concat(chunks), url: u, type: (r.headers.get("content-type") || "").split(";")[0].trim() };
  } finally { clearTimeout(t); }
}

/* ---------- colors ---------- */
const HEX = "#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\\b";
const RGB = "rgba?\\(\\s*\\d{1,3}(?:\\.\\d+)?%?\\s*[, ]\\s*\\d{1,3}(?:\\.\\d+)?%?\\s*[, ]\\s*\\d{1,3}(?:\\.\\d+)?%?(?:\\s*[,/]\\s*[\\d.]+%?)?\\s*\\)";
const COLOR = new RegExp(`(${HEX}|${RGB})`);
const COLOR_FULL = new RegExp(`^(${HEX}|${RGB})$`);
function norm(c) {
  c = c.trim(); const l = c.toLowerCase();
  if (l === "white") return "#FFFFFF"; if (l === "black") return "#000000";
  if (c[0] === "#") {
    let h = c.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map(x => x + x).join("") + (h.length === 4 ? h[3] + h[3] : "");
    if (h.length === 8 && parseInt(h.slice(6), 16) < 128) return null;
    return "#" + h.slice(0, 6).toUpperCase();
  }
  const nums = c.match(/[\d.]+%?/g) || [];
  if (nums.length >= 4) { const a = parseFloat(nums[3]); if (nums[3].endsWith("%") ? a < 50 : a < 0.5) return null; }
  return "#" + nums.slice(0, 3).map(n => Math.min(255, Math.round(n.endsWith("%") ? parseFloat(n) * 2.55 : parseFloat(n))).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function info(h) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), lin = x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  return { sat: +(Math.max(r, g, b) - Math.min(r, g, b)).toFixed(3), lum: +(0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)).toFixed(3) };
}
const neutral = h => info(h).sat < 0.08;
function cssVars(css) {
  const raw = {}; for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}{]+)/g)) raw[m[1]] = m[2];
  const resolve = (v, d = 0) => { const m = v.match(/var\(\s*(--[\w-]+)/); if (m && d < 5 && raw[m[1]]) return resolve(raw[m[1]], d + 1); const c = v.match(COLOR); return c ? norm(c[1]) : null; };
  const out = {}; for (const k in raw) { const c = resolve(raw[k]); if (c) out[k] = c; } return out;
}
const BRANDY = /primary|brand|accent|secondary|theme|main|highlight|cta|button|btn|link/i;
const HEADERISH = /(^|[\s.#[,>:-])(header|nav|navbar|masthead|topbar|top-bar|menu|site-header|banner)\b/i;
const BUTTONISH = /(^|[\s.#[,>:-])(button|btn|cta|wp-block-button__link|elementor-button|sqs-button-element|w-button)\b|input\[type=.?submit/i;
const count = () => new Map(), bump = (m, k) => m.set(k, (m.get(k) || 0) + 1), top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
function ruleColors(css, vars) {
  const header = count(), button = count(), all = count();
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const r of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const sel = r[1];
    for (const p of r[2].matchAll(/(background-color|background|color|border-color|fill)\s*:\s*([^;}{]+)/gi)) {
      const v = p[2].match(/var\(\s*(--[\w-]+)/); let c = v ? vars[v[1]] : null;
      if (!c) { const m = p[2].match(COLOR); c = m ? norm(m[1]) : null; }
      if (!c) continue;
      const bg = /^background/i.test(p[1]); bump(all, c);
      if (HEADERISH.test(sel) && bg) bump(header, c);
      if (BUTTONISH.test(sel) && (bg || /border-color/i.test(p[1]))) bump(button, c);
    }
  }
  return { header, button, all };
}
const attr = (tag, name) => { const m = tag.match(new RegExp(name + "\\s*=\\s*[\"']([^\"']+)[\"']", "i")); return m ? m[1] : null; };
function findLogo(html, base) {
  const c = [], abs = s => new URL(s, base).href;
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const blob = [attr(tag, "class"), attr(tag, "id"), attr(tag, "alt"), attr(tag, "src")].filter(Boolean).join(" ").toLowerCase(), src = attr(tag, "src") || attr(tag, "data-src");
    if (src && blob.includes("logo")) c.push(["img[logo]", abs(src)]);
  }
  const hd = html.match(/<header\b[\s\S]*?<\/header>/i);
  if (hd) { const t = (hd[0].match(/<img\b[^>]*>/i) || [])[0]; const src = t && (attr(t, "src") || attr(t, "data-src")); if (src) c.push(["first header image", abs(src)]); }
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) { const rel = (attr(tag, "rel") || "").toLowerCase(), href = attr(tag, "href"); if (href && rel.includes("apple-touch-icon")) c.push(["apple-touch-icon", abs(href)]); }
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) { const rel = (attr(tag, "rel") || "").toLowerCase(), href = attr(tag, "href"); if (href && rel.includes("icon") && !rel.includes("apple")) c.push(["favicon", abs(href)]); }
  const host = new URL(base).hostname, parts = host.split("."), label = parts.length > 1 ? parts[parts.length - 2] : "";
  const order = { "img[logo]": 1, "first header image": 2, "apple-touch-icon": 3, favicon: 4 };
  const score = x => (label && x[0] === "img[logo]" && x[1].toLowerCase().split("/").pop().includes(label)) ? 0 : order[x[0]];
  const seen = new Set();
  return c.sort((a, b) => score(a) - score(b)).filter(x => !x[1].startsWith("data:") && !seen.has(x[1]) && seen.add(x[1])).slice(0, 4);
}
const IMG_TYPES = { "image/png": 1, "image/jpeg": 1, "image/gif": 1, "image/webp": 1, "image/svg+xml": 1, "image/x-icon": 1, "image/vnd.microsoft.icon": 1 };
async function logoUri(u) {
  const r = await get(u, MAX_IMG + 1, "image/*");
  if (r.buf.length > MAX_IMG) throw new Error("logo too large");
  let type = r.type; if (!IMG_TYPES[type]) type = /\.svg(\?|$)/i.test(u) ? "image/svg+xml" : /\.png(\?|$)/i.test(u) ? "image/png" : /\.jpe?g(\?|$)/i.test(u) ? "image/jpeg" : /\.webp(\?|$)/i.test(u) ? "image/webp" : null;
  if (!type) throw new Error("not an image");
  return `data:${type};base64,` + r.buf.toString("base64");
}

export async function readBrand(site) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(site) && !/^https?:\/\//i.test(site)) throw new Error("only http(s) URLs");
  const start = /^https?:\/\//i.test(site) ? site : "https://" + site;
  let page;
  try { page = await get(start, MAX_HTML, "text/html"); }
  catch (e) {
    const u = new URL(start);
    if (u.hostname.startsWith("www.") || /public address|http\(s\)/.test(e.message)) throw e;
    u.hostname = "www." + u.hostname; page = await get(u.href, MAX_HTML, "text/html");
  }
  const html = page.buf.toString("utf8"), out = { url: page.url, theme_color: null, css_variables: {}, header_colors: [], button_colors: [], frequent_colors: [], logo: null, suggested: {}, notes: [] };
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    if (["theme-color", "msapplication-tilecolor"].includes((attr(tag, "name") || "").toLowerCase())) { const c = attr(tag, "content"); const n = c && COLOR_FULL.test(c.trim()) ? norm(c) : null; if (n && !out.theme_color) out.theme_color = n; }
  }
  let css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join("\n") + "\n" + [...html.matchAll(/style="([^"]+)"/gi)].map(m => `.__inline{${m[1]}}`).join("\n");
  const sheets = (html.match(/<link\b[^>]*>/gi) || []).filter(t => (attr(t, "rel") || "").toLowerCase().includes("stylesheet") && attr(t, "href")).map(t => new URL(attr(t, "href"), page.url).href);
  const got = await Promise.allSettled(sheets.slice(0, MAX_SHEETS).map(s => get(s, MAX_CSS, "text/css")));
  got.forEach((g, i) => { if (g.status === "fulfilled") css += "\n" + g.value.buf.toString("utf8"); else out.notes.push(`stylesheet not read: ${sheets[i]} (${g.reason.message})`); });
  out.notes.push(`read ${got.filter(g => g.status === "fulfilled").length} of ${sheets.length} stylesheets`);
  const vars = cssVars(css);
  for (const k in vars) if (BRANDY.test(k)) out.css_variables[k] = vars[k];
  const { header, button, all } = ruleColors(css, vars), rank = (m, n) => top(m, n).map(([hex, uses]) => ({ hex, uses, ...info(hex) }));
  out.header_colors = rank(header, 8); out.button_colors = rank(button, 8);
  out.frequent_colors = top(all, 40).filter(([h]) => !neutral(h)).slice(0, 10).map(([hex, uses]) => ({ hex, uses, ...info(hex) }));
  for (const [kind, u] of findLogo(html, page.url)) {
    try { out.logo = { source: kind, url: u, data_uri: await logoUri(u) }; break; } catch (e) { out.notes.push(`logo not read: ${u} (${e.message})`); }
  }
  const varP = Object.entries(out.css_variables).filter(([k]) => /primary|brand|main|theme/i.test(k)).map(([, v]) => v);
  const varA = Object.entries(out.css_variables).filter(([k]) => /accent|secondary|cta|button|btn|highlight/i.test(k)).map(([, v]) => v);
  const cands = []; for (const x of [out.theme_color, ...varP, ...out.header_colors.map(h => h.hex), ...out.button_colors.map(h => h.hex), ...varA, ...out.frequent_colors.map(h => h.hex)]) if (x && !neutral(x) && !cands.includes(x)) cands.push(x);
  let nav = null, btn = null;
  if (cands.length) {
    const t2 = cands.slice(0, 2);
    nav = t2.some(h => info(h).lum < 0.12) ? t2.reduce((a, b) => info(a).lum <= info(b).lum ? a : b) : t2[0];
    const rest = cands.filter(h => h !== nav).slice(0, 4); btn = rest.length ? rest.reduce((a, b) => info(a).sat >= info(b).sat ? a : b) : null;
  } else out.notes.push("no brand color found in the HTML or CSS");
  out.suggested = { navigation: nav, buttons: btn };
  return out;
}

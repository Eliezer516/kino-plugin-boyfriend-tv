import { t } from "./i18n.js";

// Everything this plugin reads lives on one public site plus its open CDN.
// The video segments jump between cdn.boyfriend.tv and rotating ahcdn.com hosts,
// so the manifest says "streamHosts": "any" instead of listing them.
const BASE = "https://www.boyfriend.tv";
const LISTING = {
  nuevo: "",
  populares: "?sort=most-popular",
  valorados: "?sort=top-rated",
};

const MESSAGE = {
  network: [
    "No se pudo conectar con el sitio. Revisa tu conexión e inténtalo otra vez.",
    "Could not reach the site. Check your connection and try again.",
  ],
  check: [
    "El sitio pide una verificación que Kino no puede resolver. Inténtalo más tarde.",
    "The site asks for a check Kino cannot solve. Try again later.",
  ],
  busy: [
    "El sitio está recibiendo demasiadas peticiones. Espera un momento y reintenta.",
    "The site is getting too many requests. Wait a moment and try again.",
  ],
  auth: [
    "Ese video solo se ve con una cuenta del sitio, y Kino no puede entrar ahí. Prueba con otro.",
    "That video needs a site account, and Kino cannot sign in there. Try another one.",
  ],
  gone: ["Ese video ya no está en el sitio.", "That video is no longer on the site."],
  other: [
    "El sitio no respondió como esperaba. Inténtalo otra vez en un rato.",
    "The site did not answer as expected. Try again in a while.",
  ],
};

// Kino shows the person its own sentence; `detail` only reaches the debug log.
function fail(code, detail, pair) {
  return kino.error(code, detail, { userMessage: t(pair[0], pair[1]) });
}

function decode(text) {
  return String(text == null ? "" : text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchPage(path) {
  let res;
  try {
    res = await kino.fetch(BASE + path, { headers: { Accept: "text/html,application/xhtml+xml" } });
  } catch (e) {
    throw fail("unavailable", "network:" + ((e && e.code) || "unknown"), MESSAGE.network);
  }
  const html = typeof res.text === "function" ? res.text() : "";
  if (res.status === 429) throw fail("rate_limited", "http 429", MESSAGE.busy);
  // Cloudflare answers these pages with its "Just a moment..." check instead of
  // the site. Kino never tries to solve it: the call just ends here.
  if (res.status === 403 || /<title>\s*Just a moment/i.test(html.slice(0, 2000))) {
    throw fail("unavailable", "challenge", MESSAGE.check);
  }
  if (res.status === 404) throw fail("not_found", "http 404", MESSAGE.gone);
  if (!res.ok) throw fail("unavailable", "http " + res.status, MESSAGE.other);
  return { html, url: res.url || BASE + path };
}

function seconds(text) {
  const parts = String(text || "").split(":").map((n) => parseInt(n, 10));
  if (!parts.length || parts.some((n) => !isFinite(n))) return 0;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

function stars(percent) {
  const value = parseInt(percent, 10);
  if (!isFinite(value) || value <= 0 || value > 100) return 0;
  return Math.round(value) / 10;
}

// One card of a listing: <div data-video-id="1234"> … poster, title, length, rating.
export function parseTiles(html) {
  const out = [];
  const seen = {};
  const chunks = String(html).split('data-video-id="');
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const idMatch = /^(\d{1,12})/.exec(chunk);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seen[id]) continue;

    const titleMatch =
      /class="mtile-x7__title"[^>]*title="([^"]*)"/.exec(chunk) ||
      /<p class="titlevideospot">[\s\S]{0,200}?<a [^>]*title="([^"]*)"/.exec(chunk);
    const title = decode(titleMatch ? titleMatch[1] : "");
    if (!title) continue;

    const posterMatch = /<img[^>]+src="(https:\/\/[^"]+)"/.exec(chunk);
    const lengthMatch = /mtile-x7__info-item-length">\s*([\d:]{3,8})\s*</.exec(chunk);
    const ratingMatch = /title="(\d{1,3})%"/.exec(chunk);
    const qualityMatch = /mtile-x7__info-item--resolution[^>]*>\s*([^<]{1,12})</.exec(chunk);

    seen[id] = true;
    out.push({
      id,
      title: title.slice(0, 300),
      poster: posterMatch ? posterMatch[1].slice(0, 2048) : "",
      runtime: Math.max(1, Math.round(seconds(lengthMatch ? lengthMatch[1] : "") / 60)),
      rating: stars(ratingMatch ? ratingMatch[1] : ""),
      quality: qualityMatch ? decode(qualityMatch[1]).slice(0, 20) : "",
    });
  }
  return out;
}

export function toItem(raw) {
  const item = {
    id: raw.id,
    ref: raw.id,
    title: raw.title,
    kind: "movie",
    // Everything on this site is 18+; Kino keeps it behind the person's code.
    adult: true,
    genres: ["adultos"],
  };
  if (raw.poster && /^https:\/\//i.test(raw.poster)) item.poster = raw.poster;
  if (raw.runtime) item.runtimeMinutes = Math.min(1000, raw.runtime);
  if (raw.rating) item.rating = raw.rating;
  if (raw.quality) item.badges = [raw.quality];
  return item;
}

// One page of a listing. The site sends ~130 cards a page; Kino takes 60 a row.
export async function fetchList(sort, page) {
  const key = LISTING[sort] === undefined ? "nuevo" : sort;
  let path = "/" + LISTING[key];
  if (page > 1) path += (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + page;

  const { html, url } = await fetchPage(path);
  const items = parseTiles(html).map(toItem).slice(0, 100);

  // Past the last page the site redirects to the front page: that is the end,
  // otherwise "Ver más" would start over.
  const asked = page > 1;
  const landed = /(?:^|[?&])page=\d+/.test(url) || !asked;
  return { items, ended: asked && (!landed || items.length === 0) };
}

function fromIso(text) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(text || ""));
  if (!m) return 0;
  return (parseInt(m[1] || "0", 10) * 3600) + (parseInt(m[2] || "0", 10) * 60) + parseInt(m[3] || "0", 10);
}

function jsonLd(html) {
  const m = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]);
    const list = Array.isArray(data) ? data : data["@graph"] || [data];
    for (const node of list) if (node && node["@type"] === "VideoObject") return node;
  } catch (e) {
    return null;
  }
  return null;
}

// The player writes its sources as a JavaScript object; the HLS address travels
// JSON-escaped ("https:\/\/cdn…"), so the pair is read back with JSON.parse.
export function sourcesFrom(html) {
  const m = /sources:\s*\{"hlsAuto":"((?:[^"\\]|\\.)*)"/.exec(html);
  if (!m) return null;
  try {
    const url = JSON.parse('"' + m[1] + '"');
    return /^https:\/\//i.test(url) ? url : null;
  } catch (e) {
    return null;
  }
}

// The site hands out a master playlist whose address ends in "_TPL_.mp4". Android
// players decide the format by the extension, take it for a plain MP4 and refuse
// it ("this device cannot play this video format"), so the master is read here and
// the media playlist itself (".m3u8") is what Kino gets.
export async function bestPlaylist(masterUrl) {
  let res;
  try {
    res = await kino.fetch(masterUrl, { headers: { Accept: "application/vnd.apple.mpegurl" } });
  } catch (e) {
    return masterUrl;
  }
  if (!res.ok || typeof res.text !== "function") return masterUrl;

  const lines = res.text().split("\n");
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.indexOf("#EXT-X-STREAM-INF") !== 0) continue;
    const bandwidth = /BANDWIDTH=(\d+)/.exec(line);
    let uri = "";
    for (let j = i + 1; j < lines.length; j++) {
      const candidate = lines[j].trim();
      if (!candidate || candidate.charAt(0) === "#") continue;
      uri = candidate;
      break;
    }
    if (!uri) continue;
    const weight = bandwidth ? parseInt(bandwidth[1], 10) : 0;
    if (!best || weight > best.weight) best = { weight, uri };
  }
  if (!best) return masterUrl;

  try {
    const full = new URL(best.uri, masterUrl).href;
    return /^https:\/\//i.test(full) ? full : masterUrl;
  } catch (e) {
    return masterUrl;
  }
}

export async function fetchVideoDetails(id) {
  const { html } = await fetchPage("/videos/" + encodeURIComponent(id) + "/");
  const ld = jsonLd(html) || {};
  const hls = sourcesFrom(html);

  const heading = /<h1[^>]*>([\s\S]{0,300}?)<\/h1>/.exec(html);
  const title = decode(ld.name || (heading ? heading[1].replace(/<[^>]*>/g, "") : "")) || "Video " + id;
  const thumbs = Array.isArray(ld.thumbnailUrl) ? ld.thumbnailUrl : ld.thumbnailUrl ? [ld.thumbnailUrl] : [];
  const poster = thumbs.find((u) => /^https:\/\//i.test(String(u))) || "";
  const tags = String(ld.description || "")
    .split(",")
    .map((tag) => decode(tag).slice(0, 30))
    .filter(Boolean)
    .slice(0, 12);

  return {
    id,
    title: title.slice(0, 300),
    poster: String(poster).slice(0, 2048),
    tags,
    runtime: Math.max(0, Math.round(fromIso(ld.duration) / 60)),
    year: /^(\d{4})-/.test(String(ld.uploadDate || "")) ? String(ld.uploadDate).slice(0, 4) : "",
    hls,
  };
}

// A video behind the site's login has no player on its page. Kino cannot sign
// in there (that page sits behind the site's own human check), so it says so.
export function missingStream() {
  return fail("auth_required", "no player sources on the page", MESSAGE.auth);
}

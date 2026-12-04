// src/i18n.js
function english() {
  const lang = typeof kino === "object" && kino && typeof kino.lang === "string" ? kino.lang : "es-CO";
  return lang.toLowerCase().indexOf("en") === 0;
}
function t(es, en) {
  return english() ? en : es;
}

// src/site.js
var BASE = "https://www.boyfriend.tv";
var LISTING = {
  nuevo: "",
  populares: "?sort=most-popular",
  valorados: "?sort=top-rated"
};
var MESSAGE = {
  network: [
    "No se pudo conectar con el sitio. Revisa tu conexi\xF3n e int\xE9ntalo otra vez.",
    "Could not reach the site. Check your connection and try again."
  ],
  check: [
    "El sitio pide una verificaci\xF3n que Kino no puede resolver. Int\xE9ntalo m\xE1s tarde.",
    "The site asks for a check Kino cannot solve. Try again later."
  ],
  busy: [
    "El sitio est\xE1 recibiendo demasiadas peticiones. Espera un momento y reintenta.",
    "The site is getting too many requests. Wait a moment and try again."
  ],
  auth: [
    "Ese video solo se ve con una cuenta del sitio, y Kino no puede entrar ah\xED. Prueba con otro.",
    "That video needs a site account, and Kino cannot sign in there. Try another one."
  ],
  gone: ["Ese video ya no est\xE1 en el sitio.", "That video is no longer on the site."],
  other: [
    "El sitio no respondi\xF3 como esperaba. Int\xE9ntalo otra vez en un rato.",
    "The site did not answer as expected. Try again in a while."
  ]
};
function fail(code, detail, pair) {
  return kino.error(code, detail, { userMessage: t(pair[0], pair[1]) });
}
function decode(text) {
  return String(text == null ? "" : text).replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
async function fetchPage(path) {
  let res;
  try {
    res = await kino.fetch(BASE + path, { headers: { Accept: "text/html,application/xhtml+xml" } });
  } catch (e) {
    throw fail("unavailable", "network:" + (e && e.code || "unknown"), MESSAGE.network);
  }
  const html = typeof res.text === "function" ? res.text() : "";
  if (res.status === 429) throw fail("rate_limited", "http 429", MESSAGE.busy);
  if (res.status === 403 || /<title>\s*Just a moment/i.test(html.slice(0, 2e3))) {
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
function parseTiles(html) {
  const out = [];
  const seen = {};
  const chunks = String(html).split('data-video-id="');
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const idMatch = /^(\d{1,12})/.exec(chunk);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seen[id]) continue;
    const titleMatch = /class="mtile-x7__title"[^>]*title="([^"]*)"/.exec(chunk) || /<p class="titlevideospot">[\s\S]{0,200}?<a [^>]*title="([^"]*)"/.exec(chunk);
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
      quality: qualityMatch ? decode(qualityMatch[1]).slice(0, 20) : ""
    });
  }
  return out;
}
function toItem(raw) {
  const item = {
    id: raw.id,
    ref: raw.id,
    title: raw.title,
    kind: "movie",
    // Everything on this site is 18+; Kino keeps it behind the person's code.
    adult: true,
    genres: ["adultos"]
  };
  if (raw.poster && /^https:\/\//i.test(raw.poster)) item.poster = raw.poster;
  if (raw.runtime) item.runtimeMinutes = Math.min(1e3, raw.runtime);
  if (raw.rating) item.rating = raw.rating;
  if (raw.quality) item.badges = [raw.quality];
  return item;
}
async function fetchList(sort, page) {
  const key = LISTING[sort] === void 0 ? "nuevo" : sort;
  let path = "/" + LISTING[key];
  if (page > 1) path += (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + page;
  const { html, url } = await fetchPage(path);
  const items = parseTiles(html).map(toItem).slice(0, 100);
  const asked = page > 1;
  const landed = /(?:^|[?&])page=\d+/.test(url) || !asked;
  return { items, ended: asked && (!landed || items.length === 0) };
}
function fromIso(text) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(text || ""));
  if (!m) return 0;
  return parseInt(m[1] || "0", 10) * 3600 + parseInt(m[2] || "0", 10) * 60 + parseInt(m[3] || "0", 10);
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
function sourcesFrom(html) {
  const m = /sources:\s*\{"hlsAuto":"((?:[^"\\]|\\.)*)"/.exec(html);
  if (!m) return null;
  try {
    const url = JSON.parse('"' + m[1] + '"');
    return /^https:\/\//i.test(url) ? url : null;
  } catch (e) {
    return null;
  }
}
async function bestPlaylist(masterUrl) {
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
async function fetchVideoDetails(id) {
  const { html } = await fetchPage("/videos/" + encodeURIComponent(id) + "/");
  const ld = jsonLd(html) || {};
  const hls = sourcesFrom(html);
  const heading = /<h1[^>]*>([\s\S]{0,300}?)<\/h1>/.exec(html);
  const title = decode(ld.name || (heading ? heading[1].replace(/<[^>]*>/g, "") : "")) || "Video " + id;
  const thumbs = Array.isArray(ld.thumbnailUrl) ? ld.thumbnailUrl : ld.thumbnailUrl ? [ld.thumbnailUrl] : [];
  const poster2 = thumbs.find((u) => /^https:\/\//i.test(String(u))) || "";
  const tags = String(ld.description || "").split(",").map((tag) => decode(tag).slice(0, 30)).filter(Boolean).slice(0, 12);
  return {
    id,
    title: title.slice(0, 300),
    poster: String(poster2).slice(0, 2048),
    tags,
    runtime: Math.max(0, Math.round(fromIso(ld.duration) / 60)),
    year: /^(\d{4})-/.test(String(ld.uploadDate || "")) ? String(ld.uploadDate).slice(0, 4) : "",
    hls
  };
}
function missingStream() {
  return fail("auth_required", "no player sources on the page", MESSAGE.auth);
}

// src/screens.js
var MOST = 72;
function poster(node) {
  return node && node.poster ? node.poster : "";
}
function card(item) {
  const fallback = {
    type: "Stack",
    color: "surfaceVariant",
    children: [{ type: "Text", text: item.title.slice(0, 40), style: "caption", padding: 8 }]
  };
  const lines = [{ type: "Text", text: item.title, style: "caption", maxLines: 2 }];
  if (item.runtimeMinutes) {
    lines.push({ type: "Text", text: item.runtimeMinutes + " min", style: "caption", color: "muted" });
  }
  const image = poster(item) ? { type: "Image", url: poster(item), aspect: "16:9", fit: "cover", alt: item.title.slice(0, 120), fallback } : { type: "Stack", color: "surfaceVariant", height: 96, children: [{ type: "Text", text: item.title.slice(0, 40), style: "caption", padding: 8 }] };
  return {
    type: "Card",
    key: "c" + item.id,
    flush: true,
    span: { compact: 6, medium: 4, expanded: 3 },
    onTap: { event: "card", arg: item.id },
    children: [image, { type: "Column", padding: 8, gap: 4, children: lines }]
  };
}
function skeletonCard(index) {
  return {
    type: "Card",
    key: "s" + index,
    flush: true,
    span: { compact: 6, medium: 4, expanded: 3 },
    children: [
      { type: "Skeleton", shape: "block", height: 96 },
      { type: "Column", padding: 8, gap: 4, children: [{ type: "Skeleton", shape: "line", lines: 2 }] }
    ]
  };
}
function skeletonGrid() {
  const cells = [];
  for (let i = 0; i < 8; i++) cells.push(skeletonCard(i));
  return { type: "Row", wrap: true, gap: 8, padding: 12, children: cells };
}
function messageState(kind, titleEs, titleEn, textEs, textEn, icon) {
  return {
    type: kind,
    key: "note",
    canRequestFocus: true,
    title: titleEs,
    titleEn,
    text: textEs,
    textEn,
    icon: icon || "info"
  };
}
function tabs(state) {
  return {
    type: "TabBar",
    value: state.tab || "nuevo",
    onChanged: "tab",
    tabs: [
      { value: "nuevo", label: "Nuevo", labelEn: "New" },
      { value: "populares", label: "Populares", labelEn: "Popular" },
      { value: "valorados", label: "Mejor valorados", labelEn: "Top rated" }
    ]
  };
}
function bar(title) {
  return {
    type: "AppBar",
    mergeWithKinoBar: true,
    dense: true,
    title,
    titleEn: title,
    leading: {
      type: "IconButton",
      icon: "close",
      labelText: t("Cerrar", "Close"),
      labelTextEn: "Close",
      onPressed: { go: { close: true } }
    }
  };
}
function buildMain(state) {
  const s = state || {};
  const items = Array.isArray(s.items) ? s.items.slice(0, Number(s.shown) || 0) : null;
  let body;
  if (s.error) {
    body = {
      type: "Column",
      gap: 12,
      padding: 16,
      children: [
        messageState(
          "errorState",
          "No carg\xF3",
          "It did not load",
          String(s.error).slice(0, 200),
          String(s.error).slice(0, 200),
          "warning"
        ),
        { type: "ElevatedButton", labelText: t("Reintentar", "Retry"), labelTextEn: "Retry", icon: "refresh", onPressed: "retry" }
      ]
    };
  } else if (!Array.isArray(s.items)) {
    body = { type: "SingleChildScrollView", children: [skeletonGrid()] };
  } else if (!items.length) {
    body = {
      type: "SingleChildScrollView",
      children: [
        messageState(
          "emptyState",
          "Nada por aqu\xED",
          "Nothing here",
          "Si no ves nada, desbloquea el c\xF3digo +18 en Ajustes \u25B8 Control parental y vuelve a entrar.",
          "If you see nothing, unlock the 18+ code in Settings \u25B8 Parental controls and come back.",
          "lock"
        )
      ]
    };
  } else {
    const more = (Number(s.shown) || 0) < (s.items.length || 0) || !s.ended && s.items.length < MOST;
    body = {
      type: "Column",
      children: [
        {
          type: "SingleChildScrollView",
          key: "grid-" + (s.tab || "nuevo"),
          flex: 1,
          children: [{ type: "Row", wrap: true, gap: 8, padding: 12, children: items.map(card) }]
        },
        more ? {
          type: "ElevatedButton",
          key: "more",
          labelText: t("Cargar m\xE1s", "Load more"),
          labelTextEn: "Load more",
          icon: "expand_more",
          loading: s.loading === true,
          margin: 12,
          onPressed: "more"
        } : null
      ].filter(Boolean)
    };
  }
  const appBar = bar("Boyfriend TV");
  appBar.bottom = tabs(s);
  return { type: "Scaffold", appBar, body };
}
function buildDetail(route, state) {
  const params = route && route.params || {};
  const id = String(params.id || "");
  const detail = state && state.detail && String(state.detail.id) === id ? state.detail : null;
  const title = String(detail && detail.title || params.title || t("Video", "Video")).slice(0, 300);
  const image = detail && detail.poster || params.poster || "";
  const tags = detail && Array.isArray(detail.tags) ? detail.tags.slice(0, 8).join(" \xB7 ") : "";
  const meta = detail ? [detail.runtime ? detail.runtime + " min" : "", detail.year || ""].filter(Boolean).join(" \xB7 ") : "";
  const lines = [
    { type: "Text", text: title, style: "h4" },
    detail ? meta ? { type: "Text", text: meta, style: "caption", color: "muted" } : null : { type: "Skeleton", shape: "line", lines: 1 },
    detail && tags ? { type: "Text", text: tags, style: "caption", color: "muted" } : null,
    detail && detail.error ? { type: "MaterialBanner", role: "warning", text: String(detail.error).slice(0, 200), textEn: String(detail.error).slice(0, 200) } : null,
    {
      type: "ElevatedButton",
      labelText: t("Reproducir", "Play"),
      labelTextEn: "Play",
      icon: "play",
      onPressed: { go: { play: { ref: id, kind: "movie", id, title, adult: true } } }
    },
    {
      type: "Text",
      text: t("Se abre en el reproductor de Kino.", "It opens in Kino's player."),
      style: "caption",
      color: "muted"
    }
  ].filter(Boolean);
  return {
    type: "Scaffold",
    appBar: {
      type: "AppBar",
      mergeWithKinoBar: true,
      dense: true,
      title: t("Video", "Video"),
      titleEn: "Video",
      leading: {
        type: "IconButton",
        icon: "arrow_back",
        labelText: t("Atr\xE1s", "Back"),
        labelTextEn: "Back",
        onPressed: { event: "back" }
      }
    },
    body: {
      type: "SingleChildScrollView",
      children: [
        {
          type: "Column",
          children: [
            image ? {
              type: "Image",
              url: image,
              aspect: "16:9",
              fit: "cover",
              alt: title.slice(0, 120),
              fallback: { type: "Stack", color: "surfaceVariant", children: [{ type: "Skeleton", shape: "block", height: 120 }] }
            } : { type: "Skeleton", shape: "block", height: 200 },
            { type: "Column", padding: 16, gap: 12, children: lines }
          ]
        }
      ]
    }
  };
}

// src/plugin.js
var MOST2 = 72;
var SHOW = 24;
var SORTS = ["nuevo", "populares", "valorados"];
function rowTitle(sort) {
  if (sort === "populares") return t("M\xE1s populares", "Most popular");
  if (sort === "valorados") return t("Mejor valorados", "Top rated");
  return t("Lo m\xE1s nuevo", "Newest");
}
function describe(error) {
  const code = error && error.code ? String(error.code) : "unavailable";
  if (code === "auth_required") return t("Ese video necesita una cuenta del sitio.", "That video needs a site account.");
  if (code === "rate_limited") return t("El sitio est\xE1 ocupado. Espera un momento.", "The site is busy. Wait a moment.");
  if (code === "not_found") return t("Ese video ya no est\xE1 disponible.", "That video is no longer available.");
  if (code === "timeout") return t("El sitio tard\xF3 demasiado en responder.", "The site took too long to answer.");
  return t("No se pudo cargar. Int\xE9ntalo otra vez.", "It could not load. Try again.");
}
async function home() {
  await null;
  const results = await Promise.all(
    SORTS.map((sort) => fetchList(sort, 1).then((page) => ({ sort, page }), (error) => ({ sort, error })))
  );
  const rows = [];
  for (const result of results) {
    if (!result.page || !result.page.items.length) continue;
    rows.push({
      id: result.sort,
      title: rowTitle(result.sort),
      // Kino's own category for the plugin: these are single videos, not series.
      genre: "peliculas",
      ref: result.sort,
      items: result.page.items.slice(0, 60)
    });
  }
  if (!rows.length) {
    const failed = results.find((result) => result.error);
    if (failed) throw failed.error;
  }
  return rows;
}
async function browse(ref, cursor) {
  await null;
  const sort = String(ref == null ? "" : ref).split(":")[0];
  const page = Math.max(1, parseInt(String(cursor || "1"), 10) || 1);
  const answer = await fetchList(SORTS.indexOf(sort) >= 0 ? sort : "nuevo", page);
  const next = answer.ended || page >= 200 ? void 0 : String(page + 1);
  return { items: answer.items, next };
}
async function resolve(ref) {
  await null;
  const id = String(ref == null ? "" : ref).trim();
  if (!/^\d{1,12}$/.test(id)) throw kino.error("not_found", "ref with no video id");
  const video = await fetchVideoDetails(id);
  if (!video.hls) throw missingStream();
  const url = await bestPlaylist(video.hls);
  return { url, mime: "application/vnd.apple.mpegurl" };
}
async function loadTab(sort, state) {
  const wanted = SORTS.indexOf(sort) >= 0 ? sort : "nuevo";
  try {
    const page = await fetchList(wanted, 1);
    const items = page.items.slice(0, MOST2);
    return {
      state: {
        tab: wanted,
        items,
        shown: Math.min(SHOW, items.length),
        page: 1,
        ended: page.ended,
        loading: false,
        error: null
      }
    };
  } catch (error) {
    return { state: { tab: wanted, items: [], shown: 0, page: 0, ended: true, loading: false, error: describe(error) } };
  }
}
async function loadMore(state) {
  const shownBefore = Number(state.shown) || 0;
  const items = Array.isArray(state.items) ? state.items.slice(0, MOST2) : [];
  const page = Number(state.page) || 1;
  let ended = state.ended === true;
  let pool = items;
  let loaded = page;
  if (shownBefore >= pool.length && !ended && pool.length < MOST2) {
    try {
      const next = await fetchList(state.tab, page + 1);
      pool = pool.concat(next.items).slice(0, MOST2);
      ended = next.ended || pool.length >= MOST2;
      loaded = page + 1;
    } catch (error) {
      return { state: { loading: false }, toast: { text: describe(error), role: "warning" } };
    }
  }
  const shown = Math.min(pool.length, shownBefore + SHOW, MOST2);
  return { state: { items: pool, shown, page: loaded, ended, loading: false } };
}
async function loadDetail(route, state) {
  const params = route && route.params || {};
  const id = String(params.id || "").trim();
  if (!/^\d{1,12}$/.test(id)) return { route: { pop: true } };
  if (state.detail && String(state.detail.id) === id) return null;
  try {
    const video = await fetchVideoDetails(id);
    return {
      state: {
        detail: {
          id,
          title: video.title,
          poster: video.poster || String(params.poster || ""),
          tags: video.tags,
          runtime: video.runtime,
          year: video.year
        }
      }
    };
  } catch (error) {
    return {
      state: {
        detail: {
          id,
          title: String(params.title || ""),
          poster: String(params.poster || ""),
          tags: [],
          runtime: 0,
          year: "",
          error: describe(error)
        }
      }
    };
  }
}
async function screen(ctx) {
  await null;
  const route = ctx && ctx.route || { name: "main" };
  const state = ctx && ctx.state || {};
  return route.name === "detail" ? buildDetail(route, state) : buildMain(state);
}
async function screenEvent(event) {
  await null;
  const name = String(event && event.name || "");
  const state = event && event.state || {};
  const route = event && event.route || { name: "main" };
  if (name === "open") {
    if (route.name === "detail") return loadDetail(route, state);
    if (!Array.isArray(state.items)) return loadTab(state.tab || "nuevo", state);
    return null;
  }
  if (name === "tab") {
    const tab = String(event && event.value || "nuevo");
    if (tab === state.tab && Array.isArray(state.items)) return null;
    return loadTab(tab, state);
  }
  if (name === "retry") return loadTab(state.tab || "nuevo", state);
  if (name === "more") return loadMore(state);
  if (name === "card") {
    const id = String(event && event.arg || "").trim();
    if (!/^\d{1,12}$/.test(id)) return null;
    const item = (state.items || []).find((entry) => String(entry.id) === id) || {};
    return {
      route: {
        push: "detail",
        params: { id, title: String(item.title || "").slice(0, 120), poster: String(item.poster || "") }
      }
    };
  }
  if (name === "back") return { route: { pop: true } };
  return null;
}
export {
  browse,
  home,
  resolve,
  screen,
  screenEvent
};

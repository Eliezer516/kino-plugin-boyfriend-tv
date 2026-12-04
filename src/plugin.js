import { t } from "./i18n.js";
import { bestPlaylist, fetchList, fetchVideoDetails, missingStream } from "./site.js";
import { buildMain, buildDetail } from "./screens.js";

const MOST = 72; // cards kept in the state: Kino's screen budget is 600 nodes (~7 a card)
const SHOW = 24;
const SORTS = ["nuevo", "populares", "valorados"];

function rowTitle(sort) {
  if (sort === "populares") return t("Más populares", "Most popular");
  if (sort === "valorados") return t("Mejor valorados", "Top rated");
  return t("Lo más nuevo", "Newest");
}

function describe(error) {
  const code = error && error.code ? String(error.code) : "unavailable";
  if (code === "auth_required") return t("Ese video necesita una cuenta del sitio.", "That video needs a site account.");
  if (code === "rate_limited") return t("El sitio está ocupado. Espera un momento.", "The site is busy. Wait a moment.");
  if (code === "not_found") return t("Ese video ya no está disponible.", "That video is no longer available.");
  if (code === "timeout") return t("El sitio tardó demasiado en responder.", "The site took too long to answer.");
  return t("No se pudo cargar. Inténtalo otra vez.", "It could not load. Try again.");
}

// ---------------------------------------------------------------- Home / browse

export async function home() {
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
      items: result.page.items.slice(0, 60),
    });
  }
  if (!rows.length) {
    const failed = results.find((result) => result.error);
    if (failed) throw failed.error;
  }
  return rows;
}

export async function browse(ref, cursor) {
  await null;
  const sort = String(ref == null ? "" : ref).split(":")[0];
  const page = Math.max(1, parseInt(String(cursor || "1"), 10) || 1);
  const answer = await fetchList(SORTS.indexOf(sort) >= 0 ? sort : "nuevo", page);
  const next = answer.ended || page >= 200 ? undefined : String(page + 1);
  return { items: answer.items, next };
}

// ---------------------------------------------------------------------- play

export async function resolve(ref) {
  await null;
  const id = String(ref == null ? "" : ref).trim();
  if (!/^\d{1,12}$/.test(id)) throw kino.error("not_found", "ref with no video id");
  const video = await fetchVideoDetails(id);
  if (!video.hls) throw missingStream();
  // The master playlist ends in ".mp4"; Kino gets the media playlist (".m3u8").
  const url = await bestPlaylist(video.hls);
  return { url, mime: "application/vnd.apple.mpegurl" };
}

// --------------------------------------------------------------- the screen

async function loadTab(sort, state) {
  const wanted = SORTS.indexOf(sort) >= 0 ? sort : "nuevo";
  try {
    const page = await fetchList(wanted, 1);
    const items = page.items.slice(0, MOST);
    return {
      state: {
        tab: wanted,
        items,
        shown: Math.min(SHOW, items.length),
        page: 1,
        ended: page.ended,
        loading: false,
        error: null,
      },
    };
  } catch (error) {
    return { state: { tab: wanted, items: [], shown: 0, page: 0, ended: true, loading: false, error: describe(error) } };
  }
}

async function loadMore(state) {
  const shownBefore = Number(state.shown) || 0;
  const items = Array.isArray(state.items) ? state.items.slice(0, MOST) : [];
  const page = Number(state.page) || 1;
  let ended = state.ended === true;
  let pool = items;
  let loaded = page;

  if (shownBefore >= pool.length && !ended && pool.length < MOST) {
    try {
      const next = await fetchList(state.tab, page + 1);
      pool = pool.concat(next.items).slice(0, MOST);
      ended = next.ended || pool.length >= MOST;
      loaded = page + 1;
    } catch (error) {
      return { state: { loading: false }, toast: { text: describe(error), role: "warning" } };
    }
  }

  const shown = Math.min(pool.length, shownBefore + SHOW, MOST);
  return { state: { items: pool, shown, page: loaded, ended, loading: false } };
}

async function loadDetail(route, state) {
  const params = (route && route.params) || {};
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
          year: video.year,
        },
      },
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
          error: describe(error),
        },
      },
    };
  }
}

export async function screen(ctx) {
  await null;
  const route = (ctx && ctx.route) || { name: "main" };
  const state = (ctx && ctx.state) || {};
  return route.name === "detail" ? buildDetail(route, state) : buildMain(state);
}

export async function screenEvent(event) {
  await null;
  const name = String((event && event.name) || "");
  const state = (event && event.state) || {};
  const route = (event && event.route) || { name: "main" };

  if (name === "open") {
    if (route.name === "detail") return loadDetail(route, state);
    if (!Array.isArray(state.items)) return loadTab(state.tab || "nuevo", state);
    return null;
  }
  if (name === "tab") {
    const tab = String((event && event.value) || "nuevo");
    if (tab === state.tab && Array.isArray(state.items)) return null;
    return loadTab(tab, state);
  }
  if (name === "retry") return loadTab(state.tab || "nuevo", state);
  if (name === "more") return loadMore(state);
  if (name === "card") {
    const id = String((event && event.arg) || "").trim();
    if (!/^\d{1,12}$/.test(id)) return null;
    const item = (state.items || []).find((entry) => String(entry.id) === id) || {};
    return {
      route: {
        push: "detail",
        params: { id, title: String(item.title || "").slice(0, 120), poster: String(item.poster || "") },
      },
    };
  }
  if (name === "back") return { route: { pop: true } };
  return null;
}

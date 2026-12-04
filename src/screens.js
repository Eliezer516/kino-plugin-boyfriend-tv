import { t } from "./i18n.js";

const MOST = 72; // cards kept in the state (Kino's screen budget is 600 nodes, about 7 a card)

function poster(node) {
  return node && node.poster ? node.poster : "";
}

function card(item) {
  const fallback = {
    type: "Stack",
    color: "surfaceVariant",
    children: [{ type: "Text", text: item.title.slice(0, 40), style: "caption", padding: 8 }],
  };
  const lines = [{ type: "Text", text: item.title, style: "caption", maxLines: 2 }];
  if (item.runtimeMinutes) {
    lines.push({ type: "Text", text: item.runtimeMinutes + " min", style: "caption", color: "muted" });
  }
  const image = poster(item)
    ? { type: "Image", url: poster(item), aspect: "16:9", fit: "cover", alt: item.title.slice(0, 120), fallback }
    : { type: "Stack", color: "surfaceVariant", height: 96, children: [{ type: "Text", text: item.title.slice(0, 40), style: "caption", padding: 8 }] };

  return {
    type: "Card",
    key: "c" + item.id,
    flush: true,
    span: { compact: 6, medium: 4, expanded: 3 },
    onTap: { event: "card", arg: item.id },
    children: [image, { type: "Column", padding: 8, gap: 4, children: lines }],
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
      { type: "Column", padding: 8, gap: 4, children: [{ type: "Skeleton", shape: "line", lines: 2 }] },
    ],
  };
}

function skeletonGrid() {
  const cells = [];
  for (let i = 0; i < 8; i++) cells.push(skeletonCard(i));
  return { type: "Row", wrap: true, gap: 8, padding: 12, children: cells };
}

// A block of text a TV remote must be able to stop on to read.
function messageState(kind, titleEs, titleEn, textEs, textEn, icon) {
  return {
    type: kind,
    key: "note",
    canRequestFocus: true,
    title: titleEs,
    titleEn,
    text: textEs,
    textEn,
    icon: icon || "info",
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
      { value: "valorados", label: "Mejor valorados", labelEn: "Top rated" },
    ],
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
      onPressed: { go: { close: true } },
    },
  };
}

export function buildMain(state) {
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
          "No cargó",
          "It did not load",
          String(s.error).slice(0, 200),
          String(s.error).slice(0, 200),
          "warning"
        ),
        { type: "ElevatedButton", labelText: t("Reintentar", "Retry"), labelTextEn: "Retry", icon: "refresh", onPressed: "retry" },
      ],
    };
  } else if (!Array.isArray(s.items)) {
    body = { type: "SingleChildScrollView", children: [skeletonGrid()] };
  } else if (!items.length) {
    body = {
      type: "SingleChildScrollView",
      children: [
        messageState(
          "emptyState",
          "Nada por aquí",
          "Nothing here",
          "Si no ves nada, desbloquea el código +18 en Ajustes ▸ Control parental y vuelve a entrar.",
          "If you see nothing, unlock the 18+ code in Settings ▸ Parental controls and come back.",
          "lock"
        ),
      ],
    };
  } else {
    const more = (Number(s.shown) || 0) < (s.items.length || 0) || (!s.ended && s.items.length < MOST);
    body = {
      type: "Column",
      children: [
        {
          type: "SingleChildScrollView",
          key: "grid-" + (s.tab || "nuevo"),
          flex: 1,
          children: [{ type: "Row", wrap: true, gap: 8, padding: 12, children: items.map(card) }],
        },
        more
          ? {
              type: "ElevatedButton",
              key: "more",
              labelText: t("Cargar más", "Load more"),
              labelTextEn: "Load more",
              icon: "expand_more",
              loading: s.loading === true,
              margin: 12,
              onPressed: "more",
            }
          : null,
      ].filter(Boolean),
    };
  }

  const appBar = bar("Boyfriend TV");
  appBar.bottom = tabs(s);
  return { type: "Scaffold", appBar, body };
}

export function buildDetail(route, state) {
  const params = (route && route.params) || {};
  const id = String(params.id || "");
  const detail = state && state.detail && String(state.detail.id) === id ? state.detail : null;
  const title = String((detail && detail.title) || params.title || t("Video", "Video")).slice(0, 300);
  const image = (detail && detail.poster) || params.poster || "";
  const tags = detail && Array.isArray(detail.tags) ? detail.tags.slice(0, 8).join(" · ") : "";
  const meta = detail
    ? [detail.runtime ? detail.runtime + " min" : "", detail.year || ""].filter(Boolean).join(" · ")
    : "";

  const lines = [
    { type: "Text", text: title, style: "h4" },
    detail
      ? meta
        ? { type: "Text", text: meta, style: "caption", color: "muted" }
        : null
      : { type: "Skeleton", shape: "line", lines: 1 },
    detail && tags ? { type: "Text", text: tags, style: "caption", color: "muted" } : null,
    detail && detail.error
      ? { type: "MaterialBanner", role: "warning", text: String(detail.error).slice(0, 200), textEn: String(detail.error).slice(0, 200) }
      : null,
    {
      type: "ElevatedButton",
      labelText: t("Reproducir", "Play"),
      labelTextEn: "Play",
      icon: "play",
      onPressed: { go: { play: { ref: id, kind: "movie", id, title, adult: true } } },
    },
    {
      type: "Text",
      text: t("Se abre en el reproductor de Kino.", "It opens in Kino's player."),
      style: "caption",
      color: "muted",
    },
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
        labelText: t("Atrás", "Back"),
        labelTextEn: "Back",
        onPressed: { event: "back" },
      },
    },
    body: {
      type: "SingleChildScrollView",
      children: [
        {
          type: "Column",
          children: [
            image
              ? {
                  type: "Image",
                  url: image,
                  aspect: "16:9",
                  fit: "cover",
                  alt: title.slice(0, 120),
                  fallback: { type: "Stack", color: "surfaceVariant", children: [{ type: "Skeleton", shape: "block", height: 120 }] },
                }
              : { type: "Skeleton", shape: "block", height: 200 },
            { type: "Column", padding: 16, gap: 12, children: lines },
          ],
        },
      ],
    },
  };
}

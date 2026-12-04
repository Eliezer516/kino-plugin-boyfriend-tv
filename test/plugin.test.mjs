// Pruebas sin conexión: cada respuesta sale de test/fixtures.json, una grabación de
// intercambios reales con el sitio. Ninguna prueba abre la red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validate } from "../sdk/validate.mjs";
import { validateManifest } from "../sdk/contract.mjs";
import { createKino } from "../sdk/kino-shim.mjs";
import { loadPlugin } from "../sdk/sandbox.mjs";
import { checkScreenAnswer, checkScreenTree, fakeScreenContext, fakeScreenEvent } from "../sdk/screen.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(root, "test", "fixtures.json");
const ID = /^[A-Za-z0-9._~-]{1,128}$/;

const manifest = validateManifest(readFileSync(join(root, "kino-plugin.json"), "utf8")).manifest;

// Una capacidad del manifiesto a través del kit, con el contrato aplicado.
async function run(fn, ...args) {
  const result = await validate(root, { run: fn, args, replay: fixtures });
  assert.deepEqual(result.problems, [], "el kit no reporta problemas en " + fn);
  assert.deepEqual(result.drops, [], "Kino no descarta nada de " + fn);
  return result.output;
}

// Para las pantallas: el plugin cargado en un kino de mentira, sobre la misma grabación.
const work = mkdtempSync(join(tmpdir(), "kino-boyfriend-"));
const { kino } = createKino(manifest, {
  config: {},
  replay: fixtures,
  secretsFile: join(work, "secrets.json"),
  storageFile: join(work, "storage.json"),
  cookiesFile: join(work, "cookies.json"),
});
globalThis.kino = kino;
const { plugin } = await loadPlugin(join(root, "plugin.js"), kino);

const screenOptions = { apiVersion: 19, allowSeries: false, settings: [] };

async function draw(state, route = { name: "main", params: {} }) {
  const raw = await plugin.screen(fakeScreenContext({ state, route }));
  const checked = checkScreenTree(raw, "es", undefined, screenOptions);
  assert.deepEqual(checked.dropped, [], "Kino no descarta ningún nodo de la pantalla");
  assert.ok(checked.tree, "la pantalla es válida");
  return { raw, tree: checked.tree };
}

async function event(name, extra = {}) {
  const answer = await plugin.screenEvent(fakeScreenEvent(name, extra));
  const checked = checkScreenAnswer(answer, "es", screenOptions);
  assert.deepEqual(checked.dropped, [], "Kino no descarta nada de la respuesta a " + name);
  return checked.answer;
}

test("el manifiesto cumple el contrato", () => {
  assert.equal(manifest.entry, "plugin.js");
  assert.equal(manifest.icon, "icon.png");
  assert.notEqual(manifest.debug, true, "sin \"debug\" encendido de entrada");
  assert.equal(manifest.apiVersion, 6);
  assert.ok(manifest.hosts.includes("www.boyfriend.tv"));
  assert.ok(manifest.hosts.includes("cdn.boyfriend.tv"));
  assert.ok(manifest.streamHosts === "any", "los segmentos viven en CDN que cambian");
});

test("home devuelve tres filas con vínculo a «Ver más»", async () => {
  const rows = await run("home");
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.ok(row.id);
    assert.ok(row.title);
    assert.equal(row.genre, "peliculas");
    assert.ok(row.ref, "cada fila tiene su Ver más");
    assert.ok(row.items.length > 0 && row.items.length <= 60);
    const item = row.items[0];
    assert.match(item.id, ID);
    assert.equal(item.ref, item.id);
    assert.equal(item.kind, "movie");
    assert.equal(item.adult, true);
    assert.match(item.poster, /^https:\/\//);
  }
});

test("browse pagina con el cursor", async () => {
  const page = await run("browse", "nuevo", "2");
  assert.ok(page.items.length > 0);
  assert.equal(page.next, "3");
  assert.match(page.items[0].id, ID);
});

test("resolve entrega la lista HLS del video", async () => {
  const stream = await run("resolve", "1769784");
  assert.match(stream.url, /^https:\/\/cdn\.boyfriend\.tv\/key=/);
  // La extensión decide el reproductor en Android: tiene que ser la lista de calidad, no el maestro ".mp4".
  assert.ok(stream.url.endsWith(".m3u8"), "la URL termina en .m3u8");
  assert.equal(stream.mime, "application/vnd.apple.mpegurl");
  assert.equal(stream.drm, null);
});

test("la portada dibuja el mosaico con una sola barra", async () => {
  const state = {
    tab: "nuevo",
    shown: 1,
    page: 1,
    ended: false,
    items: [
      {
        id: "1769784",
        ref: "1769784",
        title: "Un video",
        kind: "movie",
        adult: true,
        poster: "https://cdn77-t.boyfriendtv.com/a.jpg",
        runtimeMinutes: 43,
      },
    ],
  };
  const { raw, tree } = await draw(state);
  assert.equal(tree.type, "scaffold");
  assert.equal(tree.appBar.mergeWithKinoBar, true);
  assert.equal(raw.appBar.dense, true, "la barra es la compacta");
  assert.equal(tree.appBar.bottom.type, "tabs");
  assert.equal(tree.appBar.bottom.tabs.length, 3);
  const cards = tree.body.children[0].children[0].children;
  assert.equal(cards.length, 1);
  assert.equal(cards[0].onTap.event.name, "card");
});

test("open carga la primera página y card apila el detalle", async () => {
  const loaded = await event("open", { state: {}, route: { name: "main", params: {} } });
  assert.ok(loaded.state.items.length > 0);
  assert.equal(loaded.state.items[0].adult, true);
  assert.ok(loaded.state.shown >= 1);

  const pushed = await event("card", { arg: loaded.state.items[0].id, state: loaded.state });
  assert.equal(pushed.route.push, "detail");
  assert.equal(pushed.route.params.id, loaded.state.items[0].id);

  const popped = await event("back", { state: loaded.state });
  assert.equal(popped.route.pop, true);
});

test("el detalle se dibuja con su regreso y su botón de reproducir", async () => {
  const { raw, tree } = await draw({}, { name: "detail", params: { id: "1769784", title: "Un video" } });
  assert.equal(tree.appBar.mergeWithKinoBar, true);
  assert.equal(raw.appBar.dense, true, "la barra es la compacta");
  assert.equal(tree.appBar.leading.onTap.event.name, "back");
  assert.match(JSON.stringify(tree), /"play"/);
});

test("el detalle carga sus datos con open", async () => {
  const answer = await event("open", { state: {}, route: { name: "detail", params: { id: "1769784" } } });
  assert.equal(answer.state.detail.id, "1769784");
  assert.ok(answer.state.detail.title.length > 5);
  assert.ok(answer.state.detail.tags.length > 0);
});

test("cambiar de pestaña recarga la lista", async () => {
  const answer = await event("tab", {
    value: "populares",
    state: { tab: "nuevo", items: [], shown: 0 },
    route: { name: "main", params: {} },
  });
  assert.equal(answer.state.tab, "populares");
  assert.ok(answer.state.items.length > 0);
});

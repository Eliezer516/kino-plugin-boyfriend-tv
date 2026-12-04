# Boyfriend TV para Kino

Plugin de [Kino](https://kinotvapp.github.io/kino-plugins/) que trae el catálogo de
[boyfriend.tv](https://www.boyfriend.tv/) al celular y al televisor: lo más nuevo, lo más popular y lo
mejor valorado, con su pantalla propia dentro de la app.

**Todo el contenido es para adultos.** Kino lo muestra solo si la persona desbloqueó el código +18 en
Ajustes ▸ Control parental, y el plugin marca cada título como `adult: true`.

## Qué hace

- Tres filas en el Inicio de Kino, cada una con su «Ver más» paginado.
- Una pantalla propia con tres pestañas (Nuevo, Populares, Mejor valorados) y un mosaico de portadas;
  cada tarjeta abre el detalle del video dentro del plugin, con su botón **Reproducir**.
- Reproduce el video desde el CDN abierto del sitio (HLS, sin cifrado ni DRM).
- Permite **descargar** los videos para verlos sin conexión (Kino lo hace con su propio descargador).

## Lo que no puede hacer

- **Buscar.** El buscador del sitio (`/search/`, `/main-search/`, las páginas de etiquetas) responde con
  el control de Cloudflare («Just a moment…»), que exige un navegador con JavaScript. Kino no lo puede
  resolver y el plugin no intenta saltárselo: por eso no declara la capacidad `search`.
- **Entrar con una cuenta.** La página de inicio de sesión también está detrás de ese control, y varios
  videos solo se ven con cuenta. Cuando el plugin abre uno de esos, Kino muestra «ese video necesita una
  cuenta del sitio».

## Cómo se instala

1. El repositorio tiene que ser **público** y llevar el tema `kino-plugin` (sin eso, Kino no lo encuentra).
2. En el celular: menú ☰ → **Plugins** → botón **+**.
   En el televisor: **Ajustes** → **Plugins** → **Agregar**.
3. Escribe `Eliezer516/kino-plugin-boyfriend-tv` → **Agregar** → lee la hoja → **Instalar**.

La hoja de instalación avisa en rojo que el plugin «puede reproducir video desde cualquier servidor que
indique»: es porque los pedazos del video salen de varios CDN del sitio que cambian de dirección.

## Cómo se actualiza

Sube `version` en `kino-plugin.json` (por ejemplo `1.0.1`), vuelve a compilar y publica. Una versión igual
o menor nunca le llega a nadie.

## Estructura

```
src/plugin.js    las funciones que Kino llama (home, browse, resolve, screen, screenEvent)
src/site.js      las peticiones al sitio y el análisis de sus páginas
src/screens.js   el árbol de la pantalla (portada y detalle)
src/i18n.js      los textos que arma el código, en español o inglés
plugin.js        el bundle que Kino carga (generado, va en el repositorio)
sdk/             el kit de pruebas de Node
test/            la prueba sin conexión y su grabación del sitio
```

Comandos:

```
npm install            # una vez: trae esbuild
npm run build          # src/ → plugin.js
npm run check:built    # falla si plugin.js no coincide con src/
npm test               # pruebas sin conexión, desde test/fixtures.json
node sdk/validate.mjs .
node sdk/run.mjs . home
node sdk/run.mjs . screen
```

## Aviso

Este plugin no aloja ni copia contenido: solo lee las páginas públicas del sitio y le entrega a Kino la
dirección del video, igual que el navegador. Quien lo instala responde por el uso que le da.

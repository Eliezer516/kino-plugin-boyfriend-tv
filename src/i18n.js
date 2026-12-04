// Kino is in Spanish (Bogotá) unless the person picked English. From Kino 0.9.54
// kino.lang may be "en-US"; before that it is always "es-CO".
export function english() {
  const lang = typeof kino === "object" && kino && typeof kino.lang === "string" ? kino.lang : "es-CO";
  return lang.toLowerCase().indexOf("en") === 0;
}

// Every text the code builds (row titles, screen labels, toasts) goes through here.
export function t(es, en) {
  return english() ? en : es;
}

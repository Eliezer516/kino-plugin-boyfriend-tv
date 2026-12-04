// Comprueba que plugin.js es exactamente lo que produce `npm run build` desde src/.
// Si alguien editó el bundle a mano, esto falla y dice qué hacer.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(tmpdir(), "kino-build-"));
const out = join(work, "plugin.js");

execFileSync(
  process.execPath,
  [
    join(root, "node_modules", "esbuild", "bin", "esbuild"),
    join(root, "src", "plugin.js"),
    "--bundle",
    "--format=esm",
    "--target=es2020",
    "--outfile=" + out,
  ],
  { stdio: "inherit" }
);

const built = readFileSync(out, "utf8").replace(/\r\n/g, "\n");
const shipped = readFileSync(join(root, "plugin.js"), "utf8").replace(/\r\n/g, "\n");

if (built !== shipped) {
  console.error("✗ plugin.js no coincide con src/: ejecuta `npm run build` y vuelve a intentarlo.");
  process.exit(1);
}
console.log("✓ plugin.js coincide con src/");

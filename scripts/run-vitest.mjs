// Ejecuta Vitest con la letra de unidad normalizada en Windows (hallazgo D-6).
//
// Node cachea los módulos por ruta exacta. Si la terminal abre el proyecto como `c:\...`
// (VS Code lo hace) y Vitest resuelve sus propios módulos como `C:\...`, cada archivo de
// prueba importa una segunda instancia de `vitest` sin estado y todas las suites fallan con
// "Cannot read properties of undefined (reading 'config')". Relanzar el proceso con el
// directorio normalizado deja una sola instancia. En Linux y macOS no cambia nada.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

export function normalizeDriveLetter(value) {
  return value.replace(/^([a-z]):/, (_, drive) => `${drive.toUpperCase()}:`);
}

const cwd = normalizeDriveLetter(process.cwd());
const require = createRequire(path.join(cwd, "package.json"));
const vitestBin = normalizeDriveLetter(
  path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs"),
);

const result = spawnSync(process.execPath, [vitestBin, ...process.argv.slice(2)], {
  cwd,
  stdio: "inherit",
  env: process.env,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);

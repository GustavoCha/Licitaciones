import { fileURLToPath } from "node:url";
import path from "node:path";

import { defineConfig } from "vitest/config";

// En Windows la ruta puede llegar como `c:\...` o `C:\...` según cómo se abrió la terminal.
// `npm test` pasa por scripts/run-vitest.mjs, que relanza Vitest con la letra normalizada
// (hallazgo D-6); aquí se normaliza también la raíz para que el alias `@` sea consistente.
function normalizeDriveLetter(value: string): string {
  return value.replace(/^([a-z]):/, (_, drive: string) => `${drive.toUpperCase()}:`);
}

const rootDir = normalizeDriveLetter(fileURLToPath(new URL(".", import.meta.url)));

export default defineConfig({
  root: rootDir,
  resolve: {
    alias: {
      "@": path.join(rootDir, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/db/**/*.test.ts"],
    coverage: {
      reporter: ["text", "json", "html"],
    },
  },
});

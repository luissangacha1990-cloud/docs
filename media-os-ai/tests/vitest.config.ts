import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["database/**/*.test.ts", "worker/**/*.test.ts"],
    // Las pruebas comparten una base de datos: se ejecutan en serie.
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});

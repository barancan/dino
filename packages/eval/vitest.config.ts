import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.eval.ts"],
    // Scaffold: M5 adds the tests. Until then an empty suite must not fail the workspace.
    passWithNoTests: true,
  },
  resolve: { alias: { "@": new URL("./src/", import.meta.url).pathname } },
});

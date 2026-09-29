import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "evals/**/*.test.ts"],
    coverage: { provider: "v8", include: ["src/**"] },
  },
  resolve: { alias: { "@": new URL("./src/", import.meta.url).pathname } },
});

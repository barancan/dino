import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    // Default is node. Component tests opt in per file with the docblock
    //   // @vitest-environment jsdom
    // which keeps the fast pure-TS suites (surface, resolver, packs) out of jsdom.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "evals/**/*.test.ts"],
    coverage: { provider: "v8", include: ["src/**"] },
  },
  resolve: { alias: { "@": new URL("./src/", import.meta.url).pathname } },
});

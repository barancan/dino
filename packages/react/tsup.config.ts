import { defineConfig } from "tsup";

// Development resolves `src` through the package `exports`; publishing uses
// `publishConfig.exports`, which points here. Keep the entry list in step with it.
export default defineConfig({
  entry: ["src/index.ts", "src/primitives/index.ts"],
  format: ["esm"],
  dts: false, // declarations: tsc -p tsconfig.build.json (TS 7 emits them; tsup's dts step cannot drive TS 7)
  sourcemap: true,
  clean: true,
  target: "es2022",
  external: [/^@dino\//, "react", "react-dom", "zod", "@anthropic-ai/sdk", "@typesafe-ai/sdk"],
  onSuccess: "cp src/theme.css src/styles.css dist/",
});

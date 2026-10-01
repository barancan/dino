import { defineConfig } from "tsup";
export default defineConfig({ entry: ["src/index.ts"], format: ["esm"], dts: false, // declarations: tsc -p tsconfig.build.json (TS 7 emits them; tsup's dts step cannot drive TS 7)
  sourcemap: true, clean: true, target: "es2022", external: [/^@dino\//, "zod"] });

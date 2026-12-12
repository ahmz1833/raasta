import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/code.ts"],
  format: ["esm"],
  dts: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  external: [/^@raasta\//],
});

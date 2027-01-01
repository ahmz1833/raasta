import { defineConfig } from "vitest/config";

const pkg = (name: string, environment: "node" | "jsdom") => ({
  extends: true as const,
  test: {
    name,
    root: `packages/${name}`,
    environment,
    // Large-document tests are CPU-bound; shared CI runners need headroom.
    testTimeout: 30_000,
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
});

export default defineConfig({
  test: {
    projects: [
      pkg("core", "node"),
      pkg("renderer", "jsdom"),
      pkg("export", "node"),
      pkg("source", "jsdom"),
      pkg("wysiwyg", "jsdom"),
      pkg("editor", "jsdom"),
      pkg("react", "jsdom"),
      { test: { name: "docs", root: "apps/docs", include: ["*.test.ts"] } },
      { test: { name: "notes", root: "apps/notes", include: ["src/**/*.test.ts"] } },
      "apps/vscode",
    ],
  },
});

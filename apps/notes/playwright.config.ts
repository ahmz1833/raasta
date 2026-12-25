import { defineConfig } from "@playwright/test";
const containerURL = process.env.NOTES_CONTAINER_URL;

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: containerURL ?? "http://127.0.0.1:4187",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: containerURL
    ? undefined
    : {
        command: "pnpm preview --host 127.0.0.1 --port 4187 --strictPort --bypass-lock",
        url: "http://127.0.0.1:4187",
      },
});

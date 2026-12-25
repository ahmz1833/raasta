import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://127.0.0.1:4187',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: 'pnpm preview --host 127.0.0.1 --port 4187 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4187',
  },
})

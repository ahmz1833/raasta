import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const pwaEnabled = process.env.NOTES_PWA !== "false";

export default defineConfig({
  define: {
    __NOTES_PWA__: JSON.stringify(pwaEnabled),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [
    tailwindcss(),
    react(),
    VitePWA({
      disable: !pwaEnabled,
      registerType: "prompt",
      manifest: {
        name: "Raasta Notes",
        short_name: "Raasta",
        theme_color: "#215c4e",
        background_color: "#ffffff",
        display: "standalone",
        start_url: ".",
        scope: ".",
        icons: [192, 512].map((size) => ({
          src: "icon-" + size + ".png",
          sizes: size + "x" + size,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff,woff2,ttf}"],
        // Settings downloads these fonts on demand and stores the selected faces in IndexedDB.
        globIgnores: [
          "**/{Vazir,roboto,open-sans,estedad,fira-code,inter,jetbrains-mono,parastoo,source-serif-4,vazirmatn,IRANSansX,RecMonoCasual}-*.{woff2,ttf}",
        ],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
});

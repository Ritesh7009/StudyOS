import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "StudyOS",
        short_name: "StudyOS",
        description: "Turn scattered content into structured learning.",
        start_url: "/",
        display: "standalone",
        theme_color: "#111111",
        background_color: "#111111",
        icons: [192, 512].map((n) => ({
          src: "/icon-" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,woff2,webp,svg,png}"],
        navigateFallbackDenylist: [/^\/api/, /^\/health/],
      },
    }),
  ],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});

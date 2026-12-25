import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    {
      name: "disable-hmr-client-connect",
      apply: "serve",
      transform(code, id) {
        if (id.includes("vite/dist/client/client.mjs")) {
          return code.replace(
            "transport.connect(createHMRHandler(handleMessage));",
            "/* HMR disabled */",
          );
        }
      },
    },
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
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{html,js,css,woff2,webp,svg,png}"],
        navigateFallbackDenylist: [/^\/api/, /^\/health/],
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    hmr: false,
  },
});

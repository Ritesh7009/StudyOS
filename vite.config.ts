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
        name: "Currio",
        short_name: "Currio",
        description:
          "A personal learning workspace that transforms scattered educational content into structured courses, personalized learning paths, study plans and measurable progress.",
        start_url: "/",
        display: "standalone",
        theme_color: "#1E2138",
        background_color: "#1E2138",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // Keep each deployed app shell and its lazy chunks together.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{html,js,css,woff2,webp,svg,png}"],
        // Prefer the current HTML online; retain an offline app-shell fallback.
        navigateFallback: null,
        directoryIndex: null,
        cleanURLs: false,
        cleanupOutdatedCaches: true,
        runtimeCaching: [{
          urlPattern: ({ request, url, sameOrigin }) => sameOrigin && request.mode === "navigate" && !/^\/(assets|api|health)(\/|$)/.test(url.pathname),
          handler: "NetworkOnly",
          options: { precacheFallback: { fallbackURL: "/index.html" } },
        }],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes("/@firebase/firestore/")) return "firestore";
          if (id.includes("/@firebase/auth/")) return "auth-sdk";
          if (id.includes("/node_modules/react-dom/")) return "react-dom";
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    hmr: false,
  },
});

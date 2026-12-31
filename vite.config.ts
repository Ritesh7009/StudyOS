import { version } from "./package.json";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    {
      name: "currio-release",
      transformIndexHtml() {
        return [{ tag: "meta", attrs: { name: "application-version", content: version } }];
      },
    },
    {
      name: "exclude-aistudio-attachments",
      apply: "build",
      closeBundle() {
        rmSync(resolve("dist/assets/aistudio"), { recursive: true, force: true });
      },
    },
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
        theme_color: "#18181B",
        background_color: "#FAFAFA",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Keep each deployed app shell and its lazy chunks together.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{html,js,css,woff2,svg,png}"],
        globIgnores: ["**/assets/aistudio/**", "alpine.webp", "lake.webp", "coast.webp"],
        // Prefer the current HTML online; retain an offline app-shell fallback.
        navigateFallback: null,
        directoryIndex: null,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /^\/api(\/|$)/.test(url.pathname),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ request, url, sameOrigin }) =>
              sameOrigin &&
              request.mode === "navigate" &&
              !/^\/(assets|api|health)(\/|$)/.test(url.pathname),
            handler: "NetworkOnly",
            options: { precacheFallback: { fallbackURL: "/index.html" } },
          },
          {
            urlPattern: ({ request, sameOrigin }) =>
              sameOrigin && request.destination === "image",
            handler: "CacheFirst",
            options: {
              cacheName: "currio-images",
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "google-fonts-stylesheets",
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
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

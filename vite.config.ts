// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  // Railway starts a Node listener. Keep the existing preset for other hosts.
  ...(process.env.RAILWAY_ENVIRONMENT_ID ? { nitro: { preset: "node-server" } } : {}),
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      VitePWA({
        strategies: "generateSW",
        registerType: "autoUpdate",
        injectRegister: null,
        manifest: false,
        filename: "sw.js",
        outDir: "dist/client",
        devOptions: { enabled: false },
        workbox: {
          globPatterns: ["**/*.{js,css,svg,png,ico,webmanifest,woff2}"],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({request,url,sameOrigin}) => sameOrigin && request.mode === "navigate" && (/^\/(?:practice\/\d+\/(?:reading|vocabulary|grammar|listening|speaking|writing)|grade-11(?:\/\d+\/(?:reading|vocabulary|grammar|listening|speaking|writing))?|grade-12|progress|exam-builder)?\/?$/.test(url.pathname)),
              handler: "NetworkFirst",
              options: {
                cacheName: "academy-textbook-pages-v1",
                networkTimeoutSeconds: 4,
                cacheableResponse: {statuses:[200]},
                plugins: [{cacheKeyWillBeUsed: async ({request}) => {const url = new URL(request.url);url.searchParams.sort();return url.href;}}],
              },
            },
            {
              urlPattern: ({ request, url }) =>
                request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
              handler: "NetworkFirst",
              options: {
                cacheName: "pages",
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 60 },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
              handler: "CacheFirst",
              options: { cacheName: "assets", expiration: { maxEntries: 300 } },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/audio/"),
              handler: "CacheFirst",
              options: {
                cacheName: "lesson-audio",
                rangeRequests: true,
                cacheableResponse: { statuses: [200] },
                expiration: { maxEntries: 30 },
              },
            },
          ],
        },
      }),
      {
        name: "academy-worker-delivery",
        apply: "build",
        enforce: "post",
        closeBundle: {
          order: "post",
          sequential: true,
          handler() {
            // Nitro packages public assets separately from Vite's client output.
            // Copy only generated worker artifacts, not server code or source maps.
            const source = resolve("dist/client");
            if (!existsSync(resolve(source, "sw.js"))) return;
            for (const destination of [resolve(".output/public"), resolve("dist/public")]) {
              if (!existsSync(destination)) continue;
              mkdirSync(destination, { recursive: true });
              for (const file of readdirSync(source)) {
                if (file === "sw.js" || /^workbox-[a-zA-Z0-9_-]+\.js$/.test(file))
                  copyFileSync(resolve(source, file), resolve(destination, file));
              }
            }
          },
        },
      },
    ],
  },
});

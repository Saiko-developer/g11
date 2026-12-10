import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import tsconfigPaths from "vite-tsconfig-paths";

function validatePublicSupabaseKey(): Plugin {
  return {
    name: "validate-public-supabase-key",
    config(config, { mode }) {
      const envDir =
        typeof config.envDir === "string" ? config.envDir : (config.root ?? process.cwd());
      const env = loadEnv(mode, envDir, "VITE_SUPABASE_");
      const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
      if (!key || key.startsWith("sb_publishable_")) return;
      const parts = key.split(".");
      if (parts.length === 3) {
        try {
          const claims: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
          if (claims && typeof claims === "object" && "role" in claims && claims.role === "anon") {
            return;
          }
        } catch {
          // Reject malformed and non-publishable credentials without printing them.
        }
      }
      throw new Error(
        "VITE_SUPABASE_PUBLISHABLE_KEY requires a publishable key or legacy anon key.",
      );
    },
  };
}

export default defineConfig({
  resolve: { dedupe: ["react", "react-dom", "@tanstack/react-router"] },
  plugins: [
    validatePublicSupabaseKey(),
    tsconfigPaths(),
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
      router: { routeFileIgnorePattern: "\\.test\\.[jt]sx?$" },
    }),
    react(),
    ...VitePWA({
      strategies: "generateSW",
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      filename: "sw.js",
      outDir: ".output/public",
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
            urlPattern: ({ request, url }) =>
              request.mode === "navigate" &&
              !url.pathname.startsWith("/~oauth") &&
              !url.pathname.startsWith("/api/") &&
              !url.searchParams.has("code"),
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
    }).map((plugin) => ({
      ...plugin,
      // Nitro fingerprints public assets after the client build. Avoid rewriting sw.js afterward.
      applyToEnvironment: (environment: { name: string }) => environment.name === "client",
    })),
    nitro({ preset: "node-server", plugins: ["./server/audio-ranges.ts"] }),
  ],
});

import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import type { Plugin } from "vite";

const revision = (content: string | Uint8Array) =>
  createHash("sha256").update(content).digest("hex").slice(0, 24);

function offlineAssets(): Plugin {
  return {
    name: "academy-offline-assets",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const entry = Object.values(bundle).find(
          (file) =>
            file.type === "chunk" &&
            file.isEntry &&
            file.facadeModuleId?.endsWith("/src/client.tsx"),
        );
        if (!entry) this.error("The offline shell requires the Academy browser entry.");
        const shell =
          '<!doctype html><html lang="en" data-academy-offline-shell><head>' +
          '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
          "<title>Sayar Owl Academy</title></head><body>" +
          '<script type="module" src="/' +
          entry.fileName +
          '"></script></body></html>';
        const assets: Record<string, string> = { "/offline-shell.html": revision(shell) };
        const audio: Record<string, string> = {};
        for (const file of Object.values(bundle)) {
          if (!file.fileName.startsWith("assets/") || file.fileName.endsWith(".map")) continue;
          const target = file.fileName.endsWith(".mp3") ? audio : assets;
          target["/" + file.fileName] = revision(file.type === "asset" ? file.source : file.code);
        }
        for (const file of readdirSync("public", { recursive: true, withFileTypes: true })) {
          if (!file.isFile()) continue;
          const path = file.parentPath + "/" + file.name;
          const url = path.slice("public".length);
          if (url.endsWith(".mp3")) {
            audio[url] = revision(readFileSync(path));
          } else if (
            url.startsWith("/grade11/") ||
            url.startsWith("/textbook/") ||
            /^\/(?:favicon|icon-|manifest\.|lesson-owl)/.test(url)
          ) {
            assets[url] = revision(readFileSync(path));
          }
        }
        const worker = readFileSync("scripts/offline-worker.js", "utf8");
        const manifest = JSON.stringify(assets);
        this.emitFile({ type: "asset", fileName: "offline-shell.html", source: shell });
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source:
            "const ASSETS = " +
            manifest +
            ";\nconst AUDIO = " +
            JSON.stringify(audio) +
            ";\nconst VERSION = " +
            JSON.stringify(revision(manifest + JSON.stringify(audio) + worker)) +
            ";\n" +
            worker,
        });
      },
    },
  };
}

export default defineConfig({
  ...(process.env.RAILWAY_ENVIRONMENT_ID ? { nitro: { preset: "node-server" } } : {}),
  tanstackStart: { client: { entry: "client" }, server: { entry: "server" } },
  vite: { plugins: [offlineAssets()] },
});

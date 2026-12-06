import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { runtimeEnvironmentKeys } from "./lib/runtime-config.server.ts";
import vercel from "./vercel.json" with { type: "json" };

export default defineConfig(({ command, mode, isPreview }) => {
  if (command === "serve") {
    const local = loadEnv(mode, process.cwd(), [...runtimeEnvironmentKeys]);
    for (const key of runtimeEnvironmentKeys) {
      if (process.env[key] === undefined && local[key] !== undefined) process.env[key] = local[key];
    }
  }

  return {
    resolve: {
      alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
    },
    plugins: [
      tanstackStart(),
      (command === "build" || isPreview) && mode !== "test" && nitro(mode === "vercel"
        ? { preset: "vercel", vercel: { config: { version: 3, crons: vercel.crons } } }
        : { preset: "node-server" }),
      react(),
      tailwindcss(),
    ],
  };
});

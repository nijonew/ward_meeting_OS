import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.TZ ??= "Pacific/Auckland";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*oracle*.test.ts"] },
});

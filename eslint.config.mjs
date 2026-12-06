import oracles from "@tanstack/eslint-plugin-oracles";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  oracles.configs.recommended,
  oracles.configs.production,
  {
    files: ["lib/**/*.ts"],
    plugins: { oracle: oracles },
    rules: { "oracle/probe-form": "error" },
  },
  {
    files: ["src/routes/__root.tsx"],
    rules: { "@next/next/no-head-element": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "dist/**",
    "src/routeTree.gen.ts",
  ]),
]);

export default eslintConfig;

import oracles from "@tanstack/eslint-plugin-oracles";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig([
  tseslint.configs.recommended,
  {
    files: ["**/*.tsx", "**/*.ts"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  oracles.configs.recommended,
  oracles.configs.production,
  {
    files: ["lib/**/*.ts"],
    plugins: { oracle: oracles },
    rules: { "oracle/probe-form": "error" },
  },
  {
    files: ["src/**/*.{ts,tsx}", "lib/**/*.ts", "components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["next", "next/**"], message: "Use the TanStack Start or Router API for this feature." }],
      }],
    },
  },
  globalIgnores(["dist/**", ".output/**", ".vercel/**", "src/routeTree.gen.ts"]),
]);

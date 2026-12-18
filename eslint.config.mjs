import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Hasil generate Drizzle dan berkas unggahan.
    "drizzle/**",
    "storage/**",
    // Hasil uji Playwright (laporan HTML, trace, log server).
    "e2e/.hasil/**",
  ]),
]);

export default eslintConfig;

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Hanya DATABASE_URL_TEST yang diambil dari .env.local (untuk tes MySQL); variabel lain tidak ikut dimuat
// supaya tes tidak pernah menyentuh database aplikasi.
if (!process.env.DATABASE_URL_TEST && existsSync(".env.local")) {
  const url = parseEnv(readFileSync(".env.local", "utf8")).DATABASE_URL_TEST;
  if (url) process.env.DATABASE_URL_TEST = url;
}

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
  },
});

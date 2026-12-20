import { defineConfig, devices } from "@playwright/test";
import { PORT_E2E } from "./e2e/lingkungan";

// Uji end-to-end (smoke alur utama, aksesibilitas axe, responsif 390/768). Jalankan: `npm run test:e2e`.
// Server: e2e/server.mjs mengosongkan database *_e2e, migrasi, seed, lalu `next start` dari hasil `next build`.
// Peramban: Chrome yang terpasang (channel "chrome"); set PW_CHANNEL= (kosong) untuk memakai Chromium bawaan
// Playwright (`npx playwright install chromium`).
const channel = process.env.PW_CHANNEL ?? "chrome";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.hasil/test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "e2e/.hasil/laporan", open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT_E2E}`,
    ...(channel ? { channel } : {}),
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "beranda-hero", testMatch: /beranda-hero\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "beranda-memuat", testMatch: /beranda-memuat\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "gerak", testMatch: /gerak\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "daftar-terlihat", testMatch: /daftar-terlihat\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "alur", testMatch: /alur\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "aksesibilitas", testMatch: /aksesibilitas\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "performa", testMatch: /performa\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    { name: "responsif", testMatch: /responsif\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
  ],
  webServer: {
    command: "node e2e/server.mjs",
    url: `http://localhost:${PORT_E2E}/`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});

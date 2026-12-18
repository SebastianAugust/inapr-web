// Konstanta bersama konfigurasi Playwright, server uji, dan spec. Nilai rahasia uji dibuat acak per jalan oleh
// e2e/server.mjs dan disimpan di e2e/.hasil/akun.json (diabaikan git).
export const PORT_E2E = Number(process.env.E2E_PORT ?? 3200);
export const FOLDER_HASIL = "e2e/.hasil";
export const LOG_SERVER = `${FOLDER_HASIL}/server.log`;
export const BERKAS_AKUN = `${FOLDER_HASIL}/akun.json`;

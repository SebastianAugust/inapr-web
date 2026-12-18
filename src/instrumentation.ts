// Dipanggil Next sekali saat instance server dimulai, sebelum menerima permintaan (Next 16: instrumentation.ts,
// fungsi register). Di produksi: periksa environment wajib dan gagal dengan pesan yang menyebut nama variabel.
// Tidak berjalan saat `next build` (NEXT_PHASE) supaya build tidak butuh variabel database atau rahasia.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { pastikanEnvProduksi } = await import("./lib/env-produksi");
  pastikanEnvProduksi();
}

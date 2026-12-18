/**
 * Keadaan memuat halaman panel admin (fallback Suspense): kerangka berwarna sidebar + area isi, supaya tidak ada
 * layar kosong saat sesi dan data diperiksa di server.
 */
export function MemuatAdmin() {
  return (
    <div role="status" aria-busy="true" className="flex min-h-dvh bg-admin-latar">
      <div aria-hidden="true" className="hidden w-[280px] shrink-0 bg-[image:var(--latar-admin-samping)] lg:block" />
      <div className="flex flex-1 items-center justify-center">
        <span className="eyebrow text-teks-sekunder">Memuat…</span>
      </div>
    </div>
  );
}

'use client'

// Galat di dalam panel (mis. database mati saat memeriksa sesi/memuat data): ditampilkan di area konten, tanpa detail teknis.
export default function PanelError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section className="adm-panel" role="alert" aria-labelledby="panel-error-title">
      <h1 id="panel-error-title">Layanan sedang tidak tersedia</h1>
      <p className="adm-muted">Data tidak dapat dimuat saat ini. Silakan coba lagi beberapa saat lagi.</p>
      <button type="button" className="adm-button adm-button-inline" onClick={() => retry()}>
        Coba lagi
      </button>
    </section>
  )
}

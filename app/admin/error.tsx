'use client'

// Batas galat area admin (mis. database tidak tersedia saat memeriksa sesi). Tanpa detail teknis.
export default function AdminError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="adm-center">
      <section className="adm-card" role="alert" aria-labelledby="admin-error-title">
        <p className="adm-brand">INAPR · Admin</p>
        <h1 id="admin-error-title">Layanan sedang tidak tersedia</h1>
        <p className="adm-muted">Silakan coba lagi beberapa saat lagi.</p>
        <button type="button" className="adm-button" onClick={() => retry()}>
          Coba lagi
        </button>
      </section>
    </main>
  )
}

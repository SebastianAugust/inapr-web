import type { Metadata } from 'next'
import Link from 'next/link'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Masuk' }

// Halaman statis: tidak membaca cookie. Formulir mengirim ke POST /api/admin/login (lihat login-form.tsx).
export default function AdminLoginPage() {
  return (
    <main className="adm-center">
      <section className="adm-card" aria-labelledby="login-title">
        <p className="adm-brand">INAPR</p>
        <h1 id="login-title">Masuk admin</h1>
        <LoginForm />
        <p className="adm-note">
          <Link href="/admin/lupa-sandi">Lupa kata sandi?</Link>
        </p>
        <noscript>
          <p className="adm-note">Aktifkan JavaScript untuk masuk.</p>
        </noscript>
      </section>
    </main>
  )
}

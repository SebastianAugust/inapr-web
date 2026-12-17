import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { Suspense } from 'react'
import { isPasswordResetAvailable, RESET_UNAVAILABLE_MESSAGE } from '@/lib/auth/password-reset'
import { ForgotForm } from './forgot-form'

export const metadata: Metadata = { title: 'Lupa kata sandi' }

// Tanpa sesi (lihat isPublicAdminPath). Ketersediaan (SMTP + APP_ORIGIN) dibaca saat permintaan, bukan saat build.
export default function ForgotPasswordPage() {
  return (
    <main className="adm-center">
      <section className="adm-card" aria-labelledby="forgot-title">
        <p className="adm-brand">INAPR</p>
        <h1 id="forgot-title">Lupa kata sandi</h1>
        <Suspense fallback={<p className="adm-note">Memuat…</p>}>
          <ForgotBody />
        </Suspense>
        <p className="adm-note">
          <Link href="/admin/login">Kembali ke halaman masuk</Link>
        </p>
      </section>
    </main>
  )
}

async function ForgotBody() {
  await connection()
  if (!isPasswordResetAvailable()) {
    return (
      <p className="adm-message" role="status">
        {RESET_UNAVAILABLE_MESSAGE}
      </p>
    )
  }
  return (
    <>
      <p className="adm-note">Masukkan email akun admin Anda. Bila terdaftar, kami kirim tautan untuk membuat kata sandi baru.</p>
      <ForgotForm />
      <noscript>
        <p className="adm-note">Aktifkan JavaScript untuk melanjutkan.</p>
      </noscript>
    </>
  )
}

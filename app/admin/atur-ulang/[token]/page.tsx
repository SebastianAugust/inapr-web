import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { isResetTokenValid, RESET_INVALID_MESSAGE } from '@/lib/auth/password-reset'
import { PASSWORD_MIN_LENGTH } from '@/lib/auth/password'
import { DbError } from '@/lib/db'
import { ResetForm } from './reset-form'

export const metadata: Metadata = { title: 'Atur ulang kata sandi' }

type Props = { params: Promise<{ token: string }> }

// Tanpa sesi. Membuka halaman TIDAK memakai token (pemindai tautan di kotak masuk tidak menghabiskannya);
// token baru dipakai saat formulir dikirim (POST /api/admin/atur-ulang).
export default function ResetPasswordPage({ params }: Props) {
  return (
    <main className="adm-center">
      <section className="adm-card" aria-labelledby="reset-title">
        <p className="adm-brand">INAPR</p>
        <h1 id="reset-title">Atur ulang kata sandi</h1>
        <Suspense fallback={<p className="adm-note">Memeriksa tautan…</p>}>
          <ResetBody params={params} />
        </Suspense>
        <p className="adm-note">
          <Link href="/admin/login">Kembali ke halaman masuk</Link>
        </p>
      </section>
    </main>
  )
}

async function ResetBody({ params }: Props) {
  const { token } = await params
  let valid = false
  try {
    valid = await isResetTokenValid(token)
  } catch (err) {
    if (err instanceof DbError) {
      return (
        <p className="adm-message adm-message-error" role="alert">
          Layanan sedang tidak tersedia. Coba lagi nanti.
        </p>
      )
    }
    throw err
  }
  if (!valid) {
    return (
      <>
        <p className="adm-message adm-message-error" role="alert">
          {RESET_INVALID_MESSAGE}
        </p>
        <p className="adm-note">
          <Link href="/admin/lupa-sandi">Minta tautan baru</Link>
        </p>
      </>
    )
  }
  return (
    <>
      <p className="adm-note">
        Kata sandi minimal {PASSWORD_MIN_LENGTH} karakter, tidak umum, dan tidak memuat nama/email Anda. Setelah disimpan, semua
        sesi akun ini dicabut.
      </p>
      <ResetForm token={token} />
    </>
  )
}

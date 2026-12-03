import type { Metadata } from 'next'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { LoadingBlock } from '../../_components/list-tools'
import { ChangePasswordForm } from './password-form'

export const metadata: Metadata = { title: 'Ganti kata sandi' }

export default function ChangePasswordPage() {
  return (
    <>
      <h1>Ganti kata sandi</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <ChangePassword />
      </Suspense>
    </>
  )
}

async function ChangePassword() {
  await requireAdmin()
  return (
    <section className="adm-panel" aria-labelledby="ganti-title">
      <h2 id="ganti-title" className="adm-visually-hidden">
        Formulir ganti kata sandi
      </h2>
      <p className="adm-muted">
        Minimal 12 karakter, bukan kata sandi umum, tidak memuat email atau nama Anda. Setelah diganti, sesi di perangkat lain
        dicabut; sesi ini tetap masuk.
      </p>
      <ChangePasswordForm />
    </section>
  )
}

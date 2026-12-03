import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { LoadingBlock } from '../../../_components/list-tools'
import { PublicationForm } from '../publication-form'

export const metadata: Metadata = { title: 'Tambah publikasi' }

export default function NewPublicationPage() {
  return (
    <>
      <p>
        <Link href="/admin/publikasi">← Kembali ke daftar publikasi</Link>
      </p>
      <h1>Tambah publikasi</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewPublication />
      </Suspense>
    </>
  )
}

async function NewPublication() {
  await requireAdmin()
  return <PublicationForm mode="create" initial={{ judul: '', penulis: '', tahun: '', jenis: 'Lainnya', sumber: '', url: '', terbit: false }} />
}

import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { todayWIB } from '@/lib/rules'
import { LoadingBlock } from '../../../_components/list-tools'
import { NewsForm } from '../news-form'

export const metadata: Metadata = { title: 'Tulis berita' }

export default function NewNewsPage() {
  return (
    <>
      <p>
        <Link href="/admin/berita">← Kembali ke daftar berita</Link>
      </p>
      <h1>Tulis berita</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewNews />
      </Suspense>
    </>
  )
}

async function NewNews() {
  await requireAdmin()
  return (
    <NewsForm
      mode="create"
      initial={{ judul: '', slug: '', ringkasan: '', isi: '', tanggal: todayWIB(), penulis: '', gambar_url: '', status: 'Draft' }}
    />
  )
}

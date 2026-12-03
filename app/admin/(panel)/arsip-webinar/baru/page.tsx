import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { LoadingBlock } from '../../../_components/list-tools'
import { ArchiveForm } from '../archive-form'

export const metadata: Metadata = { title: 'Tambah arsip webinar' }

export default function NewArchivePage() {
  return (
    <>
      <p>
        <Link href="/admin/arsip-webinar">← Kembali ke arsip webinar</Link>
      </p>
      <h1>Tambah arsip webinar</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewArchive />
      </Suspense>
    </>
  )
}

async function NewArchive() {
  await requireAdmin()
  return <ArchiveForm mode="create" initial={{ tanggal: '', waktu: '', penyaji: '', institusi: '', tema: '', youtube_url: '', materi_url: '' }} />
}

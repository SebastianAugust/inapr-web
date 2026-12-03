import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { LoadingBlock } from '../../../_components/list-tools'
import { ActivityForm } from '../activity-form'

export const metadata: Metadata = { title: 'Tambah kegiatan' }

export default function NewActivityPage() {
  return (
    <>
      <p>
        <Link href="/admin/kegiatan">← Kembali ke daftar kegiatan</Link>
      </p>
      <h1>Tambah kegiatan</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewActivity />
      </Suspense>
    </>
  )
}

async function NewActivity() {
  await requireAdmin()
  return (
    <ActivityForm
      mode="create"
      initial={{
        jenis: 'Kegiatan',
        tanggal: '',
        tanggal_selesai: '',
        waktu: '',
        tema: '',
        penyaji: '',
        institusi: '',
        lokasi: '',
        deskripsi: '',
        youtube_url: '',
        materi_url: '',
        pendaftaran_dibuka: false,
        terbit: false,
      }}
    />
  )
}

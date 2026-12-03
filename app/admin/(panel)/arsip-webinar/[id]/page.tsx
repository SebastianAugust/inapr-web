import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDate, formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { getArchiveAdmin } from '@/lib/activity_archives'
import { requireAdmin } from '@/lib/auth/dal'
import { RowActionForm } from '../../../_components/form-bits'
import { LoadError, LoadingBlock } from '../../../_components/list-tools'
import { deleteArchiveAction } from '../actions'
import { ArchiveForm } from '../archive-form'

export const metadata: Metadata = { title: 'Detail arsip webinar' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function ArchiveDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/arsip-webinar">← Kembali ke arsip webinar</Link>
      </p>
      <h1>Detail arsip webinar</h1>
      <Suspense fallback={<LoadingBlock />}>
        <ArchiveDetail {...props} />
      </Suspense>
    </>
  )
}

async function ArchiveDetail({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const res = await getArchiveAdmin(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const a = res.item
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Arsip webinar ditambahkan.
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="ubah-title">
        <h2 id="ubah-title" className="adm-cell-wrap">
          {a.tema}
        </h2>
        <p className="adm-muted">
          {formatDate(a.tanggal)} · diubah <time dateTime={isoOrUndefined(a.updated_at)}>{formatDateTime(a.updated_at)}</time>
        </p>
        <ArchiveForm
          mode="edit"
          initial={{
            id: a.id,
            tanggal: a.tanggal,
            waktu: a.waktu ?? '',
            penyaji: a.penyaji ?? '',
            institusi: a.institusi ?? '',
            tema: a.tema,
            youtube_url: a.youtube_url ?? '',
            materi_url: a.materi_url ?? '',
          }}
        />
      </section>
      <section className="adm-panel" aria-labelledby="hapus-title">
        <h2 id="hapus-title">Hapus arsip</h2>
        <RowActionForm
          action={deleteArchiveAction}
          id={a.id}
          label="Hapus arsip"
          confirm={{ prompt: 'Hapus arsip webinar ini secara permanen? Arsip hilang dari situs publik.', confirmLabel: 'Ya, hapus permanen' }}
        />
      </section>
    </>
  )
}

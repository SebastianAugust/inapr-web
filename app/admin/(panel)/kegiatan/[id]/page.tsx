import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateRange, formatDateTime, formatNumber, isoOrUndefined } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { getActivityAdmin } from '@/lib/activities'
import { requireAdmin } from '@/lib/auth/dal'
import { RowActionForm } from '../../../_components/form-bits'
import { ExternalLink, LoadError, LoadingBlock, StatusBadge } from '../../../_components/list-tools'
import { deleteActivityAction } from '../actions'
import { ActivityForm } from '../activity-form'

export const metadata: Metadata = { title: 'Detail kegiatan' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function ActivityDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/kegiatan">← Kembali ke daftar kegiatan</Link>
      </p>
      <h1>Detail kegiatan</h1>
      <Suspense fallback={<LoadingBlock />}>
        <ActivityDetail {...props} />
      </Suspense>
    </>
  )
}

async function ActivityDetail({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const res = await getActivityAdmin(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const a = res.item
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Kegiatan dibuat.
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="ringkas-title">
        <h2 id="ringkas-title" className="adm-cell-wrap">
          {a.tema}
        </h2>
        <dl className="adm-dl">
          <dt>Jenis</dt>
          <dd>{a.jenis}</dd>
          <dt>Tanggal</dt>
          <dd>{formatDateRange(a.tanggal, a.tanggal_selesai)}</dd>
          <dt>Terbit</dt>
          <dd>
            <StatusBadge value={a.terbit ? 'Terbit' : 'Draft'} label={a.terbit ? 'Terbit' : 'Tersembunyi'} />
          </dd>
          <dt>Pendaftaran</dt>
          <dd>{a.pendaftaran_dibuka ? (a.terbit ? 'Dibuka' : 'Dibuka (tetapi kegiatan belum terbit)') : 'Ditutup'}</dd>
          <dt>Peserta</dt>
          <dd>
            <Link href={`/admin/peserta/${a.id}`}>{formatNumber(a.jumlah_peserta)} peserta — kelola</Link>
          </dd>
          <dt>YouTube</dt>
          <dd>
            <ExternalLink href={a.youtube_url} />
          </dd>
          <dt>Materi</dt>
          <dd>
            <ExternalLink href={a.materi_url} />
          </dd>
          <dt>Diubah</dt>
          <dd>
            <time dateTime={isoOrUndefined(a.updated_at)}>{formatDateTime(a.updated_at)}</time>
          </dd>
        </dl>
      </section>

      <section className="adm-panel" aria-labelledby="ubah-title">
        <h2 id="ubah-title">Ubah kegiatan</h2>
        <ActivityForm
          mode="edit"
          initial={{
            id: a.id,
            jenis: a.jenis,
            tanggal: a.tanggal ?? '',
            tanggal_selesai: a.tanggal_selesai ?? '',
            waktu: a.waktu ?? '',
            tema: a.tema,
            penyaji: a.penyaji ?? '',
            institusi: a.institusi ?? '',
            lokasi: a.lokasi ?? '',
            deskripsi: a.deskripsi ?? '',
            youtube_url: a.youtube_url ?? '',
            materi_url: a.materi_url ?? '',
            pendaftaran_dibuka: a.pendaftaran_dibuka,
            terbit: a.terbit,
          }}
        />
      </section>

      <section className="adm-panel" aria-labelledby="hapus-title">
        <h2 id="hapus-title">Hapus kegiatan</h2>
        {a.jumlah_peserta > 0 ? (
          <p className="adm-hint">
            Kegiatan ini memiliki {formatNumber(a.jumlah_peserta)} peserta sehingga tidak dapat dihapus. Untuk menyembunyikannya dari situs,
            hapus centang &quot;Terbit&quot; di formulir di atas.
          </p>
        ) : (
          <p className="adm-hint">Penghapusan permanen. Bila hanya ingin menyembunyikan, hapus centang &quot;Terbit&quot;.</p>
        )}
        <RowActionForm
          action={deleteActivityAction}
          id={a.id}
          label="Hapus kegiatan"
          confirm={{
            prompt: 'Hapus kegiatan ini secara permanen? Ditolak bila ada peserta atau invoice terkait.',
            confirmLabel: 'Ya, hapus permanen',
          }}
        />
      </section>
    </>
  )
}

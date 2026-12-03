import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDate, formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { getNewsAdmin } from '@/lib/news'
import { RowActionForm } from '../../../_components/form-bits'
import { LoadError, LoadingBlock, StatusBadge } from '../../../_components/list-tools'
import { deleteNewsAction } from '../actions'
import { NewsForm } from '../news-form'

export const metadata: Metadata = { title: 'Ubah berita' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function NewsDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/berita">← Kembali ke daftar berita</Link>
      </p>
      <h1>Ubah berita</h1>
      <Suspense fallback={<LoadingBlock />}>
        <NewsDetail {...props} />
      </Suspense>
    </>
  )
}

async function NewsDetail({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const res = await getNewsAdmin(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const n = res.item
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Berita disimpan dengan slug {n.slug}.
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="ringkas-title">
        <h2 id="ringkas-title" className="adm-cell-wrap">
          {n.judul}
        </h2>
        <dl className="adm-dl">
          <dt>Status</dt>
          <dd>
            <StatusBadge value={n.status} label={n.status} />
          </dd>
          <dt>Alamat publik</dt>
          <dd className="adm-mono">
            {n.status === 'Terbit' ? <Link href={`/berita/${n.slug}`}>/berita/{n.slug}</Link> : <>/berita/{n.slug} (belum tampil: Draft)</>}
          </dd>
          <dt>Tanggal</dt>
          <dd>{formatDate(n.tanggal)}</dd>
          <dt>Diubah</dt>
          <dd>
            <time dateTime={isoOrUndefined(n.updated_at)}>{formatDateTime(n.updated_at)}</time>
          </dd>
        </dl>
      </section>
      <section className="adm-panel" aria-labelledby="ubah-title">
        <h2 id="ubah-title">Ubah</h2>
        <NewsForm
          mode="edit"
          initial={{
            id: n.id,
            judul: n.judul,
            slug: n.slug,
            ringkasan: n.ringkasan ?? '',
            isi: n.isi ?? '',
            tanggal: n.tanggal,
            penulis: n.penulis ?? '',
            gambar_url: n.gambar_url ?? '',
            status: n.status,
          }}
        />
      </section>
      <section className="adm-panel" aria-labelledby="hapus-title">
        <h2 id="hapus-title">Hapus berita</h2>
        <p className="adm-hint">Untuk sekadar menyembunyikan, ubah status menjadi Draft.</p>
        <RowActionForm
          action={deleteNewsAction}
          id={n.id}
          label="Hapus berita"
          confirm={{ prompt: 'Hapus berita ini secara permanen? Alamat /berita/{slug} tidak lagi berlaku.', confirmLabel: 'Ya, hapus permanen' }}
        />
      </section>
    </>
  )
}

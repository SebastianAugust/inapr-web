import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { getPublicationAdmin } from '@/lib/publications'
import { RowActionForm } from '../../../_components/form-bits'
import { ExternalLink, LoadError, LoadingBlock } from '../../../_components/list-tools'
import { deletePublicationAction } from '../actions'
import { PublicationForm } from '../publication-form'

export const metadata: Metadata = { title: 'Ubah publikasi' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function PublicationDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/publikasi">← Kembali ke daftar publikasi</Link>
      </p>
      <h1>Ubah publikasi</h1>
      <Suspense fallback={<LoadingBlock />}>
        <PublicationDetail {...props} />
      </Suspense>
    </>
  )
}

async function PublicationDetail({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const res = await getPublicationAdmin(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const p = res.item
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Publikasi ditambahkan.
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="ubah-title">
        <h2 id="ubah-title" className="adm-cell-wrap">
          {p.judul}
        </h2>
        <p className="adm-muted">
          Tautan: <ExternalLink href={p.url} /> · diubah <time dateTime={isoOrUndefined(p.updated_at)}>{formatDateTime(p.updated_at)}</time>
        </p>
        <PublicationForm
          mode="edit"
          initial={{
            id: p.id,
            judul: p.judul,
            penulis: p.penulis ?? '',
            tahun: p.tahun === null ? '' : String(p.tahun),
            jenis: p.jenis,
            sumber: p.sumber ?? '',
            url: p.url ?? '',
            terbit: p.terbit,
          }}
        />
      </section>
      <section className="adm-panel" aria-labelledby="hapus-title">
        <h2 id="hapus-title">Hapus publikasi</h2>
        <p className="adm-hint">Untuk sekadar menyembunyikan, hapus centang &quot;Terbit&quot;.</p>
        <RowActionForm
          action={deletePublicationAction}
          id={p.id}
          label="Hapus publikasi"
          confirm={{ prompt: 'Hapus publikasi ini secara permanen?', confirmLabel: 'Ya, hapus permanen' }}
        />
      </section>
    </>
  )
}

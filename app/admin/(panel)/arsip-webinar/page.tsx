import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDate } from '@/lib/admin/format'
import { PAGE_SIZE, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { listArchivesAdmin } from '@/lib/activity_archives'
import { requireAdmin } from '@/lib/auth/dal'
import { ExternalLink, FilterForm, LoadError, LoadingBlock, Pagination } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Arsip webinar' }

type Props = { searchParams: Promise<RawParams> }

export default function ArchivesPage({ searchParams }: Props) {
  return (
    <>
      <h1>Arsip webinar</h1>
      <p className="adm-actions">
        <Link href="/admin/arsip-webinar/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Tambah arsip
        </Link>
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <ArchiveList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function ArchiveList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listArchivesAdmin({ q, page, pageSize: PAGE_SIZE })
  return (
    <>
      {sp.dihapus === '1' ? (
        <p className="adm-message" role="status">
          Arsip webinar dihapus.
        </p>
      ) : null}
      <FilterForm action="/admin/arsip-webinar" idPrefix="arc" q={q} qLabel="Cari tema, penyaji, institusi" selects={[]} />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>Arsip webinar{q ? `, kata kunci "${q}"` : ''} (terbaru dulu)</caption>
              <thead>
                <tr>
                  <th scope="col">Tema</th>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Penyaji</th>
                  <th scope="col">Institusi</th>
                  <th scope="col">YouTube</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="adm-empty">
                      Belum ada arsip yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((a) => (
                    <tr key={a.id}>
                      <th scope="row" className="adm-cell-wrap">
                        <Link href={`/admin/arsip-webinar/${a.id}`}>{a.tema}</Link>
                      </th>
                      <td>{formatDate(a.tanggal)}</td>
                      <td className="adm-cell-wrap">{a.penyaji ?? '—'}</td>
                      <td className="adm-cell-wrap">{a.institusi ?? '—'}</td>
                      <td>{a.youtube_url ? <ExternalLink href={a.youtube_url}>Tonton</ExternalLink> : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/arsip-webinar" params={{ q }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

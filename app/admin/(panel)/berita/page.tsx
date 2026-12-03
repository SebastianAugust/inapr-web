import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDate } from '@/lib/admin/format'
import { PAGE_SIZE, parseEnum, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { NEWS_STATUSES } from '@/lib/content-constants'
import { listNewsAdmin } from '@/lib/news'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Berita' }

type Props = { searchParams: Promise<RawParams> }

export default function NewsPage({ searchParams }: Props) {
  return (
    <>
      <h1>Berita</h1>
      <p className="adm-actions">
        <Link href="/admin/berita/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Tulis berita
        </Link>
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <NewsList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function NewsList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const status = parseEnum(sp.status, NEWS_STATUSES)
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listNewsAdmin({ status, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      {sp.dihapus === '1' ? (
        <p className="adm-message" role="status">
          Berita dihapus.
        </p>
      ) : null}
      <FilterForm
        action="/admin/berita"
        idPrefix="news"
        q={q}
        qLabel="Cari judul, slug, penulis"
        selects={[{ name: 'status', label: 'Status', value: status, options: NEWS_STATUSES.map((s) => ({ value: s, label: s })) }]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Berita{status ? ` berstatus ${status}` : ''}
                {q ? `, kata kunci "${q}"` : ''} (terbaru dulu)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Judul</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Penulis</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="adm-empty">
                      Belum ada berita yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((n) => (
                    <tr key={n.id}>
                      <th scope="row" className="adm-cell-wrap">
                        <Link href={`/admin/berita/${n.id}`}>{n.judul}</Link>
                      </th>
                      <td className="adm-cell-wrap adm-mono">{n.slug}</td>
                      <td>{formatDate(n.tanggal)}</td>
                      <td className="adm-cell-wrap">{n.penulis ?? '—'}</td>
                      <td>
                        <StatusBadge value={n.status} label={n.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/berita" params={{ status, q }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

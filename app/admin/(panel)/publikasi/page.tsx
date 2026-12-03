import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { PAGE_SIZE, parseEnum, parsePage, parseQuery, parseYesNo, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { PUBLICATION_TYPES } from '@/lib/content-constants'
import { listPublicationsAdmin } from '@/lib/publications'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Publikasi' }

type Props = { searchParams: Promise<RawParams> }

export default function PublicationsPage({ searchParams }: Props) {
  return (
    <>
      <h1>Publikasi</h1>
      <p className="adm-actions">
        <Link href="/admin/publikasi/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Tambah publikasi
        </Link>
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <PublicationList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function PublicationList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const jenis = parseEnum(sp.jenis, PUBLICATION_TYPES)
  const terbit = parseYesNo(sp.terbit)
  const terbitParam = terbit === undefined ? undefined : terbit ? 'ya' : 'tidak'
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listPublicationsAdmin({ jenis, terbit, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      {sp.dihapus === '1' ? (
        <p className="adm-message" role="status">
          Publikasi dihapus.
        </p>
      ) : null}
      <FilterForm
        action="/admin/publikasi"
        idPrefix="pub"
        q={q}
        qLabel="Cari judul, penulis, sumber"
        selects={[
          { name: 'jenis', label: 'Jenis', value: jenis, options: PUBLICATION_TYPES.map((t) => ({ value: t, label: t })) },
          {
            name: 'terbit',
            label: 'Terbit',
            value: terbitParam,
            options: [
              { value: 'ya', label: 'Terbit' },
              { value: 'tidak', label: 'Tersembunyi' },
            ],
          },
        ]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Publikasi{jenis ? ` berjenis ${jenis}` : ''}
                {terbit === undefined ? '' : terbit ? ', terbit' : ', tersembunyi'}
                {q ? `, kata kunci "${q}"` : ''} (tahun terbaru dulu)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Judul</th>
                  <th scope="col">Penulis</th>
                  <th scope="col" className="adm-num">
                    Tahun
                  </th>
                  <th scope="col">Jenis</th>
                  <th scope="col">Terbit</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="adm-empty">
                      Belum ada publikasi yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="adm-cell-wrap">
                        <Link href={`/admin/publikasi/${p.id}`}>{p.judul}</Link>
                      </th>
                      <td className="adm-cell-wrap">{p.penulis ?? '—'}</td>
                      <td className="adm-num">{p.tahun ?? '—'}</td>
                      <td>{p.jenis}</td>
                      <td>
                        <StatusBadge value={p.terbit ? 'Terbit' : 'Draft'} label={p.terbit ? 'Terbit' : 'Tersembunyi'} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            basePath="/admin/publikasi"
            params={{ jenis, terbit: terbitParam, q }}
            page={res.page}
            total={res.total}
            pageSize={res.pageSize}
          />
        </>
      )}
    </>
  )
}

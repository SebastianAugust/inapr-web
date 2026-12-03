import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateRange, formatNumber } from '@/lib/admin/format'
import { PAGE_SIZE, parseDateParam, parseEnum, parsePage, parseQuery, parseYesNo, type RawParams } from '@/lib/admin/schemas'
import { listActivitiesAdmin } from '@/lib/activities'
import { requireAdmin } from '@/lib/auth/dal'
import { ACTIVITY_TYPES } from '@/lib/content-constants'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Kegiatan' }

type Props = { searchParams: Promise<RawParams> }

export default function ActivitiesPage({ searchParams }: Props) {
  return (
    <>
      <h1>Kegiatan</h1>
      <p className="adm-actions">
        <Link href="/admin/kegiatan/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Tambah kegiatan
        </Link>
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <ActivityList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function ActivityList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const jenis = parseEnum(sp.jenis, ACTIVITY_TYPES)
  const terbit = parseYesNo(sp.terbit)
  const terbitParam = terbit === undefined ? undefined : terbit ? 'ya' : 'tidak'
  const dari = parseDateParam(sp.dari)
  const sampai = parseDateParam(sp.sampai)
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listActivitiesAdmin({ jenis, terbit, dari, sampai, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      {sp.dihapus === '1' ? (
        <p className="adm-message" role="status">
          Kegiatan dihapus.
        </p>
      ) : null}
      <FilterForm
        action="/admin/kegiatan"
        idPrefix="act"
        q={q}
        qLabel="Cari tema, penyaji, institusi, lokasi"
        selects={[
          { name: 'jenis', label: 'Jenis', value: jenis, options: ACTIVITY_TYPES.map((t) => ({ value: t, label: t })) },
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
        dates={[
          { name: 'dari', label: 'Tanggal dari', value: dari },
          { name: 'sampai', label: 'Tanggal sampai', value: sampai },
        ]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Daftar kegiatan{jenis ? ` berjenis ${jenis}` : ''}
                {terbit === undefined ? '' : terbit ? ', terbit' : ', tersembunyi'}
                {dari ? `, mulai ${dari}` : ''}
                {sampai ? `, sampai ${sampai}` : ''}
                {q ? `, kata kunci "${q}"` : ''} (terbaru dulu)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Tema</th>
                  <th scope="col">Jenis</th>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Pendaftaran</th>
                  <th scope="col">Terbit</th>
                  <th scope="col" className="adm-num">
                    Peserta
                  </th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="adm-empty">
                      Tidak ada kegiatan yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((a) => (
                    <tr key={a.id}>
                      <th scope="row" className="adm-cell-wrap">
                        <Link href={`/admin/kegiatan/${a.id}`}>{a.tema}</Link>
                      </th>
                      <td>{a.jenis}</td>
                      <td>{formatDateRange(a.tanggal, a.tanggal_selesai)}</td>
                      <td>{a.pendaftaran_dibuka ? 'Dibuka' : 'Ditutup'}</td>
                      <td>
                        <StatusBadge value={a.terbit ? 'Terbit' : 'Draft'} label={a.terbit ? 'Terbit' : 'Tersembunyi'} />
                      </td>
                      <td className="adm-num">
                        <Link href={`/admin/peserta/${a.id}`} aria-label={`${formatNumber(a.jumlah_peserta)} peserta: ${a.tema}`}>
                          {formatNumber(a.jumlah_peserta)}
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            basePath="/admin/kegiatan"
            params={{ jenis, terbit: terbitParam, dari, sampai, q }}
            page={res.page}
            total={res.total}
            pageSize={res.pageSize}
          />
        </>
      )}
    </>
  )
}

import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateRange, formatNumber } from '@/lib/admin/format'
import { PAGE_SIZE, parseEnum, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { listActivitiesAdmin } from '@/lib/activities'
import { requireAdmin } from '@/lib/auth/dal'
import { ACTIVITY_TYPES } from '@/lib/content-constants'
import { FilterForm, LoadError, LoadingBlock, Pagination } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Peserta kegiatan' }

type Props = { searchParams: Promise<RawParams> }

// Peserta dikelola per kegiatan: halaman ini memilih kegiatan (dengan jumlah peserta), detail di /admin/peserta/[id].
export default function ParticipantsIndexPage({ searchParams }: Props) {
  return (
    <>
      <h1>Peserta kegiatan</h1>
      <p className="adm-muted">Pilih kegiatan untuk melihat, mencari, mengubah kehadiran, menghapus, atau mengekspor pesertanya.</p>
      <Suspense fallback={<LoadingBlock />}>
        <ActivityPicker searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function ActivityPicker({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const jenis = parseEnum(sp.jenis, ACTIVITY_TYPES)
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listActivitiesAdmin({ jenis, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      <FilterForm
        action="/admin/peserta"
        idPrefix="ps"
        q={q}
        qLabel="Cari kegiatan (tema, penyaji, institusi, lokasi)"
        selects={[{ name: 'jenis', label: 'Jenis', value: jenis, options: ACTIVITY_TYPES.map((t) => ({ value: t, label: t })) }]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>Kegiatan dan jumlah peserta{q ? `, kata kunci "${q}"` : ''} (terbaru dulu)</caption>
              <thead>
                <tr>
                  <th scope="col">Kegiatan</th>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Pendaftaran</th>
                  <th scope="col" className="adm-num">
                    Peserta
                  </th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="adm-empty">
                      Tidak ada kegiatan yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((a) => (
                    <tr key={a.id}>
                      <th scope="row" className="adm-cell-wrap">
                        <Link href={`/admin/peserta/${a.id}`}>{a.tema}</Link>
                      </th>
                      <td>{formatDateRange(a.tanggal, a.tanggal_selesai)}</td>
                      <td>{a.pendaftaran_dibuka && a.terbit ? 'Dibuka' : 'Ditutup'}</td>
                      <td className="adm-num">{formatNumber(a.jumlah_peserta)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/peserta" params={{ jenis, q }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

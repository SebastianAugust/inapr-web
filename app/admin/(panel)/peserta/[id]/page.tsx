import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateRange, formatDateTime, formatNumber, isoOrUndefined } from '@/lib/admin/format'
import { buildQuery, PAGE_SIZE, parseEnum, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { getActivityAdmin } from '@/lib/activities'
import { requireAdmin } from '@/lib/auth/dal'
import { ATTENDANCE_STATUSES } from '@/lib/content-constants'
import { listParticipants } from '@/lib/webinar_registrations'
import { RowActionForm } from '../../../_components/form-bits'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../../_components/list-tools'
import { deleteParticipantAction, setAttendanceAction } from '../actions'

export const metadata: Metadata = { title: 'Peserta kegiatan' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function ActivityParticipantsPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/peserta">← Pilih kegiatan lain</Link>
      </p>
      <h1>Peserta kegiatan</h1>
      <Suspense fallback={<LoadingBlock />}>
        <Participants {...props} />
      </Suspense>
    </>
  )
}

async function Participants({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const act = await getActivityAdmin(id)
  if (!act.ok) {
    if (act.code === 'not_found') notFound()
    return <LoadError code={act.code} />
  }
  const a = act.item
  const q = parseQuery(sp.q)
  const status = parseEnum(sp.status, ATTENDANCE_STATUSES)
  const page = parsePage(sp.page)
  const res = await listParticipants(a.id, { q, status, page, pageSize: PAGE_SIZE })
  const base = `/admin/peserta/${a.id}`
  const exportHref = `/api/admin/participants/export${buildQuery({ kegiatan: a.id, q })}`
  return (
    <>
      <section className="adm-panel" aria-labelledby="keg-title">
        <h2 id="keg-title" className="adm-cell-wrap">
          {a.tema}
        </h2>
        <dl className="adm-dl">
          <dt>Tanggal</dt>
          <dd>{formatDateRange(a.tanggal, a.tanggal_selesai)}</dd>
          <dt>Pendaftaran</dt>
          <dd>{a.pendaftaran_dibuka && a.terbit ? 'Dibuka' : 'Ditutup'}</dd>
          <dt>Total peserta</dt>
          <dd>{formatNumber(a.jumlah_peserta)}</dd>
        </dl>
        <p>
          <Link href={`/admin/kegiatan/${a.id}`}>Ubah kegiatan</Link>
        </p>
      </section>
      <FilterForm
        action={base}
        idPrefix="pst"
        q={q}
        qLabel="Cari nama, email, institusi"
        selects={[{ name: 'status', label: 'Kehadiran', value: status, options: ATTENDANCE_STATUSES.map((s) => ({ value: s, label: s })) }]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <p>
            <a href={exportHref} download>
              Ekspor CSV peserta (sesuai kata kunci; nama, email, institusi, kehadiran, waktu daftar)
            </a>
          </p>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Peserta {a.tema}
                {status ? `, kehadiran ${status}` : ''}
                {q ? `, kata kunci "${q}"` : ''} (urut waktu daftar)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Email</th>
                  <th scope="col">Institusi</th>
                  <th scope="col">Terdaftar</th>
                  <th scope="col">Kehadiran</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="adm-empty">
                      Belum ada peserta yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="adm-cell-wrap">
                        {p.nama}
                      </th>
                      <td className="adm-cell-wrap">{p.email}</td>
                      <td className="adm-cell-wrap">{p.institusi ?? '—'}</td>
                      <td>
                        <time dateTime={isoOrUndefined(p.created_at)}>{formatDateTime(p.created_at)}</time>
                      </td>
                      <td>
                        <StatusBadge value={p.status_kehadiran} label={p.status_kehadiran} />
                        <RowActionForm action={setAttendanceAction} id={p.id} label="Simpan" variant="secondary">
                          <label htmlFor={`hadir-${p.id}`} className="adm-visually-hidden">
                            Ubah kehadiran {p.nama}
                          </label>
                          <select id={`hadir-${p.id}`} name="status_kehadiran" defaultValue={p.status_kehadiran}>
                            {ATTENDANCE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </RowActionForm>
                      </td>
                      <td>
                        <p style={{ margin: '0 0 8px' }}>
                          <Link href={`/admin/invoice/baru${buildQuery({ peserta: p.id })}`}>Buat invoice</Link>
                        </p>
                        {p.jumlah_invoice > 0 ? (
                          <span className="adm-hint">Ada {formatNumber(p.jumlah_invoice)} invoice; tidak dapat dihapus.</span>
                        ) : (
                          <RowActionForm
                            action={deleteParticipantAction}
                            id={p.id}
                            label="Hapus"
                            hideOnOk
                            confirm={{ prompt: `Hapus peserta ${p.nama} dari kegiatan ini?`, confirmLabel: 'Ya, hapus peserta' }}
                          />
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath={base} params={{ q, status }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

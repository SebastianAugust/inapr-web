import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined, REGISTRATION_STATUS_LABEL } from '@/lib/admin/format'
import { PAGE_SIZE, parseEnum, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { listRegistrations, REGISTRATION_STATUSES } from '@/lib/registrations'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Pendaftaran' }

type Props = { searchParams: Promise<RawParams> }

export default function RegistrationsPage({ searchParams }: Props) {
  return (
    <>
      <h1>Verifikasi pendaftaran</h1>
      <Suspense fallback={<LoadingBlock />}>
        <RegistrationList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function RegistrationList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const status = parseEnum(sp.status, REGISTRATION_STATUSES)
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listRegistrations({ status, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      <FilterForm
        action="/admin/pendaftaran"
        idPrefix="reg"
        q={q}
        qLabel="Cari nama atau email"
        selects={[
          {
            name: 'status',
            label: 'Status',
            value: status,
            options: REGISTRATION_STATUSES.map((s) => ({ value: s, label: REGISTRATION_STATUS_LABEL[s] })),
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
                Daftar pendaftaran{status ? ` berstatus ${REGISTRATION_STATUS_LABEL[status]}` : ''}
                {q ? `, kata kunci "${q}"` : ''} (terbaru di atas)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Email</th>
                  <th scope="col">Institusi</th>
                  <th scope="col">Status</th>
                  <th scope="col">Masuk</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="adm-empty">
                      Tidak ada pendaftaran yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">
                        <Link href={`/admin/pendaftaran/${r.id}`}>{r.nama}</Link>
                      </th>
                      <td>{r.email ?? '—'}</td>
                      <td>{r.institusi ?? '—'}</td>
                      <td>
                        <StatusBadge value={r.status} label={REGISTRATION_STATUS_LABEL[r.status] ?? r.status} />
                      </td>
                      <td>
                        <time dateTime={isoOrUndefined(r.created_at)}>{formatDateTime(r.created_at)}</time>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/pendaftaran" params={{ status, q }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

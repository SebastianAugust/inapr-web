import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { MEMBER_STATUS_LABEL } from '@/lib/admin/format'
import { buildQuery, PAGE_SIZE, parseEnum, parsePage, parseQuery, parseYesNo, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { listMembers, MEMBER_STATUSES } from '@/lib/members'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Anggota' }

type Props = { searchParams: Promise<RawParams> }

export default function MembersPage({ searchParams }: Props) {
  return (
    <>
      <h1>Anggota</h1>
      <p className="adm-actions">
        <Link href="/admin/anggota/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Tambah anggota
        </Link>
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <MemberList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function MemberList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const status = parseEnum(sp.status, MEMBER_STATUSES)
  const tampil = parseYesNo(sp.tampil)
  const tampilParam = tampil === undefined ? undefined : tampil ? 'ya' : 'tidak'
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listMembers({ status, tampil_di_publik: tampil, q, page, pageSize: PAGE_SIZE })
  const exportHref = `/api/admin/members/export${buildQuery({ status, tampil: tampilParam, q })}`
  return (
    <>
      <FilterForm
        action="/admin/anggota"
        idPrefix="mem"
        q={q}
        qLabel="Cari nama, email, institusi, Member ID"
        selects={[
          {
            name: 'status',
            label: 'Status',
            value: status,
            options: MEMBER_STATUSES.map((s) => ({ value: s, label: MEMBER_STATUS_LABEL[s] })),
          },
          {
            name: 'tampil',
            label: 'Tampil di publik',
            value: tampilParam,
            options: [
              { value: 'ya', label: 'Ya' },
              { value: 'tidak', label: 'Tidak' },
            ],
          },
        ]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <p>
            <a href={exportHref} download>
              Ekspor CSV (sesuai filter; nama, institusi, email, status, tahun)
            </a>
          </p>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Daftar anggota{status ? ` berstatus ${MEMBER_STATUS_LABEL[status]}` : ''}
                {tampil === undefined ? '' : tampil ? ', tampil di publik' : ', tidak tampil di publik'}
                {q ? `, kata kunci "${q}"` : ''} (urut nama)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Institusi</th>
                  <th scope="col">Member ID</th>
                  <th scope="col" className="adm-num">
                    Tahun
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Publik</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="adm-empty">
                      Tidak ada anggota yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((m) => (
                    <tr key={m.id}>
                      <th scope="row">
                        <Link href={`/admin/anggota/${m.id}`}>{m.nama}</Link>
                      </th>
                      <td>{m.institusi ?? '—'}</td>
                      <td>{m.member_id ?? '—'}</td>
                      <td className="adm-num">{m.tahun_daftar ?? '—'}</td>
                      <td>
                        <StatusBadge value={m.status} label={MEMBER_STATUS_LABEL[m.status] ?? m.status} />
                      </td>
                      <td>{m.tampil_di_publik ? 'Ya' : 'Tidak'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            basePath="/admin/anggota"
            params={{ status, tampil: tampilParam, q }}
            page={res.page}
            total={res.total}
            pageSize={res.pageSize}
          />
        </>
      )}
    </>
  )
}

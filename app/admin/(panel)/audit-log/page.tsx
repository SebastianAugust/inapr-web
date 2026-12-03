import type { Metadata } from 'next'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import { PAGE_SIZE, parseDateParam, parseIdParam, parsePage, type RawParams } from '@/lib/admin/schemas'
import { listAdmins } from '@/lib/admins'
import { AUDIT_ACTION_RE, listAuditActions, listAuditLog } from '@/lib/audit-log'
import { requireRole } from '@/lib/auth/dal'
import { FilterForm, LoadError, LoadingBlock, Pagination } from '../../_components/list-tools'

export const metadata: Metadata = { title: 'Audit log' }

type Props = { searchParams: Promise<RawParams> }

// Khusus superadmin, baca-saja: tidak ada aksi ubah/hapus di halaman ini.
export default function AuditLogPage({ searchParams }: Props) {
  return (
    <>
      <h1>Audit log</h1>
      <p className="adm-muted">Jejak aksi admin (baca-saja). Waktu dalam WIB; filter tanggal memakai hari WIB.</p>
      <Suspense fallback={<LoadingBlock />}>
        <AuditList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

async function AuditList({ searchParams }: Props) {
  await requireRole('superadmin')
  const sp = await searchParams
  const adminId = parseIdParam(sp.admin)
  const aksiRaw = first(sp.aksi)
  const aksi = aksiRaw && AUDIT_ACTION_RE.test(aksiRaw) ? aksiRaw : undefined
  const dari = parseDateParam(sp.dari)
  const sampai = parseDateParam(sp.sampai)
  const page = parsePage(sp.page)
  const [res, admins, actions] = await Promise.all([
    listAuditLog({ adminId, aksi, dari, sampai, page, pageSize: PAGE_SIZE }),
    listAdmins(),
    listAuditActions(),
  ])
  const adminOptions = admins.ok ? admins.items.map((a) => ({ value: String(a.id), label: a.nama })) : []
  const actionOptions = actions.ok ? actions.items.map((a) => ({ value: a, label: a })) : []
  return (
    <>
      <FilterForm
        action="/admin/audit-log"
        idPrefix="aud"
        selects={[
          { name: 'admin', label: 'Admin', value: adminId === undefined ? undefined : String(adminId), options: adminOptions },
          { name: 'aksi', label: 'Aksi', value: aksi, options: actionOptions },
        ]}
        dates={[
          { name: 'dari', label: 'Dari tanggal', value: dari },
          { name: 'sampai', label: 'Sampai tanggal', value: sampai },
        ]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Audit log{aksi ? `, aksi ${aksi}` : ''}
                {dari ? `, dari ${dari}` : ''}
                {sampai ? `, sampai ${sampai}` : ''} (terbaru dulu)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
                  <th scope="col">Admin</th>
                  <th scope="col">Aksi</th>
                  <th scope="col">Entitas</th>
                  <th scope="col">Detail</th>
                  <th scope="col">IP</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="adm-empty">
                      Tidak ada catatan yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((l) => (
                    <tr key={l.id}>
                      <th scope="row">
                        <time dateTime={isoOrUndefined(l.created_at)}>{formatDateTime(l.created_at)}</time>
                      </th>
                      <td>{l.admin_nama ?? (l.admin_id === null ? 'Sistem/skrip' : `#${l.admin_id}`)}</td>
                      <td className="adm-mono">{l.aksi}</td>
                      <td className="adm-mono">
                        {l.entitas}
                        {l.entitas_id ? ` #${l.entitas_id}` : ''}
                      </td>
                      <td className="adm-cell-wrap">{l.detail ?? '—'}</td>
                      <td className="adm-mono">{l.ip ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            basePath="/admin/audit-log"
            params={{ admin: adminId === undefined ? undefined : String(adminId), aksi, dari, sampai }}
            page={res.page}
            total={res.total}
            pageSize={res.pageSize}
          />
        </>
      )}
    </>
  )
}

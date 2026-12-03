import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import { roleLabel } from '@/lib/admin/nav'
import { requireRole } from '@/lib/auth/dal'
import { listAdmins } from '@/lib/admins'
import { LoadError, LoadingBlock } from '../../_components/list-tools'
import { CreateAdminForm } from './account-forms'

export const metadata: Metadata = { title: 'Akun admin' }

export default function AccountsPage() {
  return (
    <>
      <h1>Akun admin</h1>
      <Suspense fallback={<LoadingBlock />}>
        <Accounts />
      </Suspense>
    </>
  )
}

async function Accounts() {
  // Superadmin saja; pengurus diarahkan ke /admin.
  const me = await requireRole('superadmin')
  const res = await listAdmins()
  return (
    <>
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <caption>Semua akun admin (aktif di atas)</caption>
            <thead>
              <tr>
                <th scope="col">Nama</th>
                <th scope="col">Email</th>
                <th scope="col">Peran</th>
                <th scope="col">Status</th>
                <th scope="col">Login terakhir</th>
                <th scope="col" className="adm-num">
                  Sesi aktif
                </th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((a) => {
                const locked = a.terkunci
                return (
                  <tr key={a.id}>
                    <th scope="row">
                      <Link href={`/admin/akun/${a.id}`}>{a.nama}</Link>
                      {a.id === me.adminId ? ' (Anda)' : ''}
                    </th>
                    <td>{a.email}</td>
                    <td>{roleLabel(a.peran)}</td>
                    <td>
                      <span className={a.aktif ? 'adm-badge adm-badge-ok' : 'adm-badge adm-badge-bad'}>{a.aktif ? 'Aktif' : 'Nonaktif'}</span>
                      {locked ? ' Terkunci sementara' : ''}
                    </td>
                    <td>
                      <time dateTime={isoOrUndefined(a.login_terakhir)}>{formatDateTime(a.login_terakhir)}</time>
                    </td>
                    <td className="adm-num">{a.sesi_aktif}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <section className="adm-panel" aria-labelledby="buat-title">
        <h2 id="buat-title">Buat akun admin</h2>
        <CreateAdminForm />
      </section>
    </>
  )
}

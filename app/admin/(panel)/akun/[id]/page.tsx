import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import { roleLabel } from '@/lib/admin/nav'
import { requireRole } from '@/lib/auth/dal'
import { getAdminAccount } from '@/lib/admins'
import { LoadError, LoadingBlock } from '../../../_components/list-tools'
import { AccountActions } from '../account-forms'

export const metadata: Metadata = { title: 'Detail akun admin' }

type Props = { params: Promise<{ id: string }> }

export default function AccountDetailPage({ params }: Props) {
  return (
    <>
      <p>
        <Link href="/admin/akun">← Kembali ke akun admin</Link>
      </p>
      <h1>Detail akun admin</h1>
      <Suspense fallback={<LoadingBlock />}>
        <AccountDetail params={params} />
      </Suspense>
    </>
  )
}

async function AccountDetail({ params }: Props) {
  // Superadmin saja; pengurus diarahkan ke /admin.
  const me = await requireRole('superadmin')
  const { id } = await params
  const res = await getAdminAccount(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const a = res.item
  const self = a.id === me.adminId
  const locked = a.terkunci
  return (
    <>
      <section className="adm-panel" aria-labelledby="akun-title">
        <h2 id="akun-title">{a.nama}</h2>
        <dl className="adm-dl">
          <dt>Email</dt>
          <dd>{a.email}</dd>
          <dt>Peran</dt>
          <dd>{roleLabel(a.peran)}</dd>
          <dt>Status</dt>
          <dd>
            {a.aktif ? 'Aktif' : 'Nonaktif'}
            {locked ? ` · terkunci sampai ${formatDateTime(a.terkunci_sampai)}` : ''}
          </dd>
          <dt>Login terakhir</dt>
          <dd>
            <time dateTime={isoOrUndefined(a.login_terakhir)}>{formatDateTime(a.login_terakhir)}</time>
          </dd>
          <dt>Sesi aktif</dt>
          <dd>{a.sesi_aktif}</dd>
          <dt>Dibuat</dt>
          <dd>
            <time dateTime={isoOrUndefined(a.created_at)}>{formatDateTime(a.created_at)}</time>
          </dd>
        </dl>
      </section>
      {self ? (
        <p className="adm-panel">
          Ini akun Anda. Untuk mencegah terkunci, peran, status, password, dan sesi akun sendiri tidak diubah dari sini.{' '}
          <Link href="/admin/kata-sandi">Ganti kata sandi Anda</Link>.
        </p>
      ) : (
        <AccountActions id={a.id} aktif={a.aktif} peran={a.peran} />
      )}
    </>
  )
}

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined, MEMBER_STATUS_LABEL } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { hasRole } from '@/lib/auth/session'
import { getMemberDetail } from '@/lib/members'
import { LoadError, LoadingBlock, StatusBadge } from '../../../_components/list-tools'
import { DeactivateMember, MemberForm } from '../member-form'

export const metadata: Metadata = { title: 'Detail anggota' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function MemberDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/anggota">← Kembali ke daftar anggota</Link>
      </p>
      <h1>Detail anggota</h1>
      <Suspense fallback={<LoadingBlock />}>
        <MemberDetail {...props} />
      </Suspense>
    </>
  )
}

async function MemberDetail({ params, searchParams }: Props) {
  const admin = await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  // Nomor keanggotaan lama HANYA untuk superadmin (dan hanya di halaman detail ini).
  const superadmin = hasRole(admin, 'superadmin')
  const res = await getMemberDetail(id, { includeLegacyNumber: superadmin })
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const m = res.item
  const statusEditable = (m.status === 'Active' || m.status === 'Inactive') && !!m.member_id
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Anggota ditambahkan. Member ID: {m.member_id ?? '—'}
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="ringkas-title">
        <h2 id="ringkas-title">{m.nama}</h2>
        <dl className="adm-dl">
          <dt>Member ID</dt>
          <dd>{m.member_id ?? 'Belum terbit'}</dd>
          <dt>Status</dt>
          <dd>
            <StatusBadge value={m.status} label={MEMBER_STATUS_LABEL[m.status] ?? m.status} />
          </dd>
          <dt>Tampil di publik</dt>
          <dd>{m.tampil_di_publik && m.status === 'Active' ? 'Ya' : m.tampil_di_publik ? 'Ya (tetapi tidak tampil karena status bukan Aktif)' : 'Tidak'}</dd>
          <dt>Email</dt>
          <dd>{m.email ?? '—'}</dd>
          {superadmin ? (
            <>
              <dt>Nomor keanggotaan lama</dt>
              <dd>{m.nomor_keanggotaan_lama ?? '—'}</dd>
            </>
          ) : null}
          <dt>Dibuat</dt>
          <dd>
            <time dateTime={isoOrUndefined(m.created_at)}>{formatDateTime(m.created_at)}</time>
          </dd>
          <dt>Diubah</dt>
          <dd>
            <time dateTime={isoOrUndefined(m.updated_at)}>{formatDateTime(m.updated_at)}</time>
          </dd>
        </dl>
        <p>
          <Link href={`/admin/invoice/baru?anggota=${m.id}`}>Buat invoice untuk anggota ini</Link>
        </p>
        {m.status === 'Pending' || m.status === 'Rejected' ? (
          <p className="adm-hint">
            Status {MEMBER_STATUS_LABEL[m.status]} hanya berubah lewat <Link href="/admin/pendaftaran">verifikasi pendaftaran</Link>.
          </p>
        ) : null}
      </section>

      <section className="adm-panel" aria-labelledby="ubah-title">
        <h2 id="ubah-title">Ubah data</h2>
        <MemberForm
          mode="edit"
          initial={{
            id: m.id,
            nama: m.nama,
            email: m.email ?? '',
            institusi: m.institusi ?? '',
            tahun_daftar: m.tahun_daftar === null ? '' : String(m.tahun_daftar),
            tampil_di_publik: m.tampil_di_publik,
            status: m.status,
            statusEditable,
          }}
        />
      </section>

      {m.status === 'Active' ? (
        <section className="adm-panel" aria-labelledby="nonaktif-title">
          <h2 id="nonaktif-title">Nonaktifkan</h2>
          <DeactivateMember id={m.id} />
        </section>
      ) : null}
    </>
  )
}

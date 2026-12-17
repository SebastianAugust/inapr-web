import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined, MEMBER_STATUS_LABEL, REGISTRATION_STATUS_LABEL } from '@/lib/admin/format'
import { requireAdmin } from '@/lib/auth/dal'
import { getRegistrationDetail } from '@/lib/registrations'
import { formatFileSize, UPLOAD_KIND_LABEL } from '@/lib/upload-core'
import { listUploadsForRegistration } from '@/lib/uploads'
import { ExternalLink, LoadError, LoadingBlock, StatusBadge } from '../../../_components/list-tools'
import { RegistrationDecision } from './decision'

export const metadata: Metadata = { title: 'Detail pendaftaran' }

type Props = { params: Promise<{ id: string }> }

export default function RegistrationDetailPage({ params }: Props) {
  return (
    <>
      <p>
        <Link href="/admin/pendaftaran">← Kembali ke daftar pendaftaran</Link>
      </p>
      <h1>Detail pendaftaran</h1>
      <Suspense fallback={<LoadingBlock />}>
        <RegistrationDetail params={params} />
      </Suspense>
    </>
  )
}

async function RegistrationDetail({ params }: Props) {
  await requireAdmin()
  const { id } = await params
  const res = await getRegistrationDetail(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const r = res.item
  // R16: berkas bukti bayar yang diunggah pemohon. Gagal memuat daftar berkas tidak menggagalkan halaman.
  const files = await listUploadsForRegistration(r.id)
  return (
    <>
      <section className="adm-panel" aria-labelledby="pemohon-title">
        <h2 id="pemohon-title">Data pemohon</h2>
        <dl className="adm-dl">
          <dt>Nama</dt>
          <dd>{r.nama}</dd>
          <dt>Email</dt>
          <dd>{r.email ?? '—'}</dd>
          <dt>Institusi</dt>
          <dd>{r.institusi ?? '—'}</dd>
          <dt>Tahun daftar</dt>
          <dd>{r.tahun_daftar ?? '—'}</dd>
          <dt>Berkas bukti bayar</dt>
          <dd>
            {!files.ok ? (
              'Daftar berkas tidak dapat dimuat.'
            ) : files.items.length === 0 ? (
              'Tidak ada berkas diunggah.'
            ) : (
              <ul className="adm-plain-list">
                {files.items.map((f) => (
                  <li key={f.id}>
                    {/* Tab baru: berkas disajikan dengan CSP sandbox; tautan tidak membawa opener/referrer. */}
                    <a href={`/admin/berkas/${f.id}`} target="_blank" rel="noopener noreferrer">
                      Lihat bukti
                    </a>{' '}
                    · <a href={`/admin/berkas/${f.id}?unduh=1`}>Unduh</a> ({UPLOAD_KIND_LABEL[f.mime]}, {formatFileSize(f.ukuran)})
                  </li>
                ))}
              </ul>
            )}
          </dd>
          <dt>Tautan bukti bayar</dt>
          <dd>
            <ExternalLink href={r.bukti_bayar}>Buka bukti bayar</ExternalLink>
          </dd>
          <dt>Persetujuan privasi</dt>
          <dd>
            <time dateTime={isoOrUndefined(r.persetujuan_privasi_at)}>{formatDateTime(r.persetujuan_privasi_at)}</time>
          </dd>
          <dt>Masuk</dt>
          <dd>
            <time dateTime={isoOrUndefined(r.created_at)}>{formatDateTime(r.created_at)}</time>
          </dd>
        </dl>
      </section>

      <section className="adm-panel" aria-labelledby="status-title">
        <h2 id="status-title">Status</h2>
        <dl className="adm-dl">
          <dt>Pendaftaran</dt>
          <dd>
            <StatusBadge value={r.status} label={REGISTRATION_STATUS_LABEL[r.status] ?? r.status} />
          </dd>
          <dt>Anggota</dt>
          <dd>
            <StatusBadge value={r.member_status} label={MEMBER_STATUS_LABEL[r.member_status] ?? r.member_status} />{' '}
            <Link href={`/admin/anggota/${r.anggota_id}`}>Lihat data anggota</Link>
          </dd>
          <dt>Member ID</dt>
          <dd>{r.member_id ?? 'Belum terbit'}</dd>
          {r.status !== 'Pending' ? (
            <>
              <dt>Diproses oleh</dt>
              <dd>{r.pengurus_nama ?? '—'}</dd>
              <dt>Diproses pada</dt>
              <dd>
                <time dateTime={isoOrUndefined(r.updated_at)}>{formatDateTime(r.updated_at)}</time>
              </dd>
            </>
          ) : null}
          {r.alasan_penolakan ? (
            <>
              <dt>Alasan penolakan</dt>
              <dd style={{ whiteSpace: 'pre-line' }}>{r.alasan_penolakan}</dd>
            </>
          ) : null}
        </dl>
      </section>

      <RegistrationDecision id={r.id} pending={r.status === 'Pending'} />
    </>
  )
}

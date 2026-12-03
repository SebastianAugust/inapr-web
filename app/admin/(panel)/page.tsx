import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateTime, formatNumber, isoOrUndefined, REGISTRATION_STATUS_LABEL } from '@/lib/admin/format'
import { requireAdmin } from '@/lib/auth/dal'
import { getDashboardStats } from '@/lib/dashboard'
import { listRegistrations } from '@/lib/registrations'
import { LoadError, LoadingBlock, StatusBadge } from '../_components/list-tools'

export const metadata: Metadata = { title: 'Dasbor' }

export default function DashboardPage() {
  return (
    <>
      <h1>Dasbor</h1>
      <Suspense fallback={<LoadingBlock />}>
        <Dashboard />
      </Suspense>
    </>
  )
}

async function Dashboard() {
  const admin = await requireAdmin()
  const [statsRes, latestRes] = await Promise.all([getDashboardStats(), listRegistrations({ page: 1, pageSize: 5 })])
  const cards = statsRes.ok
    ? [
        { label: 'Pendaftaran menunggu', value: statsRes.stats.pendaftaran_menunggu, href: '/admin/pendaftaran?status=Pending' },
        { label: 'Anggota aktif', value: statsRes.stats.anggota_aktif, href: '/admin/anggota?status=Active' },
        { label: 'Kegiatan mendatang', value: statsRes.stats.kegiatan_mendatang, href: '/admin/kegiatan' },
        { label: 'Invoice belum dibayar', value: statsRes.stats.invoice_belum_dibayar, href: '/admin/invoice' },
      ]
    : []
  return (
    <>
      <p className="adm-muted">Selamat datang, {admin.nama}.</p>
      <section aria-labelledby="ringkasan-title">
        <h2 id="ringkasan-title" className="adm-visually-hidden">
          Ringkasan
        </h2>
        {statsRes.ok ? (
          <ul className="adm-stats">
            {cards.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="adm-stat" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="adm-stat-value">{formatNumber(c.value)}</span>
                  <span className="adm-stat-label">{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <LoadError code={statsRes.code} />
        )}
      </section>

      <section aria-labelledby="terbaru-title">
        <h2 id="terbaru-title">Pendaftaran terbaru</h2>
        {!latestRes.ok ? (
          <LoadError code={latestRes.code} />
        ) : latestRes.items.length === 0 ? (
          <p className="adm-empty">Belum ada pendaftaran.</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>5 pendaftaran terbaru</caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Institusi</th>
                  <th scope="col">Status</th>
                  <th scope="col">Masuk</th>
                </tr>
              </thead>
              <tbody>
                {latestRes.items.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">
                      <Link href={`/admin/pendaftaran/${r.id}`}>{r.nama}</Link>
                    </th>
                    <td>{r.institusi ?? '—'}</td>
                    <td>
                      <StatusBadge value={r.status} label={REGISTRATION_STATUS_LABEL[r.status] ?? r.status} />
                    </td>
                    <td>
                      <time dateTime={isoOrUndefined(r.created_at)}>{formatDateTime(r.created_at)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          <Link href="/admin/pendaftaran">Lihat semua pendaftaran</Link>
        </p>
      </section>
    </>
  )
}

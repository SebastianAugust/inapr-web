import type { Metadata } from 'next'
import { Suspense } from 'react'
import { formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import { requireRole } from '@/lib/auth/dal'
import { getNumberSettings } from '@/lib/id_generator'
import { currentYearWIB, formatNumberPattern, validatePattern } from '@/lib/rules'
import { LoadError, LoadingBlock } from '../../_components/list-tools'
import { NumberSettingForm } from './setting-form'

export const metadata: Metadata = { title: 'Pengaturan nomor' }

const JENIS_LABEL: Record<string, string> = { member: 'Member ID anggota', invoice: 'Nomor invoice' }

// Khusus superadmin (requireRole). Aksi juga authorizeAction('superadmin').
export default function NumberSettingsPage() {
  return (
    <>
      <h1>Pengaturan nomor</h1>
      <p className="adm-muted">
        Pola Member ID dan nomor invoice. Nomor diterbitkan atomik (satu transaksi per nomor); penghitung global, tidak reset per tahun.
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <Settings />
      </Suspense>
    </>
  )
}

async function Settings() {
  await requireRole('superadmin')
  const res = await getNumberSettings()
  if (!res.ok) return <LoadError code={res.code} />
  if (res.items.length === 0) return <p className="adm-muted">Belum ada pengaturan nomor (jalankan migrasi).</p>
  const year = currentYearWIB()
  return (
    <>
      {res.items.map((s) => {
        const preview = validatePattern(s.pola) ? formatNumberPattern(s.pola, year, s.penghitung_terakhir + 1) : '(pola tidak valid)'
        return (
          <section key={s.jenis} className="adm-panel" aria-labelledby={`num-${s.jenis}-title`}>
            <h2 id={`num-${s.jenis}-title`}>{JENIS_LABEL[s.jenis] ?? s.jenis}</h2>
            <dl className="adm-dl">
              <dt>Pola sekarang</dt>
              <dd className="adm-mono">{s.pola}</dd>
              <dt>Penghitung terakhir</dt>
              <dd>{s.penghitung_terakhir}</dd>
              <dt>Nomor berikutnya (contoh {year})</dt>
              <dd className="adm-mono">{preview}</dd>
              <dt>Diubah</dt>
              <dd>
                <time dateTime={isoOrUndefined(s.updated_at)}>{formatDateTime(s.updated_at)}</time>
              </dd>
            </dl>
            <NumberSettingForm jenis={s.jenis} pola={s.pola} penghitung={s.penghitung_terakhir} />
          </section>
        )
      })}
    </>
  )
}

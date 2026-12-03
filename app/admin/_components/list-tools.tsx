import Form from 'next/form'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { buildQuery } from '@/lib/admin/schemas'
import { formatNumber, pageCount, safeHttpUrl } from '@/lib/admin/format'

type Option = { value: string; label: string }
export type FilterSelect = { name: string; label: string; value: string | undefined; options: Option[] }

/**
 * Formulir cari/filter (GET; next/form = navigasi sisi klien). Nilai dikirim sebagai query string,
 * divalidasi ulang di server (parseQuery/parseEnum) sebelum masuk query terparameter.
 */
export function FilterForm({
  action,
  idPrefix,
  q,
  qLabel,
  selects,
  dates = [],
}: {
  action: string
  idPrefix: string
  q?: string
  /** Tanpa qLabel = tanpa kotak cari. */
  qLabel?: string
  selects: FilterSelect[]
  /** Filter tanggal (input type=date, YYYY-MM-DD; divalidasi ulang di server). */
  dates?: { name: string; label: string; value: string | undefined }[]
}) {
  return (
    <Form action={action} className="adm-filters" role="search" aria-label={`Cari dan saring${qLabel ? `: ${qLabel}` : ''}`}>
      {qLabel ? (
        <div className="adm-field adm-field-wide">
          <label htmlFor={`${idPrefix}-q`}>{qLabel}</label>
          <input id={`${idPrefix}-q`} name="q" type="search" defaultValue={q ?? ''} maxLength={100} autoComplete="off" />
        </div>
      ) : null}
      {selects.map((s) => (
        <div className="adm-field" key={s.name}>
          <label htmlFor={`${idPrefix}-${s.name}`}>{s.label}</label>
          <select id={`${idPrefix}-${s.name}`} name={s.name} defaultValue={s.value ?? ''}>
            <option value="">Semua</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      {dates.map((d) => (
        <div className="adm-field" key={d.name}>
          <label htmlFor={`${idPrefix}-${d.name}`}>{d.label}</label>
          <input id={`${idPrefix}-${d.name}`} name={d.name} type="date" defaultValue={d.value ?? ''} />
        </div>
      ))}
      <div className="adm-actions" style={{ margin: 0 }}>
        <button type="submit" className="adm-button adm-button-inline">
          Terapkan
        </button>
        <Link href={action}>Atur ulang</Link>
      </div>
    </Form>
  )
}

/** Paginasi server: tautan Sebelumnya/Berikutnya mempertahankan filter. */
export function Pagination({
  basePath,
  params,
  page,
  total,
  pageSize,
}: {
  basePath: string
  params: Record<string, string | undefined>
  page: number
  total: number
  pageSize: number
}) {
  const pages = pageCount(total, pageSize)
  const prev = page > 1 ? `${basePath}${buildQuery({ ...params, page: page - 1 })}` : null
  const next = page < pages ? `${basePath}${buildQuery({ ...params, page: page + 1 })}` : null
  return (
    <nav className="adm-pagination" aria-label="Paginasi">
      {prev ? (
        <Link href={prev} rel="prev">
          ← Sebelumnya
        </Link>
      ) : (
        <span aria-disabled="true">← Sebelumnya</span>
      )}
      <span>
        Halaman {formatNumber(Math.min(page, pages))} dari {formatNumber(pages)} · {formatNumber(total)} data
      </span>
      {next ? (
        <Link href={next} rel="next">
          Berikutnya →
        </Link>
      ) : (
        <span aria-disabled="true">Berikutnya →</span>
      )}
    </nav>
  )
}

const BADGE_TONE: Record<string, string> = {
  Active: 'adm-badge-ok',
  Approved: 'adm-badge-ok',
  Pending: 'adm-badge-warn',
  Inactive: '',
  Rejected: 'adm-badge-bad',
  Paid: 'adm-badge-ok',
  Failed: 'adm-badge-bad',
  Terbit: 'adm-badge-ok',
  Draft: 'adm-badge-warn',
  Hadir: 'adm-badge-ok',
  Terdaftar: 'adm-badge-warn',
  'Tidak Hadir': 'adm-badge-bad',
}

export function StatusBadge({ value, label }: { value: string; label: string }) {
  return <span className={`adm-badge ${BADGE_TONE[value] ?? ''}`.trim()}>{label}</span>
}

/** Tautan eksternal aman: hanya http(s), tab baru dengan rel="noopener noreferrer"; selain itu teks biasa. */
export function ExternalLink({ href, children }: { href: string | null | undefined; children?: ReactNode }) {
  const safe = safeHttpUrl(href)
  if (!safe) return href ? <span>{href} (tautan tidak aman, tidak ditautkan)</span> : <span>—</span>
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      {children ?? safe}
      <span className="adm-visually-hidden"> (membuka tab baru)</span>
    </a>
  )
}

export function LoadingBlock({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <p className="adm-muted" aria-busy="true" role="status">
      {label}
    </p>
  )
}

/** Pesan galat pemuatan data (DB tidak tersedia, dll.) tanpa detail teknis. */
export function LoadError({ code }: { code: string }) {
  return (
    <p className="adm-message adm-message-error" role="alert">
      {code === 'unavailable' ? 'Database sedang tidak tersedia. Coba lagi nanti.' : 'Gagal memuat data. Coba lagi.'}
    </p>
  )
}

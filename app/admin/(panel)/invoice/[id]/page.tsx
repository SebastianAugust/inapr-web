import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { formatDateTime, formatRupiah, INVOICE_STATUS_LABEL, isoOrUndefined } from '@/lib/admin/format'
import type { RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { hasRole } from '@/lib/auth/session'
import { getInvoice } from '@/lib/invoices'
import { canTransitionInvoice, INVOICE_STATUSES } from '@/lib/rules'
import { RowActionForm } from '../../../_components/form-bits'
import { LoadError, LoadingBlock, StatusBadge } from '../../../_components/list-tools'
import { setInvoiceStatusAction } from '../actions'
import { InvoiceParty } from '../party'

export const metadata: Metadata = { title: 'Detail invoice' }

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }

export default function InvoiceDetailPage(props: Props) {
  return (
    <>
      <p>
        <Link href="/admin/invoice">← Kembali ke daftar invoice</Link>
      </p>
      <h1>Detail invoice</h1>
      <Suspense fallback={<LoadingBlock />}>
        <InvoiceDetail {...props} />
      </Suspense>
    </>
  )
}

async function InvoiceDetail({ params, searchParams }: Props) {
  const admin = await requireAdmin()
  const { id } = await params
  const sp = await searchParams
  const res = await getInvoice(id)
  if (!res.ok) {
    if (res.code === 'not_found') notFound()
    return <LoadError code={res.code} />
  }
  const i = res.item
  const superadmin = hasRole(admin, 'superadmin')
  // Pilihan hanya transisi yang sah untuk peran ini; server tetap memvalidasi ulang (lib/rules canTransitionInvoice).
  const next = INVOICE_STATUSES.filter((s) => canTransitionInvoice(i.status, s, { superadmin }))
  return (
    <>
      {sp.dibuat === '1' ? (
        <p className="adm-message" role="status">
          Invoice {i.nomor_invoice} dibuat dengan status Pending.
        </p>
      ) : null}
      <section className="adm-panel" aria-labelledby="inv-title">
        <h2 id="inv-title" className="adm-mono">
          {i.nomor_invoice}
        </h2>
        <dl className="adm-dl">
          <dt>Ditagihkan ke</dt>
          <dd>
            <InvoiceParty invoice={i} />
          </dd>
          <dt>Jumlah</dt>
          <dd>{formatRupiah(i.jumlah)}</dd>
          <dt>Status</dt>
          <dd>
            <StatusBadge value={i.status} label={INVOICE_STATUS_LABEL[i.status] ?? i.status} />
          </dd>
          <dt>Dibuat</dt>
          <dd>
            <time dateTime={isoOrUndefined(i.created_at)}>{formatDateTime(i.created_at)}</time>
          </dd>
          <dt>Diubah</dt>
          <dd>
            <time dateTime={isoOrUndefined(i.updated_at)}>{formatDateTime(i.updated_at)}</time>
          </dd>
        </dl>
      </section>
      <section className="adm-panel" aria-labelledby="status-title">
        <h2 id="status-title">Ubah status</h2>
        <p className="adm-hint">
          Pending → Paid/Failed; Failed → Pending/Paid. Invoice Paid hanya dapat dikoreksi oleh superadmin.
        </p>
        {next.length === 0 ? (
          <p className="adm-muted">Tidak ada perubahan status yang diizinkan untuk peran Anda.</p>
        ) : (
          <RowActionForm
            action={setInvoiceStatusAction}
            id={i.id}
            label="Ubah status"
            variant="primary"
            confirm={{ prompt: `Ubah status invoice ${i.nomor_invoice}? Perubahan dicatat di audit log.`, confirmLabel: 'Ya, ubah status' }}
          >
            <label htmlFor="inv-status">Status baru</label>
            <select id="inv-status" name="status" defaultValue={next[0]}>
              {next.map((s) => (
                <option key={s} value={s}>
                  {INVOICE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </RowActionForm>
        )}
      </section>
    </>
  )
}

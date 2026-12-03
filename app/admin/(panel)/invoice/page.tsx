import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { formatDateTime, formatRupiah, INVOICE_STATUS_LABEL, isoOrUndefined } from '@/lib/admin/format'
import { PAGE_SIZE, parseEnum, parsePage, parseQuery, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { listInvoices } from '@/lib/invoices'
import { INVOICE_STATUSES } from '@/lib/rules'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'
import { InvoiceParty } from './party'

export const metadata: Metadata = { title: 'Invoice' }

type Props = { searchParams: Promise<RawParams> }

export default function InvoicesPage({ searchParams }: Props) {
  return (
    <>
      <h1>Invoice</h1>
      <p className="adm-actions">
        <Link href="/admin/invoice/baru" className="adm-button adm-button-inline" style={{ textDecoration: 'none' }}>
          Buat invoice
        </Link>
      </p>
      <p className="adm-muted">Pencatatan tagihan manual; tidak ada pembayaran online.</p>
      <Suspense fallback={<LoadingBlock />}>
        <InvoiceList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function InvoiceList({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const status = parseEnum(sp.status, INVOICE_STATUSES)
  const q = parseQuery(sp.q)
  const page = parsePage(sp.page)
  const res = await listInvoices({ status, q, page, pageSize: PAGE_SIZE })
  return (
    <>
      <FilterForm
        action="/admin/invoice"
        idPrefix="inv"
        q={q}
        qLabel="Cari nomor invoice atau nama"
        selects={[{ name: 'status', label: 'Status', value: status, options: INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_STATUS_LABEL[s] })) }]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>
                Invoice{status ? ` berstatus ${status}` : ''}
                {q ? `, kata kunci "${q}"` : ''} (terbaru dulu)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nomor</th>
                  <th scope="col">Ditagihkan ke</th>
                  <th scope="col" className="adm-num">
                    Jumlah
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Dibuat</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="adm-empty">
                      Belum ada invoice yang cocok.
                    </td>
                  </tr>
                ) : (
                  res.items.map((i) => (
                    <tr key={i.id}>
                      <th scope="row" className="adm-mono">
                        <Link href={`/admin/invoice/${i.id}`}>{i.nomor_invoice}</Link>
                      </th>
                      <td className="adm-cell-wrap">
                        <InvoiceParty invoice={i} />
                      </td>
                      <td className="adm-num">{formatRupiah(i.jumlah)}</td>
                      <td>
                        <StatusBadge value={i.status} label={i.status} />
                      </td>
                      <td>
                        <time dateTime={isoOrUndefined(i.created_at)}>{formatDateTime(i.created_at)}</time>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/invoice" params={{ status, q }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

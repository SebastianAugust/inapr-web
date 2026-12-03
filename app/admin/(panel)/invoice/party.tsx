import Link from 'next/link'
import { buildQuery } from '@/lib/admin/schemas'
import type { AdminInvoice } from '@/lib/invoices'

/** Tautan ke pihak tertagih: detail anggota, atau daftar peserta kegiatan (dicari dengan nama peserta). */
export function InvoiceParty({ invoice: i }: { invoice: AdminInvoice }) {
  if (i.anggota_id !== null) {
    return (
      <>
        Anggota: <Link href={`/admin/anggota/${i.anggota_id}`}>{i.anggota_nama ?? `#${i.anggota_id}`}</Link>
        {i.anggota_member_id ? <span className="adm-muted"> ({i.anggota_member_id})</span> : null}
      </>
    )
  }
  if (i.peserta_id !== null && i.kegiatan_id !== null) {
    return (
      <>
        Peserta: <Link href={`/admin/peserta/${i.kegiatan_id}${buildQuery({ q: i.peserta_nama ?? undefined })}`}>{i.peserta_nama ?? `#${i.peserta_id}`}</Link>
        {i.kegiatan_tema ? <span className="adm-muted"> — {i.kegiatan_tema}</span> : null}
      </>
    )
  }
  return <span className="adm-muted">Anggota sudah dihapus</span>
}

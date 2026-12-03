import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { parseIdParam, type RawParams } from '@/lib/admin/schemas'
import { requireAdmin } from '@/lib/auth/dal'
import { getMemberDetail } from '@/lib/members'
import { getParticipantBrief } from '@/lib/webinar_registrations'
import { LoadingBlock } from '../../../_components/list-tools'
import { InvoiceForm } from '../invoice-form'

export const metadata: Metadata = { title: 'Buat invoice' }

type Props = { searchParams: Promise<RawParams> }

export default function NewInvoicePage({ searchParams }: Props) {
  return (
    <>
      <p>
        <Link href="/admin/invoice">← Kembali ke daftar invoice</Link>
      </p>
      <h1>Buat invoice</h1>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewInvoice searchParams={searchParams} />
      </Suspense>
    </>
  )
}

/** ?anggota=ID atau ?peserta=ID (dari tombol "Buat invoice") mengisi formulir dan menampilkan nama untuk dicek. */
async function NewInvoice({ searchParams }: Props) {
  await requireAdmin()
  const sp = await searchParams
  const anggota = parseIdParam(sp.anggota)
  const peserta = anggota === undefined ? parseIdParam(sp.peserta) : undefined
  let who: string | null = null
  if (anggota !== undefined) {
    const r = await getMemberDetail(anggota)
    who = r.ok ? `Anggota: ${r.item.nama}${r.item.member_id ? ` (${r.item.member_id})` : ''}` : 'Anggota tidak ditemukan.'
  } else if (peserta !== undefined) {
    const r = await getParticipantBrief(peserta)
    who = r.ok ? `Peserta: ${r.item.nama} — ${r.item.tema}` : 'Peserta tidak ditemukan.'
  }
  return (
    <>
      {who ? (
        <p className="adm-message" role="status">
          {who}
        </p>
      ) : (
        <p className="adm-hint">
          Buka dari detail <Link href="/admin/anggota">anggota</Link> atau daftar <Link href="/admin/peserta">peserta</Link> agar id terisi
          otomatis.
        </p>
      )}
      <InvoiceForm
        initial={{
          target: peserta !== undefined ? 'peserta' : 'anggota',
          target_id: String(anggota ?? peserta ?? ''),
        }}
      />
    </>
  )
}

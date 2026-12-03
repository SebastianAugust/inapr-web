import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { requireAdmin } from '@/lib/auth/dal'
import { LoadingBlock } from '../../../_components/list-tools'
import { MemberForm } from '../member-form'

export const metadata: Metadata = { title: 'Tambah anggota' }

export default function NewMemberPage() {
  return (
    <>
      <p>
        <Link href="/admin/anggota">← Kembali ke daftar anggota</Link>
      </p>
      <h1>Tambah anggota</h1>
      <p className="adm-muted">Anggota yang ditambahkan langsung berstatus Aktif dan Member ID diterbitkan otomatis.</p>
      <Suspense fallback={<LoadingBlock label="Memeriksa sesi…" />}>
        <NewMember />
      </Suspense>
    </>
  )
}

async function NewMember() {
  await requireAdmin()
  return (
    <MemberForm
      mode="create"
      initial={{ nama: '', email: '', institusi: '', tahun_daftar: '', tampil_di_publik: true }}
    />
  )
}

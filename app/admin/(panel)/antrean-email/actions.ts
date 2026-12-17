'use server'

import { errorState, failMessage, okState, type ActionState } from '@/lib/admin/action-core'
import { adminIdSchema, formFields } from '@/lib/admin/schemas'
import { authorizeAction } from '@/lib/admin/server'
import { resendOutboxEmail } from '@/lib/email-outbox'

// Khusus superadmin. Konfirmasi dua tahap ada di UI (RowActionForm + confirm); hasil tercatat di audit_log (email.resend).
export async function resendEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  const parsed = adminIdSchema.safeParse(formFields(formData, ['id']))
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await resendOutboxEmail(parsed.data.id, auth.actor)
  if (!r.ok) {
    if (r.code === 'already_sent') return errorState('Email ini sudah terkirim; tidak dikirim ulang.')
    if (r.code === 'not_configured') return errorState('SMTP belum dikonfigurasi; email tidak bisa dikirim.')
    if (r.code === 'busy') return errorState('Email ini sedang dikirim proses lain. Muat ulang sebentar lagi.')
    return errorState(failMessage(r.code))
  }
  // Sengaja tanpa refresh(): dengan filter "Gagal" baris akan hilang dari daftar dan pesan hasil ikut lenyap.
  return r.status === 'sent'
    ? okState('Email terkirim. Muat ulang halaman untuk memperbarui status.')
    : errorState(`Pengiriman gagal lagi (${r.galat ?? 'galat'}). Tetap di antrean.`)
}

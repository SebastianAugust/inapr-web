'use server'

import { after } from 'next/server'
import { approveRegistrationFlow, rejectRegistrationFlow, type RegistrationDeps } from '@/lib/admin/flows'
import type { ActionState } from '@/lib/admin/action-core'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidatePublic } from '@/lib/admin/server'
import { createOutboxMailer } from '@/lib/email-outbox'
import { verifyRegistration } from '@/lib/registrations'

// Setiap aksi: authorizeAction() (asal + sesi DB + peran) -> alur tervalidasi zod -> verifyRegistration (transaksi atomik,
// FOR UPDATE, hanya dari Pending, audit_log) -> updateTag('public:members') -> email: simpan ke email_outbox lalu kirim
// SETELAH respons (after). Tanpa SMTP: NOOP (log "email dilewati"). Kegagalan email tidak menggagalkan aksi (R15).

const deps: RegistrationDeps = {
  verify: verifyRegistration,
  mailer: createOutboxMailer((task) => after(task)),
  invalidate: invalidatePublic,
}

export async function approveRegistrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return approveRegistrationFlow(deps, auth.actor, formFields(formData, ['id']))
}

export async function rejectRegistrationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return rejectRegistrationFlow(deps, auth.actor, formFields(formData, ['id', 'alasan']))
}

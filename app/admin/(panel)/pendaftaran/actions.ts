'use server'

import { approveRegistrationFlow, rejectRegistrationFlow, type RegistrationDeps } from '@/lib/admin/flows'
import type { ActionState } from '@/lib/admin/action-core'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidatePublic } from '@/lib/admin/server'
import { mailer } from '@/lib/mailer'
import { verifyRegistration } from '@/lib/registrations'

// Setiap aksi: authorizeAction() (asal + sesi DB + peran) -> alur tervalidasi zod -> verifyRegistration (transaksi atomik,
// FOR UPDATE, hanya dari Pending, audit_log) -> updateTag('public:members') -> mailer NOOP.

const deps: RegistrationDeps = { verify: verifyRegistration, mailer, invalidate: invalidatePublic }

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

'use server'

import { refresh } from 'next/cache'
import { errorState, failMessage, okState, type ActionState } from '@/lib/admin/action-core'
import { adminCreateSchema, adminIdSchema, adminRoleSchema, fieldErrors, formFields } from '@/lib/admin/schemas'
import { authorizeAction } from '@/lib/admin/server'
import { createAdminAccount, resetAdminPassword, revokeAdminSessions, setAdminActive, setAdminRole } from '@/lib/admins'

// SEMUA aksi di berkas ini khusus superadmin: authorizeAction('superadmin') menolak pengurus (galat "akses ditolak").
// Password sementara hanya dikembalikan di state aksi (sekali tampil), tidak dicatat di log/audit.

export async function createAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  const raw = formFields(formData, ['email', 'nama', 'peran'])
  const parsed = adminCreateSchema.safeParse(raw)
  if (!parsed.success) return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values: raw })
  const r = await createAdminAccount(parsed.data, auth.actor)
  if (!r.ok) {
    return errorState(failMessage(r.code, r.field), {
      fieldErrors: r.code === 'duplicate' ? { email: 'Email sudah dipakai akun admin lain.' } : undefined,
      values: raw,
    })
  }
  refresh()
  return okState('Akun admin dibuat. Berikan password sementara berikut lewat jalur aman; minta pemilik segera menggantinya.', {
    tempPassword: r.tempPassword,
    id: String(r.id),
  })
}

async function simple(
  formData: FormData,
  run: (id: number, actor: Parameters<typeof setAdminActive>[2]) => Promise<{ ok: true } | { ok: false; code: string; field?: string }>,
  message: string,
): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  const parsed = adminIdSchema.safeParse(formFields(formData, ['id']))
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await run(parsed.data.id, auth.actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  refresh()
  return okState(message)
}

export async function deactivateAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return simple(formData, (id, actor) => setAdminActive(id, false, actor), 'Akun dinonaktifkan dan semua sesinya dicabut.')
}

export async function activateAdminAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return simple(formData, (id, actor) => setAdminActive(id, true, actor), 'Akun diaktifkan kembali.')
}

export async function revokeSessionsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return simple(formData, (id, actor) => revokeAdminSessions(id, actor), 'Semua sesi akun ini dicabut.')
}

export async function changeRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  const parsed = adminRoleSchema.safeParse(formFields(formData, ['id', 'peran']))
  if (!parsed.success) return errorState('Peran tidak valid.', { fieldErrors: fieldErrors(parsed.error) })
  const r = await setAdminRole(parsed.data.id, parsed.data.peran, auth.actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  refresh()
  return okState('Peran diperbarui (berlaku seketika).')
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  const parsed = adminIdSchema.safeParse(formFields(formData, ['id']))
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await resetAdminPassword(parsed.data.id, auth.actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  refresh()
  return okState('Password direset, akun dibuka kuncinya, dan semua sesinya dicabut. Password sementara (sekali tampil):', {
    tempPassword: r.tempPassword,
  })
}

'use server'

import type { ActionState } from '@/lib/admin/action-core'
import { attendanceFlow, deleteParticipantFlow, type ParticipantDeps } from '@/lib/admin/content-flows'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { deleteParticipant, setAttendance } from '@/lib/webinar_registrations'

// Setiap aksi: authorizeAction() -> validasi zod -> lib/webinar_registrations (transaksi + audit_log) -> refresh().
// Data peserta privat: tidak ada tag publik yang berubah.

const deps: ParticipantDeps = { setAttendance, remove: deleteParticipant, invalidate: invalidateAndRefresh }

export async function setAttendanceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return attendanceFlow(deps, auth.actor, formFields(formData, ['id', 'status_kehadiran']))
}

/** Hapus peserta: ditolak bila sudah ada invoice untuk peserta ini. */
export async function deleteParticipantAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return deleteParticipantFlow(deps, auth.actor, formFields(formData, ['id']))
}

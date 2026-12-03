'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { ACTIVITY_SPEC, deleteEntityFlow, saveEntityFlow, type ActivityValues, type EntityDeps } from '@/lib/admin/content-flows'
import { ACTIVITY_FIELDS } from '@/lib/admin/content-schemas'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { createActivity, deleteActivity, updateActivity } from '@/lib/activities'

// Setiap aksi: authorizeAction() -> validasi zod (content-flows) -> lib/activities (validasi lapis kedua, transaksi,
// audit_log) -> updateTag('public:activities') + refresh().

const deps: EntityDeps<ActivityValues> = {
  create: createActivity,
  update: updateActivity,
  remove: deleteActivity,
  invalidate: invalidateAndRefresh,
}

export async function createActivityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await saveEntityFlow(ACTIVITY_SPEC, deps, auth.actor, formFields(formData, ACTIVITY_FIELDS), 'create')
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/kegiatan/${result.data.id}?dibuat=1`)
  return result
}

export async function updateActivityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return saveEntityFlow(ACTIVITY_SPEC, deps, auth.actor, formFields(formData, ['id', ...ACTIVITY_FIELDS]), 'update')
}

/** Hapus kegiatan: ditolak bila ada peserta/invoice terkait (dicek di lib dalam transaksi). */
export async function deleteActivityAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await deleteEntityFlow(ACTIVITY_SPEC, deps, auth.actor, formFields(formData, ['id']))
  if (result.status === 'ok') redirect('/admin/kegiatan?dihapus=1')
  return result
}

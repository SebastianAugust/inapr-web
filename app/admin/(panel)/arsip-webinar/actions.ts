'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { ARCHIVE_SPEC, deleteEntityFlow, saveEntityFlow, type ArchiveValues, type EntityDeps } from '@/lib/admin/content-flows'
import { ARCHIVE_FIELDS } from '@/lib/admin/content-schemas'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { createActivityArchive, deleteActivityArchive, updateActivityArchive } from '@/lib/activity_archives'

// Setiap aksi: authorizeAction() -> validasi zod -> lib/activity_archives (transaksi + audit_log)
// -> updateTag('public:archives') + refresh().

const deps: EntityDeps<ArchiveValues> = {
  create: createActivityArchive,
  update: updateActivityArchive,
  remove: deleteActivityArchive,
  invalidate: invalidateAndRefresh,
}

export async function createArchiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await saveEntityFlow(ARCHIVE_SPEC, deps, auth.actor, formFields(formData, ARCHIVE_FIELDS), 'create')
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/arsip-webinar/${result.data.id}?dibuat=1`)
  return result
}

export async function updateArchiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return saveEntityFlow(ARCHIVE_SPEC, deps, auth.actor, formFields(formData, ['id', ...ARCHIVE_FIELDS]), 'update')
}

export async function deleteArchiveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await deleteEntityFlow(ARCHIVE_SPEC, deps, auth.actor, formFields(formData, ['id']))
  if (result.status === 'ok') redirect('/admin/arsip-webinar?dihapus=1')
  return result
}

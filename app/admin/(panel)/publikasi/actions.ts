'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { deleteEntityFlow, PUBLICATION_SPEC, saveEntityFlow, type EntityDeps, type PublicationValues } from '@/lib/admin/content-flows'
import { PUBLICATION_FIELDS } from '@/lib/admin/content-schemas'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { createPublication, deletePublication, updatePublication } from '@/lib/publications'

// Setiap aksi: authorizeAction() -> validasi zod -> lib/publications (transaksi + audit_log)
// -> updateTag('public:publications') + refresh().

const deps: EntityDeps<PublicationValues> = {
  create: createPublication,
  update: updatePublication,
  remove: deletePublication,
  invalidate: invalidateAndRefresh,
}

export async function createPublicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await saveEntityFlow(PUBLICATION_SPEC, deps, auth.actor, formFields(formData, PUBLICATION_FIELDS), 'create')
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/publikasi/${result.data.id}?dibuat=1`)
  return result
}

export async function updatePublicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return saveEntityFlow(PUBLICATION_SPEC, deps, auth.actor, formFields(formData, ['id', ...PUBLICATION_FIELDS]), 'update')
}

export async function deletePublicationAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await deleteEntityFlow(PUBLICATION_SPEC, deps, auth.actor, formFields(formData, ['id']))
  if (result.status === 'ok') redirect('/admin/publikasi?dihapus=1')
  return result
}

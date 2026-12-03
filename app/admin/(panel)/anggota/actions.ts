'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { createMemberFlow, deactivateMemberFlow, updateMemberFlow, type MemberDeps } from '@/lib/admin/flows'
import { formFields, MEMBER_FIELDS } from '@/lib/admin/schemas'
import { authorizeAction, invalidatePublic } from '@/lib/admin/server'
import { getMemberDetail, registerNewMember, setMemberStatus, updateMember } from '@/lib/members'

// Setiap aksi: authorizeAction() -> validasi zod (flows) -> lib/members (validasi lapis kedua, transaksi, audit_log)
// -> updateTag('public:members').

const deps: MemberDeps = {
  create: registerNewMember,
  get: (id) => getMemberDetail(id),
  update: updateMember,
  setStatus: setMemberStatus,
  invalidate: invalidatePublic,
}

export async function createMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await createMemberFlow(deps, auth.actor, formFields(formData, MEMBER_FIELDS))
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/anggota/${result.data.id}?dibuat=1`)
  return result
}

export async function updateMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return updateMemberFlow(deps, auth.actor, formFields(formData, ['id', 'status', ...MEMBER_FIELDS]))
}

export async function deactivateMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return deactivateMemberFlow(deps, auth.actor, formFields(formData, ['id']))
}

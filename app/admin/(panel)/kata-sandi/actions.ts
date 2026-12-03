'use server'

import { errorState, failMessage, type ActionState } from '@/lib/admin/action-core'
import { changeOwnPasswordFlow } from '@/lib/admin/accounts-core'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction } from '@/lib/admin/server'
import { loadOwnPassword, saveOwnPassword } from '@/lib/admins'
import { hashPassword, verifyPassword } from '@/lib/auth/password'
import { DbError } from '@/lib/db'
import { limitPasswordChange } from '@/lib/rate-limit'

/** Semua admin: ganti kata sandi sendiri (verifikasi kata sandi lama; sesi lain dicabut, sesi ini tetap). */
export async function changeOwnPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const ip = auth.actor.ip ?? null
  try {
    return await changeOwnPasswordFlow(
      {
        load: loadOwnPassword,
        verify: verifyPassword,
        hash: hashPassword,
        save: (adminId, keep, hash) => saveOwnPassword(adminId, keep, hash, ip),
        allow: (adminId) => limitPasswordChange(adminId).ok,
      },
      { adminId: auth.session.adminId, sessionId: auth.session.sessionId },
      formFields(formData, ['lama', 'baru', 'konfirmasi']),
    )
  } catch (err) {
    if (err instanceof DbError) return errorState(failMessage('unavailable'))
    throw err
  }
}

'use server'

import type { ActionState } from '@/lib/admin/action-core'
import { numberSettingFlow, type NumberSettingDeps } from '@/lib/admin/content-flows'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { getNumberSettings, updateNumberSetting } from '@/lib/id_generator'

// KHUSUS superadmin. Pola hanya token [TAHUN]/[NOMOR] (validatePattern); penghitung hanya boleh naik — dicek di alur
// dan lagi di lib dalam transaksi FOR UPDATE (aman terhadap penerbitan nomor paralel). Perubahan dicatat di audit_log.

const deps: NumberSettingDeps = {
  get: async (jenis) => {
    const r = await getNumberSettings()
    if (!r.ok) return null
    const s = r.items.find((i) => i.jenis === jenis)
    return s ? { pola: s.pola, penghitung_terakhir: s.penghitung_terakhir } : null
  },
  update: updateNumberSetting,
  invalidate: invalidateAndRefresh,
}

export async function updateNumberSettingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction('superadmin')
  if (!auth.ok) return auth.state
  return numberSettingFlow(deps, auth.actor, formFields(formData, ['jenis', 'pola', 'penghitung_terakhir']))
}

import 'server-only'
import { refresh, updateTag } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Actor } from '../audit.ts'
import { ADMIN_LOGIN_PAGE, type AdminRole } from '../auth/constants.ts'
import { getAdminSession } from '../auth/dal.ts'
import { isSameOriginRequest } from '../auth/request-guard.ts'
import { clientIp } from '../http.ts'
import { errorState, gate, GATE_MESSAGES, type ActionState, type GateSession } from './action-core.ts'

/**
 * Pembuka WAJIB setiap server action admin:
 *   const auth = await authorizeAction('superadmin')   // atau tanpa argumen untuk semua admin
 *   if (!auth.ok) return auth.state
 * - Asal permintaan same-origin (pertahanan berlapis selain proxy.ts dan pemeriksaan Origin bawaan Next).
 * - Sesi diverifikasi ke DB (bukan hanya cookie). Tanpa sesi -> redirect /admin/login.
 * - Peran kurang -> ActionState galat "akses ditolak" (tidak mengubah apa pun).
 */
export type AuthorizedAction = { ok: true; session: GateSession; actor: Actor & { adminId: number } }

export async function authorizeAction(role?: AdminRole): Promise<AuthorizedAction | { ok: false; state: ActionState }> {
  const h = await headers()
  const sameOrigin = isSameOriginRequest(h)
  const state = sameOrigin ? await getAdminSession() : ({ status: 'none' } as const)
  const g = gate(state, { role, sameOrigin })
  if (!g.ok) {
    if (g.reason === 'unauthenticated') redirect(ADMIN_LOGIN_PAGE)
    return { ok: false, state: errorState(GATE_MESSAGES[g.reason]) }
  }
  const ip = clientIp({ headers: h } as unknown as Request)
  return {
    ok: true,
    session: g.session,
    actor: { adminId: g.session.adminId, ip: ip === 'unknown' ? null : ip, superadmin: g.session.peran === 'superadmin' },
  }
}

/** Invalidasi seketika cache data publik (read-your-own-writes). Hanya boleh dipanggil dari server action. */
export function invalidatePublic(tags: string[]): void {
  for (const tag of new Set(tags)) updateTag(tag)
}

/**
 * Setelah mutasi admin (R8): `updateTag` untuk tiap tag publik yang berubah (API publik langsung mutakhir) lalu
 * `refresh()` agar halaman panel yang sedang dibuka memuat data terbaru. Hanya dari server action.
 */
export function invalidateAndRefresh(tags: string[]): void {
  invalidatePublic(tags)
  refresh()
}

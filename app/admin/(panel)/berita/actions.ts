'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { deleteEntityFlow, NEWS_SPEC, saveEntityFlow, type EntityDeps, type NewsValues } from '@/lib/admin/content-flows'
import { NEWS_FIELDS } from '@/lib/admin/content-schemas'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { createNews, deleteNews, updateNews, type NewsInput } from '@/lib/news'

// Setiap aksi: authorizeAction() -> validasi zod -> lib/news (slug unik, transaksi, audit_log)
// -> updateTag('public:news') + refresh(). Hanya status Terbit yang tampil di /api/public/news.

/** Slug kosong: saat buat -> otomatis dari judul (unik); saat ubah -> slug lama dipertahankan (URL stabil). */
function toInput(v: NewsValues): NewsInput {
  const { slug, ...rest } = v
  return slug ? { ...rest, slug } : rest
}

const deps: EntityDeps<NewsValues> = {
  create: (v, actor) => createNews(toInput(v), actor),
  update: (id, v, actor) => updateNews(id, toInput(v), actor),
  remove: deleteNews,
  invalidate: invalidateAndRefresh,
}

export async function createNewsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await saveEntityFlow(NEWS_SPEC, deps, auth.actor, formFields(formData, NEWS_FIELDS), 'create')
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/berita/${result.data.id}?dibuat=1`)
  return result
}

export async function updateNewsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return saveEntityFlow(NEWS_SPEC, deps, auth.actor, formFields(formData, ['id', ...NEWS_FIELDS]), 'update')
}

export async function deleteNewsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await deleteEntityFlow(NEWS_SPEC, deps, auth.actor, formFields(formData, ['id']))
  if (result.status === 'ok') redirect('/admin/berita?dihapus=1')
  return result
}

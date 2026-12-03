import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { getActivitiesCatalog, getPublicActivity } from './activities.ts'
import { getActivityArchives } from './activity_archives.ts'
import { getPublicMemberList } from './members.ts'
import { getPublicNews, getPublicNewsBySlug } from './news.ts'
import { getPublicPublications } from './publications.ts'
import { PUBLIC_TAGS } from './public-tags.ts'
import {
  toActivities,
  toActivity,
  toArchives,
  toMembers,
  toNews,
  toNewsDetail,
  toPublications,
  type ActivityOut,
  type ArchiveOut,
  type MemberOut,
  type NewsDetailOut,
  type NewsOut,
  type PublicationOut,
} from './public-contract.ts'

/**
 * Data publik dengan cache memori Next (`use cache`, cacheComponents aktif).
 *
 * Strategi (docs/API.md, "Cache"):
 * - Route handler memanggil `connection()` lebih dulu, jadi TIDAK diprerender saat `next build`
 *   (build tidak butuh MySQL). Fungsi di bawah berjalan saat permintaan, hasilnya disimpan di cache memori proses.
 * - cacheLife: revalidate 60 dtk (sesudahnya disajikan basi + disegarkan di latar), expire 10 menit.
 * - Kegagalan DB DILEMPAR (PublicDataError), bukan dikembalikan, agar hasil gagal tidak pernah masuk cache.
 * - Tag `public:<sumber>` untuk invalidasi seketika dari admin (R7/R8: `updateTag` di Server Action / `revalidateTag(tag, 'max')` di route handler).
 * - Di depan itu, header Cache-Control (s-maxage) untuk CDN/proxy bila ada.
 */

export class PublicDataError extends Error {
  readonly kind: 'unavailable' | 'error'
  constructor(kind: 'unavailable' | 'error') {
    super(`public data: ${kind}`)
    this.kind = kind
    this.name = 'PublicDataError'
  }
}

function raise(code: string): never {
  throw new PublicDataError(code === 'unavailable' ? 'unavailable' : 'error')
}

export { PUBLIC_TAGS }

export async function cachedMembers(): Promise<MemberOut[]> {
  'use cache'
  cacheLife({ stale: 60, revalidate: 60, expire: 600 })
  cacheTag(PUBLIC_TAGS.members)
  const r = await getPublicMemberList()
  if (!r.ok) raise(r.code)
  return toMembers(r.items)
}

export async function cachedArchives(): Promise<ArchiveOut[]> {
  'use cache'
  cacheLife({ stale: 60, revalidate: 60, expire: 600 })
  cacheTag(PUBLIC_TAGS.archives)
  const r = await getActivityArchives()
  if (!r.ok) raise(r.code)
  return toArchives(r.items)
}

export async function cachedActivities(): Promise<ActivityOut[]> {
  'use cache'
  cacheLife({ stale: 60, revalidate: 60, expire: 600 })
  cacheTag(PUBLIC_TAGS.activities)
  const r = await getActivitiesCatalog()
  if (!r.ok) raise(r.code)
  return toActivities(r.items)
}

/** null = tidak ada / tidak terbit (ikut di-cache singkat; id sudah lolos pola sebelum sampai sini). */
export async function cachedActivity(id: string): Promise<ActivityOut | null> {
  'use cache'
  cacheLife({ stale: 30, revalidate: 30, expire: 300 })
  cacheTag(PUBLIC_TAGS.activities)
  const r = await getPublicActivity(id)
  if (!r.ok) return r.code === 'not_found' ? null : raise(r.code)
  return toActivity(r.item)
}

export async function cachedNews(): Promise<NewsOut[]> {
  'use cache'
  cacheLife({ stale: 60, revalidate: 60, expire: 600 })
  cacheTag(PUBLIC_TAGS.news)
  const r = await getPublicNews()
  if (!r.ok) raise(r.code)
  return toNews(r.items)
}

export async function cachedNewsItem(slug: string): Promise<NewsDetailOut | null> {
  'use cache'
  cacheLife({ stale: 30, revalidate: 30, expire: 300 })
  cacheTag(PUBLIC_TAGS.news)
  const r = await getPublicNewsBySlug(slug)
  if (!r.ok) return r.code === 'not_found' ? null : raise(r.code)
  return toNewsDetail(r.item)
}

export async function cachedPublications(): Promise<PublicationOut[]> {
  'use cache'
  cacheLife({ stale: 60, revalidate: 60, expire: 600 })
  cacheTag(PUBLIC_TAGS.publications)
  const r = await getPublicPublications()
  if (!r.ok) raise(r.code)
  return toPublications(r.items)
}

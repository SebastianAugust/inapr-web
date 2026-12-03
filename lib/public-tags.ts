/**
 * Tag cache data publik (murni, tanpa Next): dipakai `cacheTag` di lib/public-data.ts dan invalidasi admin
 * (`updateTag` di server action R7/R8). Satu sumber agar nama tag tidak berbeda.
 */
export const PUBLIC_TAGS = {
  members: 'public:members',
  archives: 'public:archives',
  activities: 'public:activities',
  news: 'public:news',
  publications: 'public:publications',
} as const

export type PublicTag = (typeof PUBLIC_TAGS)[keyof typeof PUBLIC_TAGS]

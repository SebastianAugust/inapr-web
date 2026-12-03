/**
 * Tema panel admin (R11). Murni (tanpa Next/React), dipakai skrip inline (server) dan komponen klien.
 *
 * - DEFAULT TERANG. Preferensi sistem (prefers-color-scheme) sengaja TIDAK dipakai sebagai default.
 * - Pilihan disimpan di localStorage (dibungkus try/catch: mode privat / penyimpanan diblokir -> terang).
 * - Diterapkan lewat `data-theme` di <html> oleh skrip sinkron yang berjalan saat HTML diparse (sebelum paint),
 *   pola dari node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md (bagian Themes).
 *   Tidak membaca cookie di server, jadi tidak memaksa rendering dinamis (cacheComponents).
 */
export type AdminTheme = 'light' | 'dark'

export const ADMIN_THEME_KEY = 'inapr-admin-theme'
export const ADMIN_THEME_DEFAULT: AdminTheme = 'light'

export function isAdminTheme(v: unknown): v is AdminTheme {
  return v === 'light' || v === 'dark'
}

/** Path berkas statis yang memuat ADMIN_THEME_SCRIPT (public/admin-theme.js; di luar matcher proxy /admin/*). */
export const ADMIN_THEME_SRC = '/admin-theme.js'

/**
 * Isi skrip tema: baca pilihan tersimpan, selain itu terang; set data-theme di <html>.
 * Disajikan sebagai public/admin-theme.js (salinan persis; tests/admin.unit.test.ts memeriksa kesamaannya).
 */
export const ADMIN_THEME_SCRIPT =
  `(function(){var t=${JSON.stringify(ADMIN_THEME_DEFAULT)};` +
  `try{var s=localStorage.getItem(${JSON.stringify(ADMIN_THEME_KEY)});if(s==="dark"||s==="light")t=s}catch{}` +
  `document.documentElement.setAttribute("data-theme",t)})()`

/** Pilihan tersimpan (klien). Gagal membaca / nilai asing -> default terang. */
export function readStoredTheme(): AdminTheme {
  try {
    const v = globalThis.localStorage?.getItem(ADMIN_THEME_KEY)
    return isAdminTheme(v) ? v : ADMIN_THEME_DEFAULT
  } catch {
    return ADMIN_THEME_DEFAULT
  }
}

/** Simpan pilihan (klien). Gagal menyimpan tidak menghalangi pergantian tema di halaman ini. */
export function storeTheme(theme: AdminTheme): void {
  try {
    globalThis.localStorage?.setItem(ADMIN_THEME_KEY, theme)
  } catch {
    // penyimpanan tidak tersedia: tema tetap berganti untuk kunjungan ini saja
  }
}

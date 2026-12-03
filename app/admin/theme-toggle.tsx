'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'
import { ADMIN_THEME_DEFAULT, ADMIN_THEME_KEY, readStoredTheme, storeTheme, type AdminTheme } from '@/lib/admin/theme'

/*
 * Tema admin di klien (R11). Sumber kebenaran = atribut data-theme di <html> (diset skrip inline sebelum paint);
 * komponen membaca atribut itu lewat useSyncExternalStore: saat hydration memakai nilai server (terang), lalu
 * menyamakan tanpa galat hydration.
 */

const listeners = new Set<() => void>()

function applyTheme(theme: AdminTheme): void {
  document.documentElement.setAttribute('data-theme', theme)
  for (const l of listeners) l()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  // Tab lain mengganti tema -> ikuti.
  const onStorage = (e: StorageEvent) => {
    if (e.key === ADMIN_THEME_KEY) applyTheme(readStoredTheme())
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

const getSnapshot = (): AdminTheme => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')
const getServerSnapshot = (): AdminTheme => ADMIN_THEME_DEFAULT

/**
 * Menerapkan ulang pilihan tersimpan sebelum paint pada navigasi lunak ke /admin dan pada remount Strict Mode
 * di dev (yang mereset atribut <html>). Di produksi biasanya tanpa efek (skrip inline sudah menyetelnya).
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    const stored = readStoredTheme()
    if (getSnapshot() !== stored || !document.documentElement.hasAttribute('data-theme')) applyTheme(stored)
  }, [])
  return null
}

/** Tombol Terang/Gelap di topbar: label tetap "Tema gelap", keadaan lewat aria-pressed. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const dark = theme === 'dark'
  function toggle() {
    const next: AdminTheme = dark ? 'light' : 'dark'
    storeTheme(next)
    applyTheme(next)
  }
  return (
    <button
      type="button"
      className="adm-button adm-button-secondary adm-button-inline adm-button-small adm-theme-toggle"
      aria-pressed={dark}
      onClick={toggle}
    >
      <span aria-hidden="true" className="adm-theme-icon">
        {dark ? '☾' : '☀'}
      </span>
      Tema gelap
    </button>
  )
}

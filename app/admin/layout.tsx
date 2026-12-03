import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { ADMIN_THEME_SRC } from '@/lib/admin/theme'
import { ThemeSync } from './theme-toggle'
import './admin.css'

export const metadata: Metadata = {
  title: { default: 'Admin INAPR', template: '%s · Admin INAPR' },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'same-origin',
}

// Layout TIDAK memeriksa sesi (layout tidak dirender ulang saat navigasi); tiap halaman memanggil requireAdmin().
// Tema (R11): skrip SINKRON (tanpa async/defer) di awal markup admin menyetel data-theme di <html> SEBELUM konten
// admin diparse/dipaint (default terang; pilihan dari localStorage). Berkas statis, bukan skrip inline, agar kode
// admin tetap tanpa HTML mentah (dijaga tests/admin.unit.test.ts) dan cocok dengan CSP script-src 'self'. ThemeSync
// menjaga atribut pada navigasi lunak / remount dev (skrip yang disisipkan React saat navigasi klien tidak dieksekusi).
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Sinkron DISENGAJA: harus jalan sebelum .adm dipaint (tanpa kilatan tema); berkas < 300 B, hanya area admin. */}
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src={ADMIN_THEME_SRC} />
      <ThemeSync />
      <div className="adm">{children}</div>
    </>
  )
}

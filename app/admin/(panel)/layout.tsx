import type { ReactNode } from 'react'
import { Suspense } from 'react'
import { navFor, roleLabel } from '@/lib/admin/nav'
import { getAdminSession } from '@/lib/auth/dal'
import { AdminChrome } from '../_components/admin-chrome'
import { ThemeToggle } from '../theme-toggle'

/**
 * Kerangka panel admin: tautan lewati-ke-konten, topbar (nama, peran, Keluar), sidebar per peran, <main>.
 * Layout BUKAN batas keamanan (tidak dirender ulang saat navigasi): setiap halaman & aksi tetap memanggil
 * requireAdmin()/requireRole()/authorizeAction(). Sesi dibaca di dalam <Suspense> (Cache Components).
 */
export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <div className="adm-shell">
      <a href="#konten" className="adm-skip">
        Lewati ke konten
      </a>
      <Suspense fallback={<ChromeFallback />}>
        <Chrome />
      </Suspense>
      <main id="konten" className="adm-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  )
}

async function Chrome() {
  const state = await getAdminSession()
  if (state.status !== 'ok') return <AdminChrome items={[]} user={null} />
  const { peran, nama } = state.session
  const items = navFor(peran).map(({ href, label, ready }) => ({ href, label, ready }))
  return <AdminChrome items={items} user={{ nama, peranLabel: roleLabel(peran) }} />
}

/** Kerangka statis selama sesi dibaca (tanpa hook URL agar bisa masuk static shell). */
function ChromeFallback() {
  return (
    <>
      <header className="adm-topbar">
        <span className="adm-topbar-brand">INAPR · Admin</span>
        <ThemeToggle />
      </header>
      <nav id="adm-sidebar" className="adm-sidebar adm-nav" aria-label="Navigasi admin" aria-busy="true" />
    </>
  )
}

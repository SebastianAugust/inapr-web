/**
 * Peta navigasi panel admin + aturan peran per halaman (murni; diuji di tests/admin.unit.test.ts).
 * Menyaring menu hanyalah kenyamanan UI: setiap halaman TETAP memanggil requireAdmin()/requireRole() di server.
 */
import type { AdminRole } from '../auth/constants.ts'

export type NavItem = {
  href: string
  label: string
  /** Peran minimum. 'pengurus' = semua admin; 'superadmin' = superadmin saja. */
  role: AdminRole
  /** false = halaman "segera" (diisi R8). */
  ready: boolean
}

export const ADMIN_NAV: readonly NavItem[] = [
  { href: '/admin', label: 'Dasbor', role: 'pengurus', ready: true },
  { href: '/admin/pendaftaran', label: 'Pendaftaran', role: 'pengurus', ready: true },
  { href: '/admin/anggota', label: 'Anggota', role: 'pengurus', ready: true },
  { href: '/admin/kegiatan', label: 'Kegiatan', role: 'pengurus', ready: true },
  { href: '/admin/peserta', label: 'Peserta', role: 'pengurus', ready: true },
  { href: '/admin/arsip-webinar', label: 'Arsip webinar', role: 'pengurus', ready: true },
  { href: '/admin/berita', label: 'Berita', role: 'pengurus', ready: true },
  { href: '/admin/publikasi', label: 'Publikasi', role: 'pengurus', ready: true },
  { href: '/admin/invoice', label: 'Invoice', role: 'pengurus', ready: true },
  { href: '/admin/pengaturan-nomor', label: 'Pengaturan nomor', role: 'superadmin', ready: true },
  { href: '/admin/audit-log', label: 'Audit log', role: 'superadmin', ready: true },
  { href: '/admin/antrean-email', label: 'Antrean email', role: 'superadmin', ready: true },
  { href: '/admin/akun', label: 'Akun admin', role: 'superadmin', ready: true },
]

/** Superadmin mencakup pengurus (sama dengan hasRole di lib/auth/session.ts). */
export function roleAllows(peran: AdminRole, required: AdminRole): boolean {
  return peran === 'superadmin' || peran === required
}

export function navFor(peran: AdminRole): NavItem[] {
  return ADMIN_NAV.filter((item) => roleAllows(peran, item.role))
}

/** Peran minimum untuk sebuah path admin (path terpanjang yang cocok). */
export function requiredRoleFor(pathname: string): AdminRole {
  let best: NavItem | undefined
  for (const item of ADMIN_NAV) {
    if (item.href === '/admin') continue
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) best = item
    }
  }
  return best?.role ?? 'pengurus'
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/admin') return pathname === '/admin' || pathname === '/admin/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function roleLabel(peran: AdminRole): string {
  return peran === 'superadmin' ? 'Superadmin' : 'Pengurus'
}

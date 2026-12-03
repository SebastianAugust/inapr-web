import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './admin.css'

export const metadata: Metadata = {
  title: { default: 'Admin INAPR', template: '%s · Admin INAPR' },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'same-origin',
}

// Layout TIDAK memeriksa sesi (layout tidak dirender ulang saat navigasi); tiap halaman memanggil requireAdmin().
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="adm">{children}</div>
}

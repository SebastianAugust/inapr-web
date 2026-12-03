'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, type KeyboardEvent } from 'react'
import { isNavActive } from '@/lib/admin/nav'
import { LogoutButton } from '../logout-button'
import { ThemeToggle } from '../theme-toggle'

export type ChromeItem = { href: string; label: string; ready: boolean }
export type ChromeUser = { nama: string; peranLabel: string }

/**
 * Topbar + sidebar panel admin. Daftar menu sudah disaring per peran DI SERVER (navFor); komponen ini hanya
 * menampilkan. Di layar sempit (< 900 px) sidebar disembunyikan dan dibuka dengan tombol "Menu".
 * Menu otomatis tertutup saat path berubah (state diikat ke pathname, tanpa efek).
 */
export function AdminChrome({ items, user }: { items: ChromeItem[]; user: ChromeUser | null }) {
  const pathname = usePathname()
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = openFor === pathname

  function onNavKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape' && open) {
      setOpenFor(null)
      document.getElementById('adm-menu-btn')?.focus()
    }
  }

  return (
    <>
      <header className="adm-topbar">
        {items.length > 0 ? (
          <button
            id="adm-menu-btn"
            type="button"
            className="adm-button adm-button-secondary adm-button-inline adm-button-small adm-menu-btn"
            aria-expanded={open}
            aria-controls="adm-sidebar"
            onClick={() => setOpenFor(open ? null : pathname)}
          >
            {open ? 'Tutup menu' : 'Menu'}
          </button>
        ) : null}
        <Link href="/admin" className="adm-topbar-brand">
          INAPR · Admin
        </Link>
        <ThemeToggle />
        {user ? (
          <div className="adm-user">
            <span className="adm-user-name">{user.nama}</span>
            <span className="adm-badge" aria-label={`Peran: ${user.peranLabel}`}>
              {user.peranLabel}
            </span>
            <Link href="/admin/kata-sandi">Ganti kata sandi</Link>
            <LogoutButton compact />
          </div>
        ) : null}
      </header>
      <nav id="adm-sidebar" className="adm-sidebar adm-nav" aria-label="Navigasi admin" data-open={open} onKeyDown={onNavKeyDown}>
        <ul>
          {items.map((item) => {
            const active = isNavActive(pathname, item.href)
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={active ? 'page' : undefined}>
                  <span>{item.label}</span>
                  {item.ready ? null : <span className="adm-nav-soon">segera</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}

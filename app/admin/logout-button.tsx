'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

export function LogoutButton({ compact = false }: { compact?: boolean } = {}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function logout() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
      if (res.ok || res.status === 401) {
        router.replace('/admin/login')
        router.refresh()
        return
      }
      setError('Gagal keluar sepenuhnya. Coba lagi.')
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi Anda.')
    }
    setPending(false)
  }

  return (
    <>
      <p className="adm-error" aria-live="assertive" aria-atomic="true">
        {error}
      </p>
      <button
        type="button"
        className={compact ? 'adm-button adm-button-secondary adm-button-inline adm-button-small' : 'adm-button adm-button-secondary'}
        onClick={logout}
        disabled={pending}
        aria-disabled={pending}
      >
        {pending ? 'Memproses…' : 'Keluar'}
      </button>
    </>
  )
}

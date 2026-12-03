'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'

const MESSAGES = {
  empty: 'Email dan kata sandi wajib diisi.',
  tooMany: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
  unavailable: 'Layanan sedang tidak tersedia. Coba lagi nanti.',
  network: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
  generic: 'Terjadi kesalahan. Coba lagi.',
}

async function readError(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error
  } catch {
    // abaikan: badan bukan JSON
  }
  return null
}

export function LoginForm() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const passwordRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    if (!email || !password) {
      setError(MESSAGES.empty)
      const target = email ? passwordRef.current : emailRef.current
      target?.focus()
      return
    }
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (res.ok) {
        router.replace('/admin')
        router.refresh()
        return
      }
      let message: string
      if (res.status === 429) message = MESSAGES.tooMany
      else if (res.status === 503) message = MESSAGES.unavailable
      else message = (await readError(res)) ?? MESSAGES.generic
      setError(message)
      setPending(false)
      if (passwordRef.current) {
        passwordRef.current.value = ''
        passwordRef.current.focus()
      }
    } catch {
      setError(MESSAGES.network)
      setPending(false)
    }
  }

  const invalid = error ? true : undefined
  return (
    // method="post": tanpa JavaScript password tidak pernah masuk ke URL (server menjawab 415, bukan login).
    <form method="post" action="/api/admin/login" onSubmit={onSubmit} noValidate>
      <div className="adm-field">
        <label htmlFor="login-email">Email</label>
        <input
          ref={emailRef}
          id="login-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          aria-invalid={invalid}
          aria-describedby="login-error"
        />
      </div>
      <div className="adm-field">
        <label htmlFor="login-password">Kata sandi</label>
        <input
          ref={passwordRef}
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={1024}
          required
          aria-invalid={invalid}
          aria-describedby="login-error"
        />
      </div>
      <p id="login-error" className="adm-error" aria-live="assertive" aria-atomic="true">
        {error}
      </p>
      <button type="submit" className="adm-button" disabled={pending} aria-disabled={pending}>
        {pending ? 'Memproses…' : 'Masuk'}
      </button>
    </form>
  )
}

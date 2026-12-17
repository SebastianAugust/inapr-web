'use client'

import { useState, type FormEvent } from 'react'

const MESSAGES = {
  empty: 'Email wajib diisi.',
  tooMany: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
  network: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.',
  generic: 'Terjadi kesalahan. Coba lagi.',
}

async function readBody(res: Response): Promise<{ message?: string; error?: string }> {
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object') {
      const b = body as Record<string, unknown>
      return { message: typeof b.message === 'string' ? b.message : undefined, error: typeof b.error === 'string' ? b.error : undefined }
    }
  } catch {
    // abaikan: badan bukan JSON
  }
  return {}
}

export function ForgotForm() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim()
    if (!email) {
      setError(MESSAGES.empty)
      return
    }
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/admin/lupa-sandi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const body = await readBody(res)
      if (res.ok && body.message) {
        setDone(body.message)
        return
      }
      setError(res.status === 429 ? MESSAGES.tooMany : (body.error ?? MESSAGES.generic))
    } catch {
      setError(MESSAGES.network)
    }
    setPending(false)
  }

  if (done) {
    return (
      <p className="adm-message" role="status" aria-live="polite">
        {done}
      </p>
    )
  }
  return (
    <form method="post" action="/api/admin/lupa-sandi" onSubmit={onSubmit} noValidate>
      <div className="adm-field">
        <label htmlFor="forgot-email">Email</label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby="forgot-error"
        />
      </div>
      <p id="forgot-error" className="adm-error" aria-live="assertive" aria-atomic="true">
        {error}
      </p>
      <button type="submit" className="adm-button" disabled={pending} aria-disabled={pending}>
        {pending ? 'Memproses…' : 'Kirim tautan'}
      </button>
    </form>
  )
}

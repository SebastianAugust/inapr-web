'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'

type Body = { message?: string; error?: string; field?: string }

async function readBody(res: Response): Promise<Body> {
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object') {
      const b = body as Record<string, unknown>
      return {
        message: typeof b.message === 'string' ? b.message : undefined,
        error: typeof b.error === 'string' ? b.error : undefined,
        field: typeof b.field === 'string' ? b.field : undefined,
      }
    }
  } catch {
    // abaikan
  }
  return {}
}

export function ResetForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; field?: string } | null>(null)
  const [done, setDone] = useState('')

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const baru = String(form.get('baru') ?? '')
    const konfirmasi = String(form.get('konfirmasi') ?? '')
    if (!baru) {
      setError({ message: 'Kata sandi baru wajib diisi.', field: 'baru' })
      return
    }
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/atur-ulang', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, baru, konfirmasi }),
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const body = await readBody(res)
      if (res.ok && body.message) {
        setDone(body.message)
        return
      }
      setError({
        message: res.status === 429 ? 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.' : (body.error ?? 'Terjadi kesalahan. Coba lagi.'),
        field: body.field,
      })
    } catch {
      setError({ message: 'Tidak dapat terhubung ke server. Periksa koneksi Anda.' })
    }
    setPending(false)
  }

  if (done) {
    return (
      <>
        <p className="adm-message" role="status" aria-live="polite">
          {done}
        </p>
        <p>
          <Link className="adm-button" href="/admin/login">
            Masuk
          </Link>
        </p>
      </>
    )
  }
  return (
    <form method="post" action="/api/admin/atur-ulang" onSubmit={onSubmit} noValidate>
      <div className="adm-field">
        <label htmlFor="reset-baru">Kata sandi baru</label>
        <input
          id="reset-baru"
          name="baru"
          type="password"
          autoComplete="new-password"
          maxLength={1024}
          required
          aria-invalid={error?.field === 'baru' ? true : undefined}
          aria-describedby="reset-error"
        />
      </div>
      <div className="adm-field">
        <label htmlFor="reset-konfirmasi">Ulangi kata sandi baru</label>
        <input
          id="reset-konfirmasi"
          name="konfirmasi"
          type="password"
          autoComplete="new-password"
          maxLength={1024}
          required
          aria-invalid={error?.field === 'konfirmasi' ? true : undefined}
          aria-describedby="reset-error"
        />
      </div>
      <p id="reset-error" className="adm-error" aria-live="assertive" aria-atomic="true">
        {error?.message ?? ''}
      </p>
      <button type="submit" className="adm-button" disabled={pending} aria-disabled={pending}>
        {pending ? 'Memproses…' : 'Simpan kata sandi baru'}
      </button>
    </form>
  )
}

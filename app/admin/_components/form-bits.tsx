'use client'

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { IDLE, type ActionState } from '@/lib/admin/action-core'

/** Tombol kirim yang nonaktif selama aksi berjalan (mencegah klik ganda). */
export function SubmitButton({
  children,
  pendingLabel = 'Memproses…',
  variant = 'primary',
  disabled = false,
}: {
  children: ReactNode
  pendingLabel?: string
  variant?: 'primary' | 'secondary' | 'danger'
  disabled?: boolean
}) {
  const { pending } = useFormStatus()
  const cls =
    variant === 'danger'
      ? 'adm-button adm-button-inline adm-button-danger'
      : variant === 'secondary'
        ? 'adm-button adm-button-inline adm-button-secondary'
        : 'adm-button adm-button-inline'
  const off = pending || disabled
  return (
    <button type="submit" className={cls} disabled={off} aria-disabled={off}>
      {pending ? pendingLabel : children}
    </button>
  )
}

/**
 * Konfirmasi dua tahap inline (pengganti dialog konfirmasi bawaan peramban): klik pertama menampilkan pertanyaan + tombol konfirmasi
 * (submit) + Batal. Harus diletakkan DI DALAM <form>.
 */
export function ConfirmSubmit({
  label,
  confirmLabel,
  prompt,
  variant = 'danger',
  disabled = false,
}: {
  label: string
  confirmLabel: string
  prompt: string
  variant?: 'primary' | 'danger'
  disabled?: boolean
}) {
  const [asking, setAsking] = useState(false)
  const { pending } = useFormStatus()
  const promptRef = useRef<HTMLParagraphElement>(null)
  // Fokus ke pertanyaan konfirmasi saat muncul (pembaca layar langsung membacanya).
  useEffect(() => {
    if (asking) promptRef.current?.focus()
  }, [asking])
  if (!asking) {
    return (
      <button
        type="button"
        className={variant === 'danger' ? 'adm-button adm-button-inline adm-button-secondary' : 'adm-button adm-button-inline'}
        onClick={() => setAsking(true)}
        disabled={disabled || pending}
        aria-disabled={disabled || pending}
      >
        {label}
      </button>
    )
  }
  return (
    <div className="adm-confirm" role="group" aria-label="Konfirmasi">
      <p tabIndex={-1} ref={promptRef}>
        {prompt}
      </p>
      <div className="adm-actions">
        <SubmitButton variant={variant} disabled={disabled}>
          {confirmLabel}
        </SubmitButton>
        <button
          type="button"
          className="adm-button adm-button-inline adm-button-secondary"
          onClick={() => setAsking(false)}
          disabled={pending}
        >
          Batal
        </button>
      </div>
    </div>
  )
}

/** Pesan hasil aksi (live region). */
export function ActionMessage({ state, id }: { state: ActionState; id?: string }) {
  const isError = state.status === 'error'
  return (
    <div id={id} role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'}>
      {state.status !== 'idle' && state.message ? (
        <p className={isError ? 'adm-message adm-message-error' : 'adm-message'}>{state.message}</p>
      ) : null}
    </div>
  )
}

type FieldProps = {
  id: string
  name: string
  label: string
  type?: 'text' | 'email' | 'number' | 'password' | 'date' | 'url'
  defaultValue?: string
  error?: string
  hint?: string
  required?: boolean
  maxLength?: number
  autoComplete?: string
  inputMode?: 'text' | 'email' | 'numeric' | 'decimal' | 'url'
  pattern?: string
}

/** Input berlabel dengan pesan galat & petunjuk yang terhubung lewat aria-describedby. */
export function Field({ id, name, label, type = 'text', defaultValue, error, hint, required, maxLength, autoComplete, inputMode, pattern }: FieldProps) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className="adm-field">
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        maxLength={maxLength}
        autoComplete={autoComplete}
        inputMode={inputMode}
        pattern={pattern}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {hint ? (
        <p id={`${id}-hint`} className="adm-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="adm-field-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  return [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
}

function HintAndError({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint ? (
        <p id={`${id}-hint`} className="adm-hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="adm-field-error">
          {error}
        </p>
      ) : null}
    </>
  )
}

/** Textarea berlabel (teks biasa; baris baru dipertahankan). `onValue` opsional untuk pratinjau. */
export function TextArea({
  id,
  name,
  label,
  defaultValue,
  error,
  hint,
  required,
  maxLength,
  rows = 6,
  onValue,
}: {
  id: string
  name: string
  label: string
  defaultValue?: string
  error?: string
  hint?: string
  required?: boolean
  maxLength?: number
  rows?: number
  onValue?: (v: string) => void
}) {
  return (
    <div className="adm-field">
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <textarea
        id={id}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        required={required}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={onValue ? (e) => onValue(e.currentTarget.value) : undefined}
      />
      <HintAndError id={id} hint={hint} error={error} />
    </div>
  )
}

/** Select berlabel. */
export function SelectField({
  id,
  name,
  label,
  options,
  defaultValue,
  error,
  hint,
  required,
}: {
  id: string
  name: string
  label: string
  options: readonly { value: string; label: string }[]
  defaultValue?: string
  error?: string
  hint?: string
  required?: boolean
}) {
  return (
    <div className="adm-field">
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <HintAndError id={id} hint={hint} error={error} />
    </div>
  )
}

/** Kotak centang berlabel (tak dicentang = field absen = false di server). */
export function CheckboxField({
  id,
  name,
  label,
  defaultChecked,
  error,
  hint,
}: {
  id: string
  name: string
  label: string
  defaultChecked?: boolean
  error?: string
  hint?: string
}) {
  return (
    <div className="adm-field">
      <div className="adm-field-check">
        <input
          id={id}
          name={name}
          type="checkbox"
          defaultChecked={defaultChecked}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
        />
        <label htmlFor={id}>{label}</label>
      </div>
      <HintAndError id={id} hint={hint} error={error} />
    </div>
  )
}

type ServerAction = (prev: ActionState, formData: FormData) => Promise<ActionState>

/**
 * Formulir aksi satu baris (hapus, ubah status, dll.): hidden `id` (+ field tersembunyi lain) dan tombol.
 * `confirm` -> konfirmasi dua tahap inline (ConfirmSubmit). Setelah berhasil, tombol disembunyikan bila `hideOnOk`.
 */
export function RowActionForm({
  action,
  id,
  hidden,
  label,
  confirm,
  variant = 'danger',
  hideOnOk = false,
  children,
}: {
  action: ServerAction
  id: number | string
  hidden?: Record<string, string>
  label: string
  confirm?: { prompt: string; confirmLabel: string }
  variant?: 'primary' | 'secondary' | 'danger'
  hideOnOk?: boolean
  children?: ReactNode
}) {
  const [state, formAction] = useActionState(action, IDLE)
  return (
    <form action={formAction} className="adm-row-form">
      <input type="hidden" name="id" value={id} />
      {hidden ? Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />) : null}
      {children}
      {hideOnOk && state.status === 'ok' ? null : confirm ? (
        <ConfirmSubmit label={label} confirmLabel={confirm.confirmLabel} prompt={confirm.prompt} variant={variant === 'danger' ? 'danger' : 'primary'} />
      ) : (
        <SubmitButton variant={variant}>{label}</SubmitButton>
      )}
      <ActionMessage state={state} />
    </form>
  )
}

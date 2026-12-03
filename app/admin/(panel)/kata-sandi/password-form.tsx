'use client'

import { useActionState } from 'react'
import { IDLE } from '@/lib/admin/action-core'
import { ActionMessage, Field, SubmitButton } from '../../_components/form-bits'
import { changeOwnPasswordAction } from './actions'

/** Kata sandi tidak pernah dikembalikan ke klien (formulir dikosongkan setelah setiap pengiriman). */
export function ChangePasswordForm() {
  const [state, action] = useActionState(changeOwnPasswordAction, IDLE)
  const fe = state.fieldErrors ?? {}
  return (
    <form action={action} className="adm-form" noValidate>
      <ActionMessage state={state} />
      <Field id="pw-lama" name="lama" label="Kata sandi lama" type="password" required autoComplete="current-password" maxLength={1024} error={fe.lama} />
      <Field id="pw-baru" name="baru" label="Kata sandi baru" type="password" required autoComplete="new-password" maxLength={256} error={fe.baru} />
      <Field
        id="pw-konfirmasi"
        name="konfirmasi"
        label="Ulangi kata sandi baru"
        type="password"
        required
        autoComplete="new-password"
        maxLength={256}
        error={fe.konfirmasi}
      />
      <div className="adm-actions">
        <SubmitButton>Ganti kata sandi</SubmitButton>
      </div>
    </form>
  )
}

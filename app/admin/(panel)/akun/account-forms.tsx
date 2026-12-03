'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { ActionMessage, ConfirmSubmit, Field, SubmitButton } from '../../_components/form-bits'
import {
  activateAdminAction,
  changeRoleAction,
  createAdminAction,
  deactivateAdminAction,
  resetPasswordAction,
  revokeSessionsAction,
} from './actions'

function TempPassword({ state }: { state: ActionState }) {
  const pw = state.status === 'ok' ? state.data?.tempPassword : undefined
  if (!pw) return null
  return (
    <p>
      Password sementara: <code className="adm-secret">{pw}</code>
      <br />
      <span className="adm-hint">Hanya ditampilkan sekali dan tidak disimpan dalam bentuk yang bisa dibaca.</span>
    </p>
  )
}

export function CreateAdminForm() {
  const [state, action] = useActionState(createAdminAction, IDLE)
  const fe = state.fieldErrors ?? {}
  const v = state.values
  return (
    <form action={action} className="adm-form" noValidate>
      <ActionMessage state={state} />
      <TempPassword state={state} />
      <Field
        id="adm-new-email"
        name="email"
        label="Email"
        type="email"
        required
        maxLength={254}
        autoComplete="off"
        defaultValue={v?.email ?? ''}
        error={fe.email}
      />
      <Field id="adm-new-nama" name="nama" label="Nama" required maxLength={200} defaultValue={v?.nama ?? ''} error={fe.nama} />
      <div className="adm-field">
        <label htmlFor="adm-new-peran">Peran</label>
        <select id="adm-new-peran" name="peran" defaultValue={v?.peran ?? 'pengurus'} aria-invalid={fe.peran ? true : undefined}>
          <option value="pengurus">Pengurus</option>
          <option value="superadmin">Superadmin</option>
        </select>
      </div>
      <p className="adm-hint">Password sementara dibuat otomatis dan ditampilkan sekali setelah akun dibuat.</p>
      <div className="adm-actions">
        <SubmitButton>Buat akun</SubmitButton>
      </div>
    </form>
  )
}

/** Panel aksi superadmin untuk satu akun (bukan akun sendiri). */
export function AccountActions({ id, aktif, peran }: { id: number; aktif: boolean; peran: 'superadmin' | 'pengurus' }) {
  const [roleState, roleAction] = useActionState(changeRoleAction, IDLE)
  const [deactState, deactAction] = useActionState(deactivateAdminAction, IDLE)
  const [actState, actAction] = useActionState(activateAdminAction, IDLE)
  const [resetState, resetAction] = useActionState(resetPasswordAction, IDLE)
  const [revokeState, revokeAction] = useActionState(revokeSessionsAction, IDLE)
  const nextRole = peran === 'superadmin' ? 'pengurus' : 'superadmin'
  const nextRoleLabel = nextRole === 'superadmin' ? 'Superadmin' : 'Pengurus'
  return (
    <>
      <section className="adm-panel" aria-labelledby="peran-title">
        <h2 id="peran-title">Peran</h2>
        <form action={roleAction}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="peran" value={nextRole} />
          <ActionMessage state={roleState} />
          <ConfirmSubmit
            label={nextRole === 'superadmin' ? 'Jadikan superadmin' : 'Turunkan menjadi pengurus'}
            confirmLabel="Ya, ganti peran"
            prompt={`Ganti peran akun ini menjadi ${nextRoleLabel}? Berlaku seketika.`}
          />
        </form>
      </section>

      <section className="adm-panel" aria-labelledby="password-title">
        <h2 id="password-title">Reset password</h2>
        <form action={resetAction}>
          <input type="hidden" name="id" value={id} />
          <ActionMessage state={resetState} />
          <TempPassword state={resetState} />
          <ConfirmSubmit
            label="Reset password"
            confirmLabel="Ya, reset password"
            prompt="Buat password sementara baru? Password lama tidak berlaku dan semua sesi akun ini dicabut."
          />
        </form>
      </section>

      <section className="adm-panel" aria-labelledby="sesi-title">
        <h2 id="sesi-title">Sesi</h2>
        <form action={revokeAction}>
          <input type="hidden" name="id" value={id} />
          <ActionMessage state={revokeState} />
          <ConfirmSubmit label="Cabut semua sesi" confirmLabel="Ya, cabut semua sesi" prompt="Keluarkan akun ini dari semua perangkat?" />
        </form>
      </section>

      <section className="adm-panel" aria-labelledby="aktif-title">
        <h2 id="aktif-title">{aktif ? 'Nonaktifkan akun' : 'Aktifkan akun'}</h2>
        {aktif ? (
          <form action={deactAction}>
            <input type="hidden" name="id" value={id} />
            <ActionMessage state={deactState} />
            <ConfirmSubmit
              label="Nonaktifkan akun"
              confirmLabel="Ya, nonaktifkan"
              prompt="Nonaktifkan akun ini? Pemilik tidak bisa masuk dan semua sesinya dicabut."
            />
          </form>
        ) : (
          <form action={actAction}>
            <input type="hidden" name="id" value={id} />
            <ActionMessage state={actState} />
            <ConfirmSubmit label="Aktifkan akun" confirmLabel="Ya, aktifkan" prompt="Aktifkan kembali akun ini?" variant="primary" />
          </form>
        )}
      </section>
    </>
  )
}

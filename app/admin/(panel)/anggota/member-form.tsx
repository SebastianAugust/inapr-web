'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { YEAR_MAX, YEAR_MIN } from '@/lib/admin/schemas'
import { ActionMessage, ConfirmSubmit, Field, SubmitButton } from '../../_components/form-bits'
import { createMemberAction, deactivateMemberAction, updateMemberAction } from './actions'

export type MemberFormValues = {
  id?: number
  nama: string
  email: string
  institusi: string
  tahun_daftar: string
  tampil_di_publik: boolean
  status?: string
  /** true bila status boleh diubah di formulir (Active/Inactive dan sudah punya Member ID untuk menjadi Active). */
  statusEditable?: boolean
}

/** Formulir tambah/ubah anggota. Validasi HTML hanya bantuan; server memvalidasi ulang (zod + lib). */
export function MemberForm({ mode, initial }: { mode: 'create' | 'edit'; initial: MemberFormValues }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === 'create' ? createMemberAction : updateMemberAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = mode === 'create' ? 'new' : 'edit'
  const tampil = v ? v.tampil_di_publik === 'on' : initial.tampil_di_publik
  return (
    <form action={action} className="adm-form" noValidate>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <ActionMessage state={state} />
      <Field id={`${p}-nama`} name="nama" label="Nama" required maxLength={200} defaultValue={v?.nama ?? initial.nama} error={fe.nama} />
      <Field
        id={`${p}-email`}
        name="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="off"
        maxLength={254}
        defaultValue={v?.email ?? initial.email}
        error={fe.email}
        hint="Opsional untuk anggota lama; wajib unik."
      />
      <Field
        id={`${p}-institusi`}
        name="institusi"
        label="Institusi"
        maxLength={200}
        defaultValue={v?.institusi ?? initial.institusi}
        error={fe.institusi}
      />
      <Field
        id={`${p}-tahun`}
        name="tahun_daftar"
        label="Tahun daftar"
        inputMode="numeric"
        maxLength={4}
        defaultValue={v?.tahun_daftar ?? initial.tahun_daftar}
        error={fe.tahun_daftar}
        hint={`${YEAR_MIN}–${YEAR_MAX}; kosongkan bila tidak diketahui.${mode === 'create' ? ' Dipakai untuk [TAHUN] di Member ID.' : ''}`}
      />
      {mode === 'edit' && initial.statusEditable ? (
        <div className="adm-field">
          <label htmlFor={`${p}-status`}>Status</label>
          <select id={`${p}-status`} name="status" defaultValue={v?.status ?? initial.status}>
            <option value="Active">Aktif</option>
            <option value="Inactive">Nonaktif</option>
          </select>
        </div>
      ) : null}
      <div className="adm-field adm-field-check">
        <input id={`${p}-tampil`} name="tampil_di_publik" type="checkbox" defaultChecked={tampil} />
        <label htmlFor={`${p}-tampil`}>Tampil di daftar anggota publik (hanya bila status Aktif)</label>
      </div>
      {fe.tampil_di_publik ? <p className="adm-field-error">{fe.tampil_di_publik}</p> : null}
      <div className="adm-actions">
        <SubmitButton>{mode === 'create' ? 'Tambah anggota' : 'Simpan perubahan'}</SubmitButton>
      </div>
    </form>
  )
}

/** Nonaktifkan anggota (konfirmasi dua tahap). */
export function DeactivateMember({ id }: { id: number }) {
  const [state, action] = useActionState(deactivateMemberAction, IDLE)
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <ActionMessage state={state} />
      {state.status === 'ok' ? null : (
        <ConfirmSubmit
          label="Nonaktifkan anggota"
          confirmLabel="Ya, nonaktifkan"
          prompt="Nonaktifkan anggota ini? Anggota tidak lagi tampil di daftar publik. Data tidak dihapus."
        />
      )}
    </form>
  )
}

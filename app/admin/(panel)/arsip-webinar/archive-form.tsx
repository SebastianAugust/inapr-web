'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { LIMITS } from '@/lib/content-constants'
import { ActionMessage, Field, SubmitButton } from '../../_components/form-bits'
import { createArchiveAction, updateArchiveAction } from './actions'

export type ArchiveFormValues = {
  id?: number
  tanggal: string
  waktu: string
  penyaji: string
  institusi: string
  tema: string
  youtube_url: string
  materi_url: string
}

const L = LIMITS.archive

export function ArchiveForm({ mode, initial }: { mode: 'create' | 'edit'; initial: ArchiveFormValues }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === 'create' ? createArchiveAction : updateArchiveAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = mode === 'create' ? 'arc-new' : 'arc-edit'
  const text = (k: Exclude<keyof ArchiveFormValues, 'id'>) => (v ? (v[k] ?? '') : initial[k])
  return (
    <form action={action} className="adm-form" noValidate>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <ActionMessage state={state} />
      <Field id={`${p}-tanggal`} name="tanggal" label="Tanggal" type="date" required defaultValue={text('tanggal')} error={fe.tanggal} />
      <Field id={`${p}-tema`} name="tema" label="Tema" required maxLength={L.tema} defaultValue={text('tema')} error={fe.tema} hint={`Maks. ${L.tema} karakter.`} />
      <Field id={`${p}-waktu`} name="waktu" label="Waktu" maxLength={L.waktu} defaultValue={text('waktu')} error={fe.waktu} hint="Teks bebas, mis. 16.00–17.00." />
      <Field id={`${p}-penyaji`} name="penyaji" label="Penyaji" maxLength={L.penyaji} defaultValue={text('penyaji')} error={fe.penyaji} />
      <Field id={`${p}-institusi`} name="institusi" label="Institusi" maxLength={L.institusi} defaultValue={text('institusi')} error={fe.institusi} />
      <Field
        id={`${p}-yt`}
        name="youtube_url"
        label="URL YouTube"
        type="url"
        inputMode="url"
        maxLength={LIMITS.url}
        defaultValue={text('youtube_url')}
        error={fe.youtube_url}
        hint="Opsional; harus diawali https:// atau http://."
      />
      <Field
        id={`${p}-materi`}
        name="materi_url"
        label="URL materi"
        type="url"
        inputMode="url"
        maxLength={LIMITS.url}
        defaultValue={text('materi_url')}
        error={fe.materi_url}
        hint="Opsional; tautan http(s)."
      />
      <div className="adm-actions">
        <SubmitButton>{mode === 'create' ? 'Tambah arsip' : 'Simpan perubahan'}</SubmitButton>
      </div>
    </form>
  )
}

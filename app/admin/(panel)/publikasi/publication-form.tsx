'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { LIMITS, PUBLICATION_TYPES } from '@/lib/content-constants'
import { ActionMessage, CheckboxField, Field, SelectField, SubmitButton } from '../../_components/form-bits'
import { createPublicationAction, updatePublicationAction } from './actions'

export type PublicationFormValues = {
  id?: number
  judul: string
  penulis: string
  tahun: string
  jenis: string
  sumber: string
  url: string
  terbit: boolean
}

const P = LIMITS.publication

export function PublicationForm({ mode, initial }: { mode: 'create' | 'edit'; initial: PublicationFormValues }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === 'create' ? createPublicationAction : updatePublicationAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = mode === 'create' ? 'pub-new' : 'pub-edit'
  const text = (k: Exclude<keyof PublicationFormValues, 'id' | 'terbit'>) => (v ? (v[k] ?? '') : initial[k])
  return (
    <form action={action} className="adm-form" noValidate>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <ActionMessage state={state} />
      <Field id={`${p}-judul`} name="judul" label="Judul" required maxLength={P.judul} defaultValue={text('judul')} error={fe.judul} hint={`Maks. ${P.judul} karakter.`} />
      <Field id={`${p}-penulis`} name="penulis" label="Penulis" maxLength={P.penulis} defaultValue={text('penulis')} error={fe.penulis} hint="Mis. A. Satu, B. Dua." />
      <Field
        id={`${p}-tahun`}
        name="tahun"
        label="Tahun"
        inputMode="numeric"
        maxLength={4}
        defaultValue={text('tahun')}
        error={fe.tahun}
        hint={`${P.tahunMin}–${P.tahunMax}; kosongkan bila tidak diketahui.`}
      />
      <SelectField
        id={`${p}-jenis`}
        name="jenis"
        label="Jenis"
        required
        options={PUBLICATION_TYPES.map((t) => ({ value: t, label: t }))}
        defaultValue={text('jenis') || 'Lainnya'}
        error={fe.jenis}
      />
      <Field id={`${p}-sumber`} name="sumber" label="Sumber" maxLength={P.sumber} defaultValue={text('sumber')} error={fe.sumber} hint="Mis. nama prosiding/jurnal." />
      <Field
        id={`${p}-url`}
        name="url"
        label="URL"
        type="url"
        inputMode="url"
        maxLength={LIMITS.url}
        defaultValue={text('url')}
        error={fe.url}
        hint="Opsional; harus diawali https:// atau http://."
      />
      <CheckboxField
        id={`${p}-terbit`}
        name="terbit"
        label="Terbit (tampil di situs publik)"
        defaultChecked={v ? v.terbit === 'on' : initial.terbit}
        error={fe.terbit}
      />
      <div className="adm-actions">
        <SubmitButton>{mode === 'create' ? 'Tambah publikasi' : 'Simpan perubahan'}</SubmitButton>
      </div>
    </form>
  )
}

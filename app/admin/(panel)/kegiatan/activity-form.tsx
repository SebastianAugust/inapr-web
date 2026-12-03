'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { ACTIVITY_TYPES, LIMITS } from '@/lib/content-constants'
import { ActionMessage, CheckboxField, Field, SelectField, SubmitButton, TextArea } from '../../_components/form-bits'
import { createActivityAction, updateActivityAction } from './actions'

export type ActivityFormValues = {
  id?: number
  jenis: string
  tanggal: string
  tanggal_selesai: string
  waktu: string
  tema: string
  penyaji: string
  institusi: string
  lokasi: string
  deskripsi: string
  youtube_url: string
  materi_url: string
  pendaftaran_dibuka: boolean
  terbit: boolean
}

const L = LIMITS.activity

/** Formulir buat/ubah kegiatan. Validasi HTML hanya bantuan; server memvalidasi ulang (zod + lib). */
export function ActivityForm({ mode, initial }: { mode: 'create' | 'edit'; initial: ActivityFormValues }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === 'create' ? createActivityAction : updateActivityAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = mode === 'create' ? 'act-new' : 'act-edit'
  const text = (k: Exclude<keyof ActivityFormValues, 'id' | 'pendaftaran_dibuka' | 'terbit'>) => (v ? (v[k] ?? '') : initial[k])
  const checked = (k: 'pendaftaran_dibuka' | 'terbit') => (v ? v[k] === 'on' : initial[k])
  return (
    <form action={action} className="adm-form" noValidate>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <ActionMessage state={state} />
      <SelectField
        id={`${p}-jenis`}
        name="jenis"
        label="Jenis"
        required
        options={ACTIVITY_TYPES.map((t) => ({ value: t, label: t }))}
        defaultValue={text('jenis') || 'Kegiatan'}
        error={fe.jenis}
      />
      <Field id={`${p}-tema`} name="tema" label="Tema" required maxLength={L.tema} defaultValue={text('tema')} error={fe.tema} hint={`Maks. ${L.tema} karakter.`} />
      <Field id={`${p}-tanggal`} name="tanggal" label="Tanggal mulai" type="date" defaultValue={text('tanggal')} error={fe.tanggal} />
      <Field
        id={`${p}-selesai`}
        name="tanggal_selesai"
        label="Tanggal selesai"
        type="date"
        defaultValue={text('tanggal_selesai')}
        error={fe.tanggal_selesai}
        hint="Opsional, untuk kegiatan beberapa hari. Tidak boleh sebelum tanggal mulai."
      />
      <Field id={`${p}-waktu`} name="waktu" label="Waktu" maxLength={L.waktu} defaultValue={text('waktu')} error={fe.waktu} hint="Teks bebas, mis. 09.00–12.00 WIB." />
      <Field id={`${p}-penyaji`} name="penyaji" label="Penyaji" maxLength={L.penyaji} defaultValue={text('penyaji')} error={fe.penyaji} />
      <Field id={`${p}-institusi`} name="institusi" label="Institusi" maxLength={L.institusi} defaultValue={text('institusi')} error={fe.institusi} />
      <Field id={`${p}-lokasi`} name="lokasi" label="Lokasi" maxLength={L.lokasi} defaultValue={text('lokasi')} error={fe.lokasi} />
      <TextArea
        id={`${p}-deskripsi`}
        name="deskripsi"
        label="Deskripsi"
        maxLength={L.deskripsi}
        defaultValue={text('deskripsi')}
        error={fe.deskripsi}
        hint={`Teks biasa (bukan HTML), maks. ${L.deskripsi} karakter.`}
      />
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
        hint="Opsional; tautan http(s) (unggah berkas belum tersedia)."
      />
      <CheckboxField
        id={`${p}-daftar`}
        name="pendaftaran_dibuka"
        label="Pendaftaran peserta dibuka"
        defaultChecked={checked('pendaftaran_dibuka')}
        error={fe.pendaftaran_dibuka}
        hint="Formulir pendaftaran publik hanya menerima peserta bila kegiatan terbit DAN pendaftaran dibuka."
      />
      <CheckboxField
        id={`${p}-terbit`}
        name="terbit"
        label="Terbit (tampil di situs publik)"
        defaultChecked={checked('terbit')}
        error={fe.terbit}
        hint="Hapus centang untuk menyembunyikan kegiatan tanpa menghapusnya."
      />
      <div className="adm-actions">
        <SubmitButton>{mode === 'create' ? 'Buat kegiatan' : 'Simpan perubahan'}</SubmitButton>
      </div>
    </form>
  )
}

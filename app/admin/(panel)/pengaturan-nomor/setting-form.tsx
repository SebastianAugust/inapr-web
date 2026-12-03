'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { ActionMessage, ConfirmSubmit, Field } from '../../_components/form-bits'
import { updateNumberSettingAction } from './actions'

/** Ubah pola & penghitung satu jenis nomor. Simpan lewat konfirmasi dua tahap (peringatan dampak). */
export function NumberSettingForm({ jenis, pola, penghitung }: { jenis: string; pola: string; penghitung: number }) {
  const [state, action] = useActionState<ActionState, FormData>(updateNumberSettingAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = `num-${jenis}`
  return (
    <form action={action} className="adm-form" noValidate>
      <input type="hidden" name="jenis" value={jenis} />
      <ActionMessage state={state} />
      <Field
        id={`${p}-pola`}
        name="pola"
        label="Pola"
        required
        maxLength={100}
        defaultValue={v?.pola ?? pola}
        error={fe.pola}
        hint="Token yang dikenal hanya [TAHUN] dan [NOMOR] (wajib tepat satu). Selain token: huruf, angka, . _ / -"
      />
      <Field
        id={`${p}-counter`}
        name="penghitung_terakhir"
        label="Penghitung terakhir"
        required
        inputMode="numeric"
        maxLength={10}
        defaultValue={v?.penghitung_terakhir ?? String(penghitung)}
        error={fe.penghitung_terakhir}
        hint={`Hanya boleh naik (sekarang ${penghitung}). Nomor berikutnya memakai penghitung + 1.`}
      />
      <ConfirmSubmit
        label="Simpan pengaturan"
        confirmLabel="Ya, simpan"
        variant="primary"
        prompt="Peringatan: mengubah pola atau menaikkan penghitung memengaruhi SEMUA nomor yang terbit berikutnya, dan penghitung tidak dapat diturunkan kembali. Lanjutkan?"
      />
    </form>
  )
}

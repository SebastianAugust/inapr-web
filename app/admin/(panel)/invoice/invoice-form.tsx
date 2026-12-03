'use client'

import { useActionState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { ActionMessage, Field, SelectField, SubmitButton } from '../../_components/form-bits'
import { createInvoiceAction } from './actions'

/** Formulir buat invoice untuk anggota ATAU peserta. Nomor invoice diterbitkan otomatis (atomik) di server. */
export function InvoiceForm({ initial }: { initial: { target: 'anggota' | 'peserta'; target_id: string } }) {
  const [state, action] = useActionState<ActionState, FormData>(createInvoiceAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  return (
    <form action={action} className="adm-form" noValidate>
      <ActionMessage state={state} />
      <SelectField
        id="inv-target"
        name="target"
        label="Ditagihkan ke"
        required
        options={[
          { value: 'anggota', label: 'Anggota' },
          { value: 'peserta', label: 'Peserta kegiatan' },
        ]}
        defaultValue={v?.target ?? initial.target}
        error={fe.target}
      />
      <Field
        id="inv-target-id"
        name="target_id"
        label="Id anggota/peserta"
        required
        inputMode="numeric"
        maxLength={10}
        defaultValue={v?.target_id ?? initial.target_id}
        error={fe.target_id}
        hint="Terisi otomatis bila dibuka dari tombol “Buat invoice” di detail anggota atau daftar peserta."
      />
      <Field
        id="inv-jumlah"
        name="jumlah"
        label="Jumlah (Rp)"
        required
        inputMode="decimal"
        maxLength={16}
        defaultValue={v?.jumlah ?? ''}
        error={fe.jumlah}
        hint="Lebih dari 0, tanpa pemisah ribuan; desimal pakai titik (mis. 150000 atau 150000.50)."
      />
      <div className="adm-actions">
        <SubmitButton>Buat invoice</SubmitButton>
      </div>
    </form>
  )
}

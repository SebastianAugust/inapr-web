'use client'

import { useActionState } from 'react'
import { IDLE } from '@/lib/admin/action-core'
import { REJECT_REASON_MAX } from '@/lib/admin/schemas'
import { ActionMessage, ConfirmSubmit } from '../../../_components/form-bits'
import { approveRegistrationAction, rejectRegistrationAction } from '../actions'

/**
 * Aksi Setujui / Tolak. Mencegah aksi ganda: tombol nonaktif selama aksi berjalan dan setelah berhasil;
 * server tetap menolak bila status bukan Pending (verifyRegistration).
 */
export function RegistrationDecision({ id, pending: isPending }: { id: number; pending: boolean }) {
  const [approveState, approve, approving] = useActionState(approveRegistrationAction, IDLE)
  const [rejectState, reject, rejecting] = useActionState(rejectRegistrationAction, IDLE)
  const done = approveState.status === 'ok' || rejectState.status === 'ok'
  const busy = approving || rejecting
  const locked = !isPending || done || busy
  const alasanError = rejectState.fieldErrors?.alasan

  return (
    <section className="adm-panel" aria-labelledby="keputusan-title">
      <h2 id="keputusan-title">Keputusan</h2>
      <ActionMessage state={approveState} />
      <ActionMessage state={rejectState} />
      {approveState.status === 'ok' && approveState.data?.member_id ? (
        <p>
          Member ID yang terbit: <strong className="adm-secret">{approveState.data.member_id}</strong>
        </p>
      ) : null}
      {!isPending && !done ? <p className="adm-muted">Pendaftaran ini sudah diproses; tidak ada aksi lagi.</p> : null}
      {isPending && !done ? (
        <>
          <form action={approve} className="adm-actions">
            <input type="hidden" name="id" value={id} />
            <ConfirmSubmit
              label="Setujui"
              confirmLabel="Ya, setujui dan terbitkan Member ID"
              prompt="Setujui pendaftaran ini? Member ID akan diterbitkan dan anggota tampil di daftar publik."
              variant="primary"
              disabled={locked}
            />
          </form>
          <form action={reject} className="adm-form" noValidate>
            <input type="hidden" name="id" value={id} />
            <div className="adm-field">
              <label htmlFor="alasan">
                Alasan penolakan<span aria-hidden="true"> *</span>
              </label>
              <textarea
                id="alasan"
                name="alasan"
                required
                maxLength={REJECT_REASON_MAX}
                defaultValue={rejectState.values?.alasan ?? ''}
                aria-invalid={alasanError ? true : undefined}
                aria-describedby={alasanError ? 'alasan-hint alasan-error' : 'alasan-hint'}
              />
              <p id="alasan-hint" className="adm-hint">
                Wajib, maks. {REJECT_REASON_MAX} karakter. Disimpan di data pendaftaran.
              </p>
              {alasanError ? (
                <p id="alasan-error" className="adm-field-error">
                  {alasanError}
                </p>
              ) : null}
            </div>
            <ConfirmSubmit
              label="Tolak"
              confirmLabel="Ya, tolak pendaftaran"
              prompt="Tolak pendaftaran ini? Status anggota menjadi Ditolak."
              disabled={locked}
            />
          </form>
        </>
      ) : null}
    </section>
  )
}

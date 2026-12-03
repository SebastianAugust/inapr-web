'use server'

import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/admin/action-core'
import { createInvoiceFlow, invoiceStatusFlow, type InvoiceDeps } from '@/lib/admin/content-flows'
import { formFields } from '@/lib/admin/schemas'
import { authorizeAction, invalidateAndRefresh } from '@/lib/admin/server'
import { createInvoice, updateInvoiceStatus } from '@/lib/invoices'

// Setiap aksi: authorizeAction() -> validasi zod -> lib/invoices (nomor atomik / transisi status dalam transaksi
// FOR UPDATE, audit_log) -> refresh(). Paid -> status lain hanya superadmin (actor.superadmin dari sesi DB).
// Tanpa pembayaran online.

const deps: InvoiceDeps = { create: createInvoice, setStatus: updateInvoiceStatus, invalidate: invalidateAndRefresh }

export async function createInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  const result = await createInvoiceFlow(deps, auth.actor, formFields(formData, ['target', 'target_id', 'jumlah']))
  if (result.status === 'ok' && result.data?.id) redirect(`/admin/invoice/${result.data.id}?dibuat=1`)
  return result
}

export async function setInvoiceStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await authorizeAction()
  if (!auth.ok) return auth.state
  return invoiceStatusFlow(deps, auth.actor, formFields(formData, ['id', 'status']))
}

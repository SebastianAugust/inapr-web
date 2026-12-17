import type { Metadata } from 'next'
import { Suspense } from 'react'
import { EMAIL_KIND_LABEL, EMAIL_STATUS_LABEL, formatDateTime, isoOrUndefined } from '@/lib/admin/format'
import { PAGE_SIZE, parseEnum, parsePage, type RawParams } from '@/lib/admin/schemas'
import { requireRole } from '@/lib/auth/dal'
import { listOutbox, MAX_AUTO_ATTEMPTS, OUTBOX_STATUSES, SENT_RETENTION_DAYS } from '@/lib/email-outbox'
import { isMailConfigured } from '@/lib/mailer'
import { RowActionForm } from '../../_components/form-bits'
import { FilterForm, LoadError, LoadingBlock, Pagination, StatusBadge } from '../../_components/list-tools'
import { resendEmailAction } from './actions'

export const metadata: Metadata = { title: 'Antrean email' }

type Props = { searchParams: Promise<RawParams> }

// Khusus superadmin. Isi email TIDAK ditampilkan (hanya jenis, subjek, status); alamat penerima disamarkan.
export default function EmailQueuePage({ searchParams }: Props) {
  return (
    <>
      <h1>Antrean email</h1>
      <p className="adm-muted">
        Notifikasi anggota disetujui/ditolak. Email gagal dikirim ulang otomatis oleh <code>npm run mail:flush</code> (cron; maks.{' '}
        {MAX_AUTO_ATTEMPTS} percobaan) atau lewat tombol Kirim ulang. Email terkirim dihapus setelah {SENT_RETENTION_DAYS} hari.
      </p>
      <Suspense fallback={<LoadingBlock />}>
        <QueueList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function QueueList({ searchParams }: Props) {
  await requireRole('superadmin')
  const sp = await searchParams
  const status = parseEnum(sp.status, OUTBOX_STATUSES)
  const page = parsePage(sp.page)
  const res = await listOutbox({ status, page, pageSize: PAGE_SIZE })
  const smtp = isMailConfigured()
  return (
    <>
      {smtp ? null : (
        <p className="adm-message adm-message-error" role="status">
          SMTP belum dikonfigurasi: email tidak dikirim dan tidak diantrekan (lihat docs/DEPLOY-HOSTINGER.md).
        </p>
      )}
      <FilterForm
        action="/admin/antrean-email"
        idPrefix="mail"
        selects={[{ name: 'status', label: 'Status', value: status, options: OUTBOX_STATUSES.map((s) => ({ value: s, label: EMAIL_STATUS_LABEL[s] })) }]}
      />
      {!res.ok ? (
        <LoadError code={res.code} />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <caption>Antrean email{status ? `, status ${EMAIL_STATUS_LABEL[status]}` : ''} (terbaru dulu)</caption>
              <thead>
                <tr>
                  <th scope="col">Dibuat</th>
                  <th scope="col">Jenis</th>
                  <th scope="col">Penerima</th>
                  <th scope="col">Subjek</th>
                  <th scope="col">Status</th>
                  <th scope="col">Percobaan</th>
                  <th scope="col">Galat</th>
                  <th scope="col">Terkirim</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {res.items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="adm-empty">
                      Antrean kosong.
                    </td>
                  </tr>
                ) : (
                  res.items.map((m) => (
                    <tr key={m.id}>
                      <th scope="row">
                        <time dateTime={isoOrUndefined(m.created_at)}>{formatDateTime(m.created_at)}</time>
                      </th>
                      <td>{EMAIL_KIND_LABEL[m.jenis] ?? m.jenis}</td>
                      <td className="adm-mono">{m.penerima}</td>
                      <td className="adm-cell-wrap">{m.subjek}</td>
                      <td>
                        <StatusBadge value={m.status} label={EMAIL_STATUS_LABEL[m.status] ?? m.status} />
                      </td>
                      <td>{m.percobaan}</td>
                      <td className="adm-mono">{m.galat ?? '—'}</td>
                      <td>{m.sent_at ? <time dateTime={isoOrUndefined(m.sent_at)}>{formatDateTime(m.sent_at)}</time> : '—'}</td>
                      <td>
                        {m.status === 'sent' || !smtp ? (
                          '—'
                        ) : (
                          <RowActionForm
                            action={resendEmailAction}
                            id={m.id}
                            label="Kirim ulang"
                            variant="primary"
                            hideOnOk
                            confirm={{ prompt: 'Kirim ulang email ini sekarang?', confirmLabel: 'Ya, kirim ulang' }}
                          />
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/admin/antrean-email" params={{ status }} page={res.page} total={res.total} pageSize={res.pageSize} />
        </>
      )}
    </>
  )
}

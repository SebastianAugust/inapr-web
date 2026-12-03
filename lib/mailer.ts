/**
 * Antarmuka pengiriman email (R7). SMTP nyata DITUNDA (T12): implementasi aktif adalah NOOP yang hanya mencatat
 * "email dilewati" beserta jenisnya — TANPA alamat, nama, atau isi (data pribadi tidak masuk log).
 *
 * Untuk mengaktifkan SMTP nanti: buat implementasi `Mailer` baru (mis. lib/mailer-smtp.ts) dan ganti ekspor `mailer`.
 * Pemanggil tidak boleh gagal karena email: hasil `sent: false` diabaikan dan galat ditangkap pemanggil.
 */

export type MailRecipient = { nama: string; email: string | null }

export type MailResult = { sent: boolean; skipped?: boolean }

export interface Mailer {
  sendMemberApproved(to: MailRecipient, data: { member_id: string }): Promise<MailResult>
  sendMemberRejected(to: MailRecipient, data: { alasan: string | null }): Promise<MailResult>
}

function skip(jenis: string): Promise<MailResult> {
  console.info('[mailer] email dilewati (SMTP belum dikonfigurasi)', { jenis })
  return Promise.resolve({ sent: false, skipped: true })
}

export const noopMailer: Mailer = {
  sendMemberApproved: () => skip('member_approved'),
  sendMemberRejected: () => skip('member_rejected'),
}

export const mailer: Mailer = noopMailer

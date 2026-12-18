// Layanan email. Driver dipilih lewat EMAIL_DRIVER:
// - console (bawaan, pengembangan): email tidak dikirim, isinya (termasuk tautan dan kode) dicetak ke log server;
// - smtp: dikirim lewat nodemailer memakai SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS.
// Template HTML lengkap M1-M3 dibuat pada tugas template email; template sederhana ada di src/emails.
import "server-only";
import { createTransport, type Transporter } from "nodemailer";
import { getEmailConfig, getSmtpConfig } from "./env";

export type PesanEmail = {
  ke: string;
  subjek: string;
  /** Isi teks biasa (wajib, juga jadi cadangan bila HTML tidak dibaca). */
  teks: string;
  html?: string;
  /** Lampiran kecil (mis. sertifikat PDF, M3). Driver console hanya mencetak nama dan ukurannya. */
  lampiran?: Array<{ nama: string; isi: Uint8Array; jenis: string }>;
};

export type DriverEmail = (pesan: PesanEmail & { dari: string }) => Promise<void>;

/** Driver pengembangan: email tidak dikirim, hanya dicetak ke log server (teks biasa, supaya tautan bisa diklik). */
export const driverConsole: DriverEmail = async (p) => {
  console.info(
    [
      "[email:console] ----------------------------------------",
      `Dari   : ${p.dari}`,
      `Ke     : ${p.ke}`,
      `Subjek : ${p.subjek}`,
      ...(p.lampiran ?? []).map((l) => `Lampiran: ${l.nama} (${l.jenis}, ${l.isi.byteLength} byte)`),
      "",
      p.teks,
      "-".repeat(56),
    ].join("\n"),
  );
};

let transporter: Transporter | undefined;

/** Driver produksi: SMTP lewat nodemailer. Satu transporter dipakai ulang selama proses hidup. */
export const driverSmtp: DriverEmail = async (p) => {
  transporter ??= createTransport({ ...getSmtpConfig(), connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  await transporter.sendMail({
    from: p.dari,
    to: p.ke,
    subject: p.subjek,
    text: p.teks,
    html: p.html,
    attachments: p.lampiran?.map((l) => ({ filename: l.nama, content: Buffer.from(l.isi), contentType: l.jenis })),
  });
};

const DRIVER: Record<"console" | "smtp", DriverEmail> = { console: driverConsole, smtp: driverSmtp };

/** Kirim satu email lewat driver dari EMAIL_DRIVER. Melempar Error bila gagal; pemanggil memutuskan akibatnya. */
export async function kirimEmail(pesan: PesanEmail): Promise<void> {
  const { driver, from } = getEmailConfig();
  await DRIVER[driver]({ ...pesan, dari: from });
}

/**
 * Kirim tanpa melempar: kegagalan hanya dicatat ke log server. Untuk email yang tidak boleh menggagalkan aksi
 * (mis. dikirim setelah respons dengan `after()`), atau yang jawabannya harus tetap seragam.
 */
export async function kirimEmailDiam(pesan: PesanEmail, konteks: string): Promise<void> {
  try {
    await kirimEmail(pesan);
  } catch (e) {
    console.error(`[email] gagal mengirim (${konteks}):`, e instanceof Error ? e.message : e);
  }
}

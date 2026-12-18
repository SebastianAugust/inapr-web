// Tipe dan konstanta bersama formulir daftar webinar (N4), dipakai aksi server dan komponen klien.

export const FIELD_DAFTAR_WEBINAR = ["email", "nama", "institusi", "telepon", "telegram"] as const;
export type FieldDaftarWebinar = (typeof FIELD_DAFTAR_WEBINAR)[number];

export const HONEYPOT_WEBINAR = "situs_web";

export type HasilDaftarWebinarForm =
  | { status: "awal" }
  | { status: "galat"; pesan: string; galat?: Partial<Record<FieldDaftarWebinar, string>>; nilai: Partial<Record<FieldDaftarWebinar, string>> }
  | { status: "terdaftar"; anggota: boolean; sapaan: string; email: string; belumTelegram: boolean };

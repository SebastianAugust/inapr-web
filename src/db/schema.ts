// Skema Drizzle (MySQL 8). Rujukan: docs/DESIGN-SPEC.md bagian 3 (Aturan produk) dan board admin/publik.
// Setelah mengubah berkas ini: `npm run db:generate` lalu `npm run db:migrate`.
//
// Konvensi:
// - Nama tabel dan kolom snake_case Bahasa Indonesia; properti TypeScript camelCase.
// - Waktu (datetime) disimpan dalam UTC. Drizzle mengubah Date <-> string UTC sendiri, dan nilai bawaan diisi
//   dari aplikasi ($defaultFn), bukan NOW() MySQL, supaya tidak bergantung pada time_zone sesi.
// - Tanggal kalender (berlaku_sampai, tanggal counter) memakai DATE mode string "YYYY-MM-DD" menurut kalender
//   Asia/Jakarta; tidak pernah dikonversi zona waktu.
// - Uang dalam rupiah bulat (int unsigned).
// - Token rahasia (kode masuk, tautan masuk, sesi, reset sandi) hanya disimpan sebagai hash SHA-256 (hex).
import {
  bigint,
  boolean,
  char,
  date,
  datetime,
  index,
  int,
  json,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

const sekarang = () => new Date();

/** Kolom waktu wajib berisi waktu pembuatan baris. */
const dibuatPada = () => datetime("dibuat_pada", { mode: "date" }).notNull().$defaultFn(sekarang);
/** Kolom waktu yang ikut diperbarui setiap UPDATE lewat Drizzle. */
const diperbaruiPada = () =>
  datetime("diperbarui_pada", { mode: "date" }).notNull().$defaultFn(sekarang).$onUpdateFn(sekarang);
/** Hash SHA-256 dalam hex (64 karakter). */
const hash64 = (nama: string) => char(nama, { length: 64 });

// ---------------------------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------------------------

export const PERAN_ADMIN = ["superadmin", "admin"] as const;

export const penggunaAdmin = mysqlTable("pengguna_admin", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 254 }).notNull().unique("pengguna_admin_email_unik"),
  hashSandi: varchar("hash_sandi", { length: 255 }).notNull(),
  nama: varchar("nama", { length: 150 }).notNull(),
  peran: mysqlEnum("peran", PERAN_ADMIN).notNull().default("admin"),
  aktif: boolean("aktif").notNull().default(true),
  terakhirMasuk: datetime("terakhir_masuk", { mode: "date" }),
  dibuatPada: dibuatPada(),
  diperbaruiPada: diperbaruiPada(),
});

export const resetSandi = mysqlTable(
  "reset_sandi",
  {
    id: int("id").autoincrement().primaryKey(),
    penggunaAdminId: int("pengguna_admin_id")
      .notNull()
      .references(() => penggunaAdmin.id, { onDelete: "cascade" }),
    hashToken: hash64("hash_token").notNull().unique("reset_sandi_token_unik"),
    kedaluwarsa: datetime("kedaluwarsa", { mode: "date" }).notNull(),
    dipakai: boolean("dipakai").notNull().default(false),
    dibuatPada: dibuatPada(),
  },
  (t) => [index("reset_sandi_pengguna_idx").on(t.penggunaAdminId), index("reset_sandi_kedaluwarsa_idx").on(t.kedaluwarsa)],
);

// ---------------------------------------------------------------------------------------------------------------
// Anggota dan pembayaran
// ---------------------------------------------------------------------------------------------------------------

export const STATUS_PENDAFTARAN = ["menunggu", "disetujui", "ditolak"] as const;

export const anggota = mysqlTable(
  "anggota",
  {
    id: int("id").autoincrement().primaryKey(),
    /** Terbit saat pendaftaran disetujui (format TTTTBBHHNNN), kosong selama menunggu/ditolak. */
    nomorAnggota: char("nomor_anggota", { length: 11 }).unique("anggota_nomor_unik"),
    /**
     * Kode acak (base32 Crockford, 10 karakter) di QR kartu anggota, menuju halaman cek keanggotaan. Dibuat saat kartu
     * pertama kali dibuat; tidak bisa ditebak dari nomor anggota.
     */
    kodeVerifikasi: varchar("kode_verifikasi", { length: 16 }).unique("anggota_kode_verifikasi_unik"),
    email: varchar("email", { length: 254 }).notNull().unique("anggota_email_unik"),
    /** Nama lengkap beserta gelar, seperti diisi di formulir (N7). */
    nama: varchar("nama", { length: 150 }).notNull(),
    institusi: varchar("institusi", { length: 200 }).notNull(),
    telepon: varchar("telepon", { length: 32 }).notNull(),
    areaRiset: json("area_riset").$type<string[]>().notNull(),
    profilSingkat: text("profil_singkat"),
    fotoPath: varchar("foto_path", { length: 255 }),
    tampilDiDirektori: boolean("tampil_di_direktori").notNull().default(true),
    statusPendaftaran: mysqlEnum("status_pendaftaran", STATUS_PENDAFTARAN).notNull().default("menunggu"),
    alasanPenolakan: text("alasan_penolakan"),
    disetujuiPada: datetime("disetujui_pada", { mode: "date" }),
    disetujuiOleh: int("disetujui_oleh").references(() => penggunaAdmin.id, { onDelete: "set null" }),
    /** Tanggal kalender Asia/Jakarta, inklusif: anggota masih aktif sepanjang hari ini. */
    berlakuSampai: date("berlaku_sampai", { mode: "string" }),
    dibuatPada: dibuatPada(),
    diperbaruiPada: diperbaruiPada(),
  },
  (t) => [
    index("anggota_status_dibuat_idx").on(t.statusPendaftaran, t.dibuatPada),
    index("anggota_status_berlaku_idx").on(t.statusPendaftaran, t.berlakuSampai),
    index("anggota_direktori_idx").on(t.statusPendaftaran, t.tampilDiDirektori, t.nama),
    index("anggota_nama_idx").on(t.nama),
  ],
);

export const JENIS_PEMBAYARAN = ["daftar", "perpanjang"] as const;
export const STATUS_PEMBAYARAN = ["menunggu", "diterima", "ditolak"] as const;

export const pembayaran = mysqlTable(
  "pembayaran",
  {
    id: int("id").autoincrement().primaryKey(),
    anggotaId: int("anggota_id")
      .notNull()
      .references(() => anggota.id, { onDelete: "cascade" }),
    jenis: mysqlEnum("jenis", JENIS_PEMBAYARAN).notNull(),
    /** Biaya yang berlaku saat dikirim (rupiah), disalin dari pengaturan agar tidak berubah bila biaya diubah. */
    jumlah: int("jumlah", { unsigned: true }).notNull(),
    buktiPath: varchar("bukti_path", { length: 255 }),
    status: mysqlEnum("status", STATUS_PEMBAYARAN).notNull().default("menunggu"),
    diperiksaOleh: int("diperiksa_oleh").references(() => penggunaAdmin.id, { onDelete: "set null" }),
    diperiksaPada: datetime("diperiksa_pada", { mode: "date" }),
    catatan: text("catatan"),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    index("pembayaran_anggota_idx").on(t.anggotaId, t.dibuatPada),
    index("pembayaran_status_idx").on(t.status, t.dibuatPada),
  ],
);

/** Catatan pengingat masa berlaku yang sudah dikirim; unik per periode agar cron tidak mengirim dua kali. */
export const pengingatTerkirim = mysqlTable(
  "pengingat_terkirim",
  {
    id: int("id").autoincrement().primaryKey(),
    anggotaId: int("anggota_id")
      .notNull()
      .references(() => anggota.id, { onDelete: "cascade" }),
    /** "h-<N>": pengingat N hari sebelum berakhir (mis. "h-30", "h-7"). */
    jenis: varchar("jenis", { length: 32 }).notNull(),
    /** Masa berlaku yang diingatkan; perpanjangan membuat periode baru sehingga pengingat bisa terkirim lagi. */
    berlakuSampai: date("berlaku_sampai", { mode: "string" }).notNull(),
    dikirimPada: datetime("dikirim_pada", { mode: "date" }).notNull().$defaultFn(sekarang),
  },
  (t) => [uniqueIndex("pengingat_unik").on(t.anggotaId, t.jenis, t.berlakuSampai)],
);

// ---------------------------------------------------------------------------------------------------------------
// Pengaturan dan penomoran
// ---------------------------------------------------------------------------------------------------------------

export const pengaturan = mysqlTable("pengaturan", {
  kunci: varchar("kunci", { length: 64 }).primaryKey(),
  nilai: text("nilai").notNull(),
  diperbaruiOleh: int("diperbarui_oleh").references(() => penggunaAdmin.id, { onDelete: "set null" }),
  diperbaruiPada: diperbaruiPada(),
});

export const JENIS_COUNTER = ["anggota", "sertifikat"] as const;

/** Iterasi harian nomor (anggota: TTTTBBHH + 3 digit). Satu baris per jenis per tanggal Asia/Jakarta. */
export const counterNomor = mysqlTable(
  "counter_nomor",
  {
    jenis: mysqlEnum("jenis", JENIS_COUNTER).notNull().default("anggota"),
    tanggal: date("tanggal", { mode: "string" }).notNull(),
    terakhir: smallint("terakhir", { unsigned: true }).notNull().default(0),
  },
  (t) => [primaryKey({ name: "counter_nomor_pk", columns: [t.jenis, t.tanggal] })],
);

// ---------------------------------------------------------------------------------------------------------------
// Kegiatan, pendaftar, sertifikat
// ---------------------------------------------------------------------------------------------------------------

export const JENIS_KEGIATAN = ["webinar", "seminar", "workshop"] as const;

export type Pembicara = { nama: string; jabatan?: string };
export const STATUS_TERBIT = ["draf", "terbit"] as const;

export const kegiatan = mysqlTable(
  "kegiatan",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 160 }).notNull().unique("kegiatan_slug_unik"),
    judul: varchar("judul", { length: 200 }).notNull(),
    jenis: mysqlEnum("jenis", JENIS_KEGIATAN).notNull(),
    mulai: datetime("mulai", { mode: "date" }).notNull(),
    selesai: datetime("selesai", { mode: "date" }),
    lokasiAtauTautan: varchar("lokasi_atau_tautan", { length: 500 }),
    deskripsi: text("deskripsi"),
    status: mysqlEnum("status", STATUS_TERBIT).notNull().default("draf"),
    gambarPath: varchar("gambar_path", { length: 255 }),
    /** Kosong = tanpa batas (B6). */
    kuota: int("kuota", { unsigned: true }),
    tampilDiBeranda: boolean("tampil_di_beranda").notNull().default(false),
    /** "Sertifikat untuk anggota yang hadir" (B6). */
    sertifikatAktif: boolean("sertifikat_aktif").notNull().default(true),
    /** "Materi dan rekaman" untuk kegiatan yang sudah lewat (G2). */
    tautanMateri: varchar("tautan_materi", { length: 500 }),
    /** Teks biaya di detail kegiatan (G3), mis. "Gratis". Kosong = tidak ditampilkan. */
    biaya: varchar("biaya", { length: 100 }),
    /** Narasumber (G3). */
    pembicara: json("pembicara").$type<Pembicara[]>(),
    /** "Ditutup [TGL] [Bulan]" (G3). Kosong = pendaftaran dibuka sampai kegiatan dimulai. */
    pendaftaranDitutup: datetime("pendaftaran_ditutup", { mode: "date" }),
    dibuatPada: dibuatPada(),
    diperbaruiPada: diperbaruiPada(),
  },
  (t) => [
    index("kegiatan_status_mulai_idx").on(t.status, t.mulai),
    index("kegiatan_jenis_mulai_idx").on(t.jenis, t.mulai),
  ],
);

export const pendaftarKegiatan = mysqlTable(
  "pendaftar_kegiatan",
  {
    id: int("id").autoincrement().primaryKey(),
    kegiatanId: int("kegiatan_id")
      .notNull()
      .references(() => kegiatan.id, { onDelete: "cascade" }),
    nama: varchar("nama", { length: 150 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    /** "Asal institusi" (N4). */
    institusi: varchar("institusi", { length: 200 }),
    /** "No. HP" (N4), angka saja. */
    telepon: varchar("telepon", { length: 20 }),
    /** "Sudah bergabung di grup Telegram INAPR?" (N4, kolom TELEGRAM di B3). */
    sudahTelegram: boolean("sudah_telegram"),
    /** Terisi bila email cocok dengan anggota aktif saat mendaftar. Hak sertifikat tetap diperiksa ulang saat klaim. */
    anggotaId: int("anggota_id").references(() => anggota.id, { onDelete: "set null" }),
    hadir: boolean("hadir").notNull().default(false),
    hadirPada: datetime("hadir_pada", { mode: "date" }),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    uniqueIndex("pendaftar_kegiatan_email_unik").on(t.kegiatanId, t.email),
    index("pendaftar_kegiatan_anggota_idx").on(t.anggotaId),
    index("pendaftar_kegiatan_hadir_idx").on(t.kegiatanId, t.hadir),
  ],
);

export const sertifikat = mysqlTable("sertifikat", {
  id: int("id").autoincrement().primaryKey(),
  /** Kode publik untuk halaman verifikasi: "SERT-" + 10 karakter base32 Crockford acak (50 bit), mis. SERT-7K2M9QXA4B. */
  kode: varchar("kode", { length: 32 }).notNull().unique("sertifikat_kode_unik"),
  pendaftarKegiatanId: int("pendaftar_kegiatan_id")
    .notNull()
    .unique("sertifikat_pendaftar_unik")
    .references(() => pendaftarKegiatan.id, { onDelete: "cascade" }),
  terbitPada: datetime("terbit_pada", { mode: "date" }).notNull().$defaultFn(sekarang),
});

// ---------------------------------------------------------------------------------------------------------------
// Konten publik
// ---------------------------------------------------------------------------------------------------------------

export const KATEGORI_BERITA = ["berita", "kegiatan", "pengumuman"] as const;

export const berita = mysqlTable(
  "berita",
  {
    id: int("id").autoincrement().primaryKey(),
    slug: varchar("slug", { length: 160 }).notNull().unique("berita_slug_unik"),
    judul: varchar("judul", { length: 200 }).notNull(),
    kategori: mysqlEnum("kategori", KATEGORI_BERITA).notNull().default("berita"),
    ringkasan: varchar("ringkasan", { length: 500 }).notNull(),
    isi: mediumtext("isi").notNull(),
    gambarPath: varchar("gambar_path", { length: 255 }),
    /** "Oleh [Nama penulis]" (G9). */
    penulis: varchar("penulis", { length: 150 }),
    status: mysqlEnum("status", STATUS_TERBIT).notNull().default("draf"),
    terbitPada: datetime("terbit_pada", { mode: "date" }),
    dibuatPada: dibuatPada(),
    diperbaruiPada: diperbaruiPada(),
  },
  (t) => [index("berita_status_terbit_idx").on(t.status, t.terbitPada)],
);

export const JENIS_PUBLIKASI = ["prosiding", "jurnal", "buletin"] as const;

export const publikasi = mysqlTable(
  "publikasi",
  {
    id: int("id").autoincrement().primaryKey(),
    judul: varchar("judul", { length: 300 }).notNull(),
    /** "Penulis atau editor" (G6). */
    penulis: varchar("penulis", { length: 500 }).notNull(),
    penerbit: varchar("penerbit", { length: 200 }),
    tahun: smallint("tahun", { unsigned: true }).notNull(),
    jenis: mysqlEnum("jenis", JENIS_PUBLIKASI).notNull(),
    /** Tautan DOI atau halaman terbitan. */
    tautan: varchar("tautan", { length: 500 }),
    /** PDF yang diunggah (tombol "Unduh PDF"). */
    berkasPath: varchar("berkas_path", { length: 255 }),
    status: mysqlEnum("status", STATUS_TERBIT).notNull().default("draf"),
    dibuatPada: dibuatPada(),
    diperbaruiPada: diperbaruiPada(),
  },
  (t) => [
    index("publikasi_status_tahun_idx").on(t.status, t.tahun),
    index("publikasi_jenis_tahun_idx").on(t.jenis, t.tahun),
  ],
);

export const TOPIK_KONTAK = ["keanggotaan", "kegiatan", "kerja_sama", "lainnya"] as const;

export const pesanKontak = mysqlTable(
  "pesan_kontak",
  {
    id: int("id").autoincrement().primaryKey(),
    nama: varchar("nama", { length: 150 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    topik: mysqlEnum("topik", TOPIK_KONTAK).notNull().default("lainnya"),
    pesan: text("pesan").notNull(),
    dibacaPada: datetime("dibaca_pada", { mode: "date" }),
    /** HMAC alamat IP pengirim (bukan IP mentah), untuk pembatasan laju formulir kontak. */
    ipHash: hash64("ip_hash"),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    index("pesan_kontak_dibuat_idx").on(t.dibuatPada),
    index("pesan_kontak_ip_idx").on(t.ipHash, t.dibuatPada),
  ],
);

// ---------------------------------------------------------------------------------------------------------------
// Autentikasi dan audit
// ---------------------------------------------------------------------------------------------------------------

/**
 * Kode 6 digit dan tautan masuk anggota (H1). Keduanya hanya disimpan sebagai hash. Setiap permintaan membuat satu
 * baris, juga untuk email yang tidak terdaftar (`anggota_id` kosong, kode acak yang tidak pernah dikirim), supaya
 * jawaban dan hitungan "sisa percobaan" tidak membedakan email terdaftar dan tidak.
 */
export const kodeMasuk = mysqlTable(
  "kode_masuk",
  {
    id: int("id").autoincrement().primaryKey(),
    anggotaId: int("anggota_id").references(() => anggota.id, { onDelete: "cascade" }),
    hashKode: hash64("hash_kode").notNull(),
    hashToken: hash64("hash_token").notNull().unique("kode_masuk_token_unik"),
    kedaluwarsa: datetime("kedaluwarsa", { mode: "date" }).notNull(),
    dipakai: boolean("dipakai").notNull().default(false),
    /** Jumlah tebakan kode yang salah; kode dibatalkan setelah batas tertentu. */
    percobaan: tinyint("percobaan", { unsigned: true }).notNull().default(0),
    dibuatPada: dibuatPada(),
  },
  (t) => [
    index("kode_masuk_anggota_idx").on(t.anggotaId, t.dibuatPada),
    index("kode_masuk_kedaluwarsa_idx").on(t.kedaluwarsa),
  ],
);

export const JENIS_SESI = ["admin", "anggota"] as const;

/** Sesi server. `id` = hash SHA-256 token cookie, sehingga isi tabel tidak bisa dipakai untuk masuk. */
export const sesi = mysqlTable(
  "sesi",
  {
    id: hash64("id").primaryKey(),
    jenis: mysqlEnum("jenis", JENIS_SESI).notNull(),
    /** pengguna_admin.id atau anggota.id, tergantung jenis. */
    subjekId: int("subjek_id").notNull(),
    kedaluwarsa: datetime("kedaluwarsa", { mode: "date" }).notNull(),
    dibuatPada: dibuatPada(),
  },
  (t) => [index("sesi_subjek_idx").on(t.jenis, t.subjekId), index("sesi_kedaluwarsa_idx").on(t.kedaluwarsa)],
);

/**
 * Hitungan gagal masuk admin per email (A1). Kunci = HMAC email, sehingga email yang tidak terdaftar pun ikut
 * dihitung dan dikunci dengan cara yang sama (tidak membocorkan email mana yang terdaftar).
 */
export const percobaanMasuk = mysqlTable(
  "percobaan_masuk",
  {
    kunci: hash64("kunci").primaryKey(),
    gagal: tinyint("gagal", { unsigned: true }).notNull().default(0),
    terkunciSampai: datetime("terkunci_sampai", { mode: "date" }),
    diperbaruiPada: diperbaruiPada(),
  },
  (t) => [index("percobaan_masuk_diperbarui_idx").on(t.diperbaruiPada)],
);

/**
 * Pembatas laju bersama (src/lib/batas-laju.ts): satu baris per percobaan yang DIIZINKAN, jendela geser per kunci.
 * Disimpan di database karena hosting serverless menjalankan banyak instance tanpa memori bersama. `kunci` = SHA-256
 * dari "nama:kunci" (email/IP tidak pernah tersimpan mentah). Baris lewat `kedaluwarsa` dibersihkan di jalur yang sama.
 */
export const batasLaju = mysqlTable(
  "batas_laju",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    kunci: hash64("kunci").notNull(),
    waktu: datetime("waktu", { mode: "date", fsp: 3 }).notNull(),
    kedaluwarsa: datetime("kedaluwarsa", { mode: "date" }).notNull(),
  },
  (t) => [index("batas_laju_kunci_waktu_idx").on(t.kunci, t.waktu), index("batas_laju_kedaluwarsa_idx").on(t.kedaluwarsa)],
);

export const logAudit = mysqlTable(
  "log_audit",
  {
    id: int("id").autoincrement().primaryKey(),
    /** Kosong untuk aksi sistem (mis. cron) atau bila admin sudah dihapus. */
    pelakuId: int("pelaku_id").references(() => penggunaAdmin.id, { onDelete: "set null" }),
    /** Mis. "pendaftaran.setujui", "pengaturan.ubah". */
    aksi: varchar("aksi", { length: 64 }).notNull(),
    /** Mis. "anggota:12". */
    objek: varchar("objek", { length: 128 }),
    detail: json("detail").$type<Record<string, unknown>>(),
    waktu: datetime("waktu", { mode: "date" }).notNull().$defaultFn(sekarang),
  },
  (t) => [
    index("log_audit_waktu_idx").on(t.waktu),
    index("log_audit_pelaku_idx").on(t.pelakuId, t.waktu),
    index("log_audit_objek_idx").on(t.objek),
  ],
);

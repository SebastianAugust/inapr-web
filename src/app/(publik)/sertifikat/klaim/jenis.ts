// Hasil formulir klaim sertifikat (N6), dipakai aksi server dan komponen klien.

type Nilai = { email: string; kegiatan: string };

export type HasilKlaimForm =
  | { status: "awal" }
  | { status: "galat"; pesan: string; galat?: Partial<Record<keyof Nilai, string>>; nilai: Nilai }
  /** Kartu C. */
  | { status: "bukan-anggota"; nilai: Nilai }
  /** Varian kartu C: anggota yang masa berlakunya sudah lewat. */
  | { status: "kedaluwarsa"; nilai: Nilai }
  /** Kartu B. */
  | { status: "belum-hadir"; nilai: Nilai }
  /** Sertifikat sudah pernah terbit: PDF dikirim ulang ke email pemilik, kode tidak ditampilkan. */
  | { status: "sudah-terbit"; nilai: Nilai }
  /** Kartu A. `tanggal` ISO (dikirim lewat batas server-klien). */
  | {
      status: "terbit";
      nilai: Nilai;
      tautan: string;
      pratinjau: { nama: string; nomorAnggota: string; judul: string; tanggal: string; kode: string; jabatan: string };
    };

-- seed.dev.sql — data CONTOH untuk pengembangan lokal SAJA.
-- Semua nama, email, dan nomor di sini PALSU (domain .example / .test, nomor berawalan 999).
-- Dijalankan lewat `npm run db:seed:dev`; skrip menolak jalan bila NODE_ENV=production.
-- Idempoten: id eksplisit + INSERT IGNORE (menjalankan dua kali tidak menggandakan baris).

INSERT IGNORE INTO members
  (id, member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik, nomor_keanggotaan_lama)
VALUES
  (1, 'INAPR-2025-001', 'Dr. Contoh Satu',     'contoh.satu@contoh.example', 'Institut Teknologi Contoh', 2025, 'Active',  1, '99900000001'),
  (2, 'INAPR-2025-002', 'Contoh Dua, M.Kom.',  'contoh.dua@contoh.example',  'Universitas Contoh',        2025, 'Active',  1, NULL),
  (3, NULL,             'Calon Contoh Tiga',   'calon.tiga@contoh.example',  'Politeknik Contoh',         2026, 'Pending', 0, NULL);

-- Penghitung member tidak boleh tertinggal dari member_id contoh di atas.
UPDATE number_settings SET penghitung_terakhir = GREATEST(penghitung_terakhir, 2) WHERE jenis = 'member';

INSERT IGNORE INTO registrations (id, anggota_id, status, bukti_bayar, persetujuan_privasi_at)
VALUES (1, 3, 'Pending', 'https://contoh.example/bukti/contoh-tiga', UTC_TIMESTAMP());

INSERT IGNORE INTO activities
  (id, jenis, tanggal, tanggal_selesai, waktu, tema, penyaji, institusi, lokasi, deskripsi, youtube_url, materi_url, pendaftaran_dibuka, terbit)
VALUES
  (1, 'Conference', '2026-12-05', '2026-12-06', '09:00:00', 'Konferensi Contoh Pengenalan Pola', 'Dr. Contoh Satu', 'Institut Teknologi Contoh', 'Kota Contoh',
     'Deskripsi contoh kegiatan.\nBaris kedua sebagai paragraf.', NULL, NULL, 1, 1),
  (2, 'Webinar', '2026-11-20', NULL, '16:00:00', 'Webinar Contoh Citra Medis', 'Contoh Dua, M.Kom.', 'Universitas Contoh', 'Daring',
     NULL, 'https://www.youtube.com/watch?v=XXXXXXXXXXX', 'https://contoh.example/materi/webinar-contoh.pdf', 0, 1),
  (3, 'Kegiatan', '2027-01-15', NULL, NULL, 'Kegiatan Contoh (Draf, belum terbit)', NULL, NULL, NULL,
     NULL, NULL, NULL, 0, 0);

INSERT IGNORE INTO activity_archives (id, tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url)
VALUES
  (1, '2025-11-20', '16:00:00', 'Dr. Contoh Satu', 'Institut Teknologi Contoh', 'Arsip Contoh: Pengenalan Pola', 'https://www.youtube.com/watch?v=XXXXXXXXXXX', 'https://contoh.example/slides/arsip-1.pdf'),
  (2, '2025-10-02', '16.00–17.00', 'Contoh Dua', 'Universitas Contoh', 'Arsip Contoh Tanpa Video dan Slide', NULL, NULL);

INSERT IGNORE INTO news (id, slug, judul, ringkasan, isi, tanggal, penulis, gambar_url, status)
VALUES
  (1, 'berita-contoh-terbit', 'Berita Contoh Terbit', 'Ringkasan berita contoh.', 'Paragraf pertama berita contoh.\n\nParagraf kedua.', '2026-12-01', 'Tim Contoh', NULL, 'Terbit'),
  (2, 'berita-contoh-draf',   'Berita Contoh Draf',   'Belum terbit.',            'Isi draf.',                                          '2026-12-02', NULL,         NULL, 'Draft');

INSERT IGNORE INTO publications (id, judul, penulis, tahun, jenis, sumber, url, terbit)
VALUES
  (1, 'Makalah Contoh tentang Pengenalan Pola', 'A. Contoh, B. Contoh', 2019, 'Prosiding', 'Prosiding Contoh 2018', 'https://contoh.example/makalah-1', 1),
  (2, 'Artikel Jurnal Contoh',                  'C. Contoh',            2021, 'Jurnal',    'Jurnal Contoh',         NULL,                              1);

# INAPR · Spesifikasi desain dan aturan produk

Sumber kebenaran visual: `docs/design/*.jpg` (satu screenshot per board, lihat `docs/design/INDEX.md`).
Dokumen ini memuat hal-hal yang tidak terlihat dari screenshot: token, aturan bentuk, keputusan produk.

## 1. Token

Warna (hex):
- Crimson utama `#7E2236`, crimson tua `#4A0F20`
- Rose `#FFD1DC`, rose muda `#FFE9EE`, rose pucat `#FADCE3`
- Tinta `#2A1420`, tinta lembut `#5B2A37`, teks sekunder `#6B3A47`
- Kertas `#F8F4EE`, putih dingin `#F9F7FA`, putih `#FFFFFF`
- Placeholder `#76505C`
- Peringatan latar `#FBEFD5`, peringatan `#E0A93B`, teks peringatan `#7A5200`
- Bahaya `#B3261E` (tua `#8A1C16`), sukses `#3E9B73` (tua `#1F5B43`)

Font: Space Grotesk (judul dan isi), IBM Plex Mono (label kecil, nomor anggota, tanda kecil huruf besar).
Lebar desktop 1440. Mobile ikut board K1 dan K2.

## 2. Elemen khas

- **Keping puzzle**: kartu bersusun vertikal, tiap sambungan punya tonjolan bulat di keping atas yang masuk ke lubang di keping bawah.
  - Jarak antar keping 14px.
  - Tonjolan lebih gemuk (kepala bulat lebar 48px), leher sempit, TIDAK menempel ke lubang: ada celah (clearance) sekitar 7px di sekeliling tonjolan, celah itu terlihat warna latar.
  - Bayangan keping tidak boleh terlihat di dalam lubang.
  - Path tonjolan (SVG 70x53): `M20,0L20,12C20,18 11,21 11,30C11,43 22,52 35,52C48,52 59,43 59,30C59,21 50,18 50,12L50,0Z`
  - Lubang di keping bawah = path yang sama, dibesarkan 7px di semua sisi, plus sedikit persegi untuk melewati celah 14px.
  - Keping yang tidak punya tonjolan tidak punya margin bawah ekstra.
- **Peta puzzle Indonesia**: hanya di beranda dan halaman formulir pendaftaran langkah 1 sampai 4. TIDAK ada di halaman 404 dan halaman "Pendaftaran terkirim".
- **Starfield**: latar bintang kecil (bentuk kotak, segitiga, lingkaran, tanda tambah) di bagian hero gelap.
- Ikon sebagai SVG, tanpa emoji. Teks UI seluruhnya Bahasa Indonesia, tidak ada versi Inggris.

## 3. Aturan produk (sudah diputuskan)

- Nomor anggota: `(tahun)(bulan)(tanggal)(iterasi)`, contoh `20261210001` = 10 Des 2026, urutan ke-1 hari itu. Iterasi tiga digit, reset tiap hari.
- Biaya keanggotaan Rp100.000 per tahun, nilainya diatur admin di Pengaturan (bukan hardcode).
- Masa berlaku 12 bulan sejak pendaftaran DISETUJUI. Contoh: disetujui 10 Des 2026, berlaku sampai 10 Des 2027. Perpanjangan menambah 12 bulan dari tanggal berakhir yang lama (nomor anggota tetap). Tanggal berakhir dihitung otomatis, tidak diketik admin.
- Status anggota: Aktif, Segera berakhir (pengingat sebelum berakhir), Kedaluwarsa.
- Pendaftaran anggota 4 langkah: 1 Data diri, 2 Profil (area riset, profil singkat, foto), 3 Pembayaran (transfer, unggah bukti), 4 Tinjau dan kirim. Indikator "1/4" sampai "4/4".
- Admin memeriksa pendaftaran: setujui atau tolak (penolakan wajib alasan, dikirim lewat email).
- Foto anggota hanya tampil di kartu anggota baru.
- Upload: foto dan bukti bayar dikompres di browser (target sekitar 1 MB), batas server 5 MB per berkas (JPG, PNG, PDF sesuai konteks). Batas server dibuat konstanta tunggal supaya gampang diubah.
- Login anggota: kode 6 digit ATAU tautan, dikirim ke email. Tanpa kata sandi untuk anggota. Admin pakai email + kata sandi, ada "Lupa kata sandi".
- Peran admin: superadmin (boleh Pengaturan dan Pengguna) dan admin biasa.
- Webinar: pendaftar webinar tercatat, admin menandai kehadiran. Sertifikat HANYA bisa diklaim anggota INAPR yang HADIR. Sertifikat punya halaman verifikasi publik.
- Audit log mencatat aksi admin (siapa, apa, kapan).
- Halaman publik: Tentang, Kegiatan (+detail), Direktori anggota, Berita (+artikel), Publikasi, Kontak, Privasi dan ketentuan, 404.

## 4. Peta board ke halaman

Pakai slug Indonesia. Ini usulan, boleh disesuaikan selama konsisten dan dicatat di `docs/log/`.

| Board | Halaman | Rute usulan |
|---|---|---|
| P3, E1 | Beranda (E1: keadaan tanpa acara) | `/` |
| G1 | Tentang | `/tentang` |
| G2, G3 | Kegiatan, detail | `/kegiatan`, `/kegiatan/[slug]` |
| G4 | Direktori anggota | `/anggota` |
| G5, G9 | Berita, artikel | `/berita`, `/berita/[slug]` |
| G6 | Publikasi | `/publikasi` |
| G7 | Kontak | `/kontak` |
| G8 | Privasi dan ketentuan | `/privasi` |
| G10 | 404 | `app/not-found.tsx` |
| N7, N1, N2, N8 | Daftar anggota langkah 1 sampai 4 | `/daftar` |
| N3 | Pendaftaran terkirim | `/daftar/terkirim` |
| N4 | Daftar webinar | `/kegiatan/[slug]/daftar` |
| N6 | Klaim sertifikat | `/sertifikat/klaim` |
| N5 | Kartu anggota dan sertifikat (hasil PDF) | dibuat di server, diunduh |
| H3 | Verifikasi sertifikat | `/sertifikat/[kode]` |
| H1 | Masuk anggota | `/masuk` |
| H2 | Halaman anggota | `/akun` |
| H4 | Perpanjangan | `/akun/perpanjang` |
| A1, A5 | Admin masuk, lupa kata sandi | `/admin/masuk`, `/admin/lupa-kata-sandi` |
| B1 | Ringkasan | `/admin` |
| B2 | Periksa pendaftaran | `/admin/pendaftaran` |
| B3 | Kehadiran dan sertifikat | `/admin/kehadiran` |
| B4 | Pengaturan | `/admin/pengaturan` |
| B5 | Anggota | `/admin/anggota` |
| B6 | Kegiatan | `/admin/kegiatan` |
| B7 | Berita | `/admin/berita` |
| B8 | Publikasi | `/admin/publikasi` |
| B9 | Invoice | `/admin/invoice` |
| B10 | Audit log | `/admin/audit-log` |
| B11 | Pengguna | `/admin/pengguna` |
| M1, M2, M3 | Template email | dikirim server |
| K1, K2 | Tampilan mobile | semua halaman responsif |

Teks bertanda `[Nama]`, `[TAHUN]`, `[Ketentuan ...]` di desain adalah placeholder konten. Biarkan sebagai teks yang mudah diganti (konstanta atau data seed), jangan dikarang.

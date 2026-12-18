# HANDOFF · halaman admin bagian 1 (B1, B2, B5, B9)

STATUS: SELESAI (2026-12-18)

Prompt: `/admin` ringkasan (B1) dari DB; `/admin/pendaftaran` daftar + detail (B2) dengan bukti/foto lewat route berkas
terproteksi, Setujui (satu transaksi: buatNomorAnggota, disetujui_pada, hitungBerlakuSampai dari lama_berlaku_bulan,
pembayaran diterima, email sambutan M1) dan Tolak (alasan wajib, email M2); `/admin/anggota` (B5) cari, filter status,
urut, pagination, detail, ubah, ekspor CSV; `/admin/invoice` (B9) daftar, filter, bukti, terima/tolak (perpanjangan
memanggil hitungPerpanjangan). Pagination sisi server, semua aksi diaudit. Tes transaksi setujui. Build lulus.

## Yang selesai (path)
- Logika: `src/lib/admin/keputusan.ts` (setujui/tolak pendaftaran, terima/tolak perpanjangan, pratinjau nomor),
  `anggota.ts` (ubah, tambah manual), `data.ts` (kueri B1/B2/B5/B9 + ekspor), `aturan.ts` (murni: label, parameter URL,
  CSV, tanggal); `src/lib/pengaturan-db.ts`; aksi audit baru di `src/lib/audit.ts`; `infoBerkasPrivat` di
  `src/lib/berkas-privat.ts`; `tambahHari` di `domain/tanggal.ts`; `formatTanggalKalender`, `formatTglBulan` di `publik/format.ts`.
- Email: `src/emails/keanggotaan.ts` (sambutan M1, penolakan M2), `src/emails/dasar.ts` (bersama, dipakai `auth.ts`).
- Komponen: `src/components/admin/{index.tsx,berkas.tsx,detail.tsx,kelas.ts}`; `AdminShell` + hiasan keping samar;
  `PanelAdmin` mengisi lencana jumlah menunggu.
- Halaman `src/app/admin/(panel)/`: `page.tsx` (B1); `pendaftaran/{page,baris,actions}.tsx`, `pendaftaran/[id]/{page,
  form-keputusan}.tsx`; `anggota/{page,actions,form-anggota}.tsx`, `anggota/[id]/page.tsx`, `anggota/baru/page.tsx`,
  `anggota/ekspor/route.ts`; `invoice/{page,actions}.tsx`, `invoice/[id]/{page,form-keputusan-bayar}.tsx`, `invoice/ekspor/route.ts`.
- Tes: `src/lib/admin/keputusan.test.ts` (MySQL, 8), `src/lib/admin/aturan.test.ts` (9), pasangan kontras admin di
  `src/components/ui/kontras.test.ts`.
- Keputusan: `docs/log/KEPUTUSAN.md` bagian "Halaman admin bagian 1 (tugas 7)".

## Hasil verifikasi terakhir
- `npm run lint` bersih, `npm run typecheck` lulus, `npm test` 12 berkas / 161 tes lulus (dengan DATABASE_URL_TEST),
  `npm run build` lulus tanpa DB.
- E2E dev (skrip CDP di scratchpad, data uji lalu dihapus): 2 pendaftaran lewat `/daftar` -> setujui: nomor
  `20261218001` = pratinjau, berlaku sampai 2027-12-18, pembayaran diterima, audit, email "Selamat bergabung di INAPR"
  tercetak di terminal; tolak tanpa alasan ditolak, dengan alasan -> email penolakan; foto/bukti 200 lewat
  `/admin/berkas`; B5 cari/filter/urut/pagination/ekspor/ubah/validasi; B9 filter, terima perpanjangan -> +12 bulan dari
  tanggal lama, ekspor; tambah anggota manual (nomor, berlaku, lunas, email, email ganda ditolak); tanpa sesi -> masuk;
  admin biasa boleh B2/B5/B9; 390px tanpa gulir mendatar. Tangkapan layar cocok dengan board.
- DB dev kembali seperti semula (log_audit/sesi/pengguna_admin 0, counter hari uji dihapus, berkas uji dihapus).

## Cara menjalankan
Admin awal: isi `ADMIN_AWAL_EMAIL`, `ADMIN_AWAL_PASSWORD` di `.env.local`, `npm run db:seed`. `npm run dev`, masuk di
`/admin/masuk`. Kirim pendaftaran di `/daftar`, periksa di `/admin/pendaftaran`. Email tercetak di terminal (`[email:console]`).

## Untuk tugas berikutnya
- Lampiran PDF kartu dan surat sambutan (M1) belum ada; tambahkan di `putuskanPendaftaran` dan `tambahAnggota`.
- Email hasil perpanjangan (terima/tolak) belum ada (tidak ada board). Pembuatan pembayaran perpanjangan ada di H4.
- "Buka kehadiran" di B1 menuju `/admin/kehadiran?kegiatan=id` (B3 masih halaman sementara).

## Kondisi lingkungan
Tidak ada server tersisa (port 3100 bebas). Tidak ada data uji tersisa di DB dev.

## Aturan keras
Lihat CLAUDE.md (tanpa git add/commit, hanya folder web, teks Indonesia, tanpa emoji, placeholder [..] dibiarkan).

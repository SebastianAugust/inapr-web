# INAPR web: panduan agen

Baca juga `AGENTS.md` (blok aturan Next yang ditulis ulang otomatis oleh `next dev`; jangan dihapus).

## ATURAN UNTUK SELURUH PEKERJAAN DI PROYEK INI

1. Kerja hanya di folder `web` (Next 16, branch feat/redesign). Jangan sentuh folder `inapr-frontend` atau folder lain di luar `web`.
2. DILARANG menjalankan git commit, git push, git add, git stash, git reset, git rebase, atau pindah/hapus branch. Boleh membaca saja (git status, git diff, git log). Biarkan semua perubahan di working tree; Bas yang commit sendiri.
3. Next 16 punya perubahan dibanding versi lama (misalnya middleware berganti nama jadi proxy, API async untuk params dan cookies). Sebelum menulis kode yang bergantung pada API Next, baca dokumentasi Next yang ada di repo atau node_modules, jangan mengandalkan ingatan.
4. Desain adalah sumber kebenaran. Sebelum mengerjakan halaman atau komponen, baca `docs/DESIGN-SPEC.md`, `docs/design/INDEX.md`, lalu LIHAT screenshot board terkait di `docs/design/`. Kalau screenshot dan spek berbeda, spek menang. Tiru tata letak, spasi, warna, dan teks desain; jangan menambah fitur atau elemen yang tidak ada di desain.
5. Semua teks antarmuka Bahasa Indonesia. Tidak ada versi Inggris. Tidak ada emoji. Placeholder seperti [Nama] atau [TAHUN] dibiarkan sebagai data yang mudah diganti, jangan dikarang isinya.
6. Tidak ada rahasia di kode. Semua konfigurasi lewat environment variable, dan `.env.example` selalu diperbarui. `.env.local` tidak boleh masuk ke git (cek .gitignore).
7. Jangan bertanya kecuali benar-benar buntu. Untuk hal yang belum diatur, ambil keputusan masuk akal dan catat di `docs/log/KEPUTUSAN.md` (tanggal, keputusan, alasan singkat).
8. Pertahankan tooling yang sudah ada di package.json (jangan ganti framework, jangan ganti package manager). Tambah dependency seperlunya dan catat alasannya di KEPUTUSAN.md.
9. Kode TypeScript strict, tanpa `any` yang tidak perlu. Validasi semua input server dengan zod. Akses halaman admin dan anggota selalu dicek di server.
10. HANDOFF: begitu kamu merasa mendekati batas pemakaian (konteks hampir penuh atau limit penggunaan), berhenti memulai hal baru dan tulis `docs/log/HANDOFF-<nama-tugas>.md` berisi: apa yang sedang dikerjakan, apa yang sudah selesai (dengan path file), apa yang belum, rencana langkah berikutnya secara berurutan, perintah untuk menjalankan dan mengetes, serta keputusan penting. Tulis juga catatan yang sama saat tugas selesai dengan status "selesai". Tujuannya supaya agen lain bisa melanjutkan tanpa bertanya.
11. Akhiri setiap tugas dengan: ringkasan singkat, cara tes manual, daftar file yang berubah, hasil `npm run lint` dan `npm run build`, dan keluaran `git status` (tanpa commit).

## Peta proyek

- `src/app`: rute. `(publik)` halaman publik, `(anggota)` area anggota (`/masuk`, `/akun`), `admin` panel admin. Rute usulan per board ada di `docs/DESIGN-SPEC.md` bagian 4.
- `src/components`: komponen UI bersama. `src/lib`: logika server dan utilitas (`env.ts` = env tervalidasi zod, pakai `getEnv()`, jangan baca `process.env` langsung). `src/db`: Drizzle (`schema.ts`, `index.ts` -> `getDb()`, `seed.ts`). `src/emails`: template email M1 sampai M3.
- `storage/`: unggahan lokal (di-ignore git). `drizzle/`: migrasi hasil `db:generate` (di-commit).
- Token desain di `src/app/globals.css` (`@theme static`: warna, font, skala huruf, radius, bayangan; skala spasi `--ruang-*`). Contoh kelas: `bg-crimson`, `text-tinta`, `text-judul`, `shadow-keping`, utilitas `eyebrow` dan `wadah`.
- Komponen: `src/components/ui` (Tombol, Pil, Field, UnggahBerkas, IndikatorLangkah, Kartu, Tabel, Dialog, Toast, Pagination, ikon), `src/components/puzzle` (PuzzleStack, PuzzlePiece), `src/components/starfield`, `src/components/peta` (PetaPuzzle; data dari `npm run peta:buat`), `src/components/layout` (PublikShell, AdminShell, AnggotaShell). Isi navigasi/footer: `src/lib/navigasi.ts`.
- Galeri komponen: `/dev/komponen` (hanya `npm run dev`; di produksi 404). Setiap page baru di `src/app/dev` WAJIB memanggil `hanyaDev()` di baris pertama (penjaga di layout saja membocorkan isi). Pembanding board N8: `/dev/komponen/n8`.
- Jebakan Tailwind 4: jangan menimpa utilitas properti yang sama lewat className (`p-6` lalu `p-8`, `text-a` lalu `text-b`, `rounded-[..]` lalu `rounded-tl-[..]`); pemenangnya ditentukan urutan CSS, bukan urutan kelas. Pilih salah satu secara kondisional atau pakai prop.
- CSS Module (`*.module.css`) boleh dipakai; aturan turbopack Tailwind di `next.config.ts` sengaja mengecualikannya.
- Kontras WCAG AA pasangan warna diuji di `src/components/ui/kontras.test.ts`; tambahkan pasangan baru bila memakai kombinasi warna baru.
- Proxy Next 16 (pengganti middleware), bila dibutuhkan, diletakkan di `src/proxy.ts`.
- Log keputusan: `docs/log/KEPUTUSAN.md`. Dokumen lain di `docs/` selain `DESIGN-SPEC.md`, `design/`, dan `log/` berasal dari versi lama (branch feat/integrasi) dan hanya rujukan sejarah.

## Skrip

`npm run dev | build | start | lint | typecheck | test | test:watch | db:generate | db:migrate | db:seed | peta:buat`.
Tes memakai vitest (`src/**/*.test.ts`). Perintah `db:*` butuh `DATABASE_URL` di `.env.local`.

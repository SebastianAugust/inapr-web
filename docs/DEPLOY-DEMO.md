# Deploy demo: pengingat masa berlaku (cron)

Aplikasi **tidak menjadwalkan apa pun sendiri**. Pengingat masa berlaku (email M3 "Keanggotaan INAPR berakhir [N]
hari lagi") dikirim hanya ketika endpoint di bawah dipanggil oleh penjadwal milik hosting atau layanan cron luar.

## Endpoint

```
POST /api/cron/pengingat
Authorization: Bearer <CRON_SECRET>
```

- `CRON_SECRET` diisi di environment server (minimal 16 karakter, lihat `.env.example`). Buat nilai acak, mis.
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Jangan dimasukkan ke git.
- Bila `CRON_SECRET` belum diatur, endpoint menjawab `503` untuk semua panggilan. Token salah atau tidak ada: `401`.
  Method selain POST: `405`.
- Jawaban berhasil (`200`, JSON):

```json
{
  "ok": true,
  "jatuhTempo": 3,
  "dikirim": 3,
  "dilewati": 0,
  "gagal": 0,
  "tersisa": 0,
  "status": { "aktif": 18, "segera_berakhir": 3, "kedaluwarsa": 2 }
}
```

`tersisa` > 0 berarti ada lebih dari 200 penerima jatuh tempo; sisanya terkirim pada panggilan berikutnya.
`status` adalah jumlah anggota per status saat itu. Status dihitung dari `berlaku_sampai` setiap kali dibaca, jadi
tidak ada kolom status yang perlu diperbarui cron.

## Kapan pengingat dikirim

- **H-30**: angka dari Pengaturan (B4) "Pengingat segera berakhir (hari)", bawaan 30.
- **H-7**: tetap 7 hari. Bila pengaturan di atas 7 hari atau kurang, hanya satu pengingat yang dikirim.
- Memakai jendela, bukan tanggal tepat. Contoh dengan ambang 30: sisa 30 sampai 8 hari = pengingat H-30, sisa 7 sampai
  0 hari = pengingat H-7. Jadi bila cron sempat mati sehari, pengingatnya tetap terkirim keesokan harinya.
- Tidak dikirim ke anggota yang sudah kedaluwarsa, belum disetujui, atau sedang menunggu pemeriksaan bukti perpanjangan.

## Aman dipanggil berulang

Setiap pengingat dicatat di tabel `pengingat_terkirim` (unik per anggota + jenis + `berlaku_sampai`). Catatan dibuat
SEBELUM email dikirim, jadi dua panggilan (berurutan atau bersamaan) tidak pernah mengirim email yang sama dua kali.

- Bila email gagal dikirim, catatannya dihapus lagi supaya dicoba ulang pada panggilan berikutnya.
- Setelah perpanjangan diterima, `berlaku_sampai` berubah, sehingga pengingat periode berikutnya terkirim normal.
- Setiap putaran yang mengirim atau gagal mengirim email dicatat di Audit log (B10) sebagai "Sistem":
  "Mengirim N pengingat masa berlaku".

Jadwal yang disarankan: **sekali sehari pukul 08.00 WIB (01.00 UTC)**. Memanggil lebih sering juga aman.

## Contoh pemanggilan

### Cron hosting (cPanel/hPanel "Cron Jobs", atau crontab di VPS)

```cron
0 1 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://inapr.org/api/cron/pengingat > /dev/null
```

Bila panel cron tidak mendukung variabel environment, tulis rahasianya di berkas yang hanya bisa dibaca akun hosting
(mis. `~/.inapr-cron`, `chmod 600`) dan baca dari sana:
`curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.inapr-cron)" https://inapr.org/api/cron/pengingat`.

### GitHub Actions (bila hosting tidak punya cron, mis. Vercel)

Simpan `CRON_SECRET` sebagai *repository secret*, lalu buat `.github/workflows/pengingat.yml` di repo:

```yaml
name: Pengingat masa berlaku
on:
  schedule:
    - cron: "0 1 * * *" # 08.00 WIB
  workflow_dispatch: {}
jobs:
  panggil:
    runs-on: ubuntu-latest
    steps:
      - run: >
          curl -fsS -X POST
          -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}"
          https://inapr.org/api/cron/pengingat
```

### Layanan cron luar (cron-job.org dan sejenisnya)

Method `POST`, URL `https://<domain>/api/cron/pengingat`, header `Authorization: Bearer <CRON_SECRET>`, jadwal harian.

Catatan Vercel: fitur Vercel Cron memanggil dengan `GET`, sedangkan endpoint ini hanya menerima `POST`. Jadi untuk
Vercel pakai GitHub Actions atau layanan cron luar di atas.

## Uji manual

```bash
# Tanpa token: 401
curl -i -X POST https://<domain>/api/cron/pengingat
# Dengan token: 200 + ringkasan; panggil dua kali, "dikirim" pada panggilan kedua harus 0
curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/pengingat
```

Di pengembangan (`EMAIL_DRIVER=console`), isi email pengingat dicetak ke log `npm run dev`.

"use client";

import { useState, type ReactNode } from "react";
import { PesanHasil, useFormAksi, type HasilForm } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { Input } from "@/components/ui/field";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";
import { contohBerlakuSampai, RENTANG, type KartuPengaturan } from "@/lib/admin/pengaturan-aturan";

type Aksi = (sebelum: HasilForm | null, fd: FormData) => Promise<HasilForm>;

/** Satu kartu pengaturan = satu formulir dengan tombol Simpan sendiri. */
function FormKartu({ aksi, kartu, children }: { aksi: Aksi; kartu: KartuPengaturan; children: (g: Record<string, string | undefined> | undefined, sedang: boolean) => ReactNode }) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="kartu" value={kartu} />
      {children(g, sedang)}
      <PesanHasil hasil={hasil} />
    </form>
  );
}

function TombolSimpan({ sedang, label = "Simpan" }: { sedang: boolean; label?: string }) {
  return (
    <div>
      <button type="submit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
        {sedang ? "Menyimpan..." : label}
      </button>
    </div>
  );
}

/** B4 "Biaya keanggotaan": jumlah dengan tombol Simpan di sebelahnya, lalu rekening tujuan. */
export function FormBiaya({ aksi, awal }: { aksi: Aksi; awal: { biaya: string; bank: string; nomor: string; pemilik: string } }) {
  return (
    <FormKartu aksi={aksi} kartu="biaya">
      {(g, sedang) => (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
            <Input
              name="biaya_keanggotaan"
              label="Jumlah (rupiah)"
              inputMode="numeric"
              defaultValue={awal.biaya}
              required
              autoComplete="off"
              className="[&_input]:font-mono"
              galat={g?.biaya_keanggotaan}
            />
            <button type="submit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
              {sedang ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
          <p className="-mt-3 text-[0.8125rem] text-teks-sekunder">Perubahan hanya berlaku untuk pendaftar baru.</p>
          <fieldset className="flex flex-col gap-4">
            <legend className="text-[0.8125rem] leading-snug font-semibold text-crimson">Rekening tujuan</legend>
            <Input name="rekening_bank" label="Nama bank" defaultValue={awal.bank} maxLength={100} placeholder="[Nama bank]" autoComplete="off" galat={g?.rekening_bank} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="rekening_nomor"
                label="Nomor rekening"
                inputMode="numeric"
                defaultValue={awal.nomor}
                maxLength={40}
                placeholder="[Nomor rekening]"
                autoComplete="off"
                galat={g?.rekening_nomor}
              />
              <Input name="rekening_pemilik" label="Atas nama" defaultValue={awal.pemilik} maxLength={150} placeholder="[Nama pemilik]" autoComplete="off" galat={g?.rekening_pemilik} />
            </div>
          </fieldset>
        </>
      )}
    </FormKartu>
  );
}

/** B4 "Masa berlaku": contoh "Berlaku sampai ..." dihitung langsung dari isian, sama dengan perhitungan server. */
export function FormMasaBerlaku({ aksi, awal, hariIni }: { aksi: Aksi; awal: { lama: string; ambang: string }; hariIni: string }) {
  const [lama, setLama] = useState(awal.lama);
  const contoh = contohBerlakuSampai(hariIni, Number(lama.trim()));
  return (
    <FormKartu aksi={aksi} kartu="masa">
      {(g, sedang) => (
        <>
          <Input
            name="lama_berlaku_bulan"
            label="Lama masa berlaku (bulan)"
            inputMode="numeric"
            value={lama}
            onChange={(e) => setLama(e.target.value)}
            required
            autoComplete="off"
            galat={g?.lama_berlaku_bulan}
            petunjuk={
              <span aria-live="polite">
                Dihitung dari tanggal pendaftaran disetujui.{" "}
                {contoh
                  ? `Contoh di kartu: "${contoh}".`
                  : `Isi ${RENTANG.lamaBerlakuBulan.min} sampai ${RENTANG.lamaBerlakuBulan.maks} bulan untuk melihat contoh.`}
              </span>
            }
          />
          <Input
            name="ambang_segera_berakhir_hari"
            label="Pengingat segera berakhir (hari)"
            inputMode="numeric"
            defaultValue={awal.ambang}
            required
            autoComplete="off"
            galat={g?.ambang_segera_berakhir_hari}
            petunjuk="Anggota berstatus Segera berakhir bila sisa masa berlakunya sebanyak ini atau kurang."
          />
          <TombolSimpan sedang={sedang} />
        </>
      )}
    </FormKartu>
  );
}

/** B4 "Penandatangan": nama, jabatan, dan tanda tangan PNG (disimpan privat). */
export function FormPenandatangan({ aksi, awal, ttdUrl, batasByte }: { aksi: Aksi; awal: { nama: string; jabatan: string }; ttdUrl: string | null; batasByte: number }) {
  return (
    <FormKartu aksi={aksi} kartu="penandatangan">
      {(g, sedang) => (
        <>
          <Input name="penandatangan_nama" label="Nama" defaultValue={awal.nama} required maxLength={150} autoComplete="off" galat={g?.penandatangan_nama} />
          <Input name="penandatangan_jabatan" label="Jabatan" defaultValue={awal.jabatan} required maxLength={150} autoComplete="off" galat={g?.penandatangan_jabatan} />
          <UnggahBerkas name="ttd" label="Unggah tanda tangan (PNG transparan)" accept="image/png" batasByte={batasByte} galat={g?.ttd} />
          {ttdUrl && (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- berkas privat lewat rute admin terjaga */}
              <img src={ttdUrl} alt="Tanda tangan sekarang" className="h-14 max-w-[200px] rounded-[8px] bg-putih object-contain p-1" />
              <span className="text-[0.875rem] text-teks-sekunder">Tanda tangan sekarang</span>
            </div>
          )}
          <TombolSimpan sedang={sedang} />
        </>
      )}
    </FormKartu>
  );
}

/** Batas ukuran berkas unggahan (prompt tugas; tidak ada di board). Tidak bisa melebihi batas keras server. */
export function FormUnggahan({ aksi, awal, maksMb }: { aksi: Aksi; awal: string; maksMb: number }) {
  return (
    <FormKartu aksi={aksi} kartu="unggahan">
      {(g, sedang) => (
        <>
          <Input
            name="batas_upload_mb"
            label="Batas ukuran berkas (MB)"
            inputMode="numeric"
            defaultValue={awal}
            required
            autoComplete="off"
            galat={g?.batas_upload_mb}
            petunjuk={`Untuk foto, bukti pembayaran, gambar, dan PDF. Maksimal ${Math.min(maksMb, RENTANG.batasUploadMb.maks)} MB.`}
          />
          <TombolSimpan sedang={sedang} />
        </>
      )}
    </FormKartu>
  );
}

"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { Tombol } from "@/components/ui/tombol";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";

function TombolToast() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Tombol ukuran="kecil" onClick={() => toast({ pesan: "Perubahan disimpan.", nada: "sukses" })}>
        Toast sukses
      </Tombol>
      <Tombol ukuran="kecil" varian="outline" onClick={() => toast({ pesan: "Email sambutan dikirim ulang." })}>
        Toast info
      </Tombol>
      <Tombol ukuran="kecil" varian="bahaya" onClick={() => toast({ pesan: "Gagal menyimpan. Coba lagi.", nada: "bahaya" })}>
        Toast galat
      </Tombol>
    </div>
  );
}

export function DemoDialogToast() {
  const [buka, setBuka] = useState(false);
  return (
    <ToastProvider>
      <div className="flex flex-col gap-6">
        <div>
          <Tombol varian="bahaya" onClick={() => setBuka(true)}>
            Tolak pendaftaran
          </Tombol>
          <Dialog
            terbuka={buka}
            onTutup={() => setBuka(false)}
            judul="Tolak pendaftaran?"
            deskripsi="Alasan penolakan dikirim ke pendaftar lewat email."
            aksi={
              <>
                <Tombol varian="bahaya" onClick={() => setBuka(false)}>
                  Tolak dan kirim email
                </Tombol>
                <Tombol varian="outline" onClick={() => setBuka(false)}>
                  Batal
                </Tombol>
              </>
            }
          >
            <Textarea name="alasan" label="Alasan penolakan" required rows={3} />
          </Dialog>
        </div>
        <TombolToast />
      </div>
    </ToastProvider>
  );
}

export function DemoUnggah() {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <UnggahBerkas name="bukti" label="Bukti pembayaran" required />
      <UnggahBerkas name="foto" label="Foto (JPG atau PNG)" accept="image/jpeg,image/png" galat="Contoh galat dari server: foto wajib diunggah." />
    </div>
  );
}

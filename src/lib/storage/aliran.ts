// Mengintip beberapa byte pertama aliran (untuk memeriksa magic bytes) tanpa menampung seluruh berkas, lalu
// mengembalikan aliran utuh yang dimulai lagi dari byte pertama.

export async function intipAliran(
  aliran: ReadableStream<Uint8Array>,
  n: number,
): Promise<{ kepala: Uint8Array; aliran: ReadableStream<Uint8Array> }> {
  const pembaca = aliran.getReader();
  const potongan: Uint8Array[] = [];
  let terkumpul = 0;
  let selesai = false;
  while (terkumpul < n) {
    const r = await pembaca.read();
    if (r.done) {
      selesai = true;
      break;
    }
    potongan.push(r.value);
    terkumpul += r.value.byteLength;
  }
  const gabung = new Uint8Array(terkumpul);
  let o = 0;
  for (const p of potongan) {
    gabung.set(p, o);
    o += p.byteLength;
  }
  let terkirimAwal = false;
  const baru = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (!terkirimAwal) {
        terkirimAwal = true;
        if (gabung.byteLength) ctrl.enqueue(gabung);
        if (selesai) ctrl.close();
        return;
      }
      const r = await pembaca.read();
      if (r.done) ctrl.close();
      else ctrl.enqueue(r.value);
    },
    cancel(alasan) {
      return pembaca.cancel(alasan);
    },
  });
  return { kepala: gabung.subarray(0, n), aliran: baru };
}

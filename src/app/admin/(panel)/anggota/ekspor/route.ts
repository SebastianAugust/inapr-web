import { bacaKueriAnggota, STATUS_ANGGOTA_TAMPIL, susunCsv } from "@/lib/admin/aturan";
import { semuaAnggotaUntukEkspor } from "@/lib/admin/data";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { tanggalJakarta } from "@/lib/domain/tanggal";

/** B5 "Ekspor CSV": anggota sesuai pencarian, filter, dan urutan yang sedang tampil. Hanya admin; dicatat di audit. */
export async function GET(request: Request) {
  const admin = await wajibAdmin();
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const k = bacaKueriAnggota(sp);
  const baris = await semuaAnggotaUntukEkspor(k);
  await catatAudit(admin.id, AKSI_AUDIT.anggotaEkspor, null, { jumlah: baris.length, status: k.filter, cari: k.q ?? null });

  const csv = susunCsv(
    ["Nomor anggota", "Nama", "Email", "No. HP", "Institusi", "Area riset", "Tampil di direktori", "Disetujui pada", "Berlaku sampai", "Status"],
    baris.map((b) => [
      b.nomorAnggota,
      b.nama,
      b.email,
      b.telepon,
      b.institusi,
      b.areaRiset.join("; "),
      b.tampilDiDirektori ? "Ya" : "Tidak",
      b.disetujuiPada ? tanggalJakarta(b.disetujuiPada) : "",
      b.berlakuSampai,
      b.status ? STATUS_ANGGOTA_TAMPIL[b.status].label : "",
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="anggota-inapr-${tanggalJakarta(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

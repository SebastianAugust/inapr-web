import { FILTER_INVOICE, JENIS_PEMBAYARAN_TAMPIL, nomorInvoice, STATUS_PEMBAYARAN_TAMPIL, susunCsv } from "@/lib/admin/aturan";
import { semuaPembayaranUntukEkspor } from "@/lib/admin/data";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { pilihan } from "@/lib/publik/parameter";

/** B9 "Ekspor CSV": pembayaran sesuai saringan yang sedang tampil. Hanya admin; dicatat di audit. */
export async function GET(request: Request) {
  const admin = await wajibAdmin();
  const filter = pilihan(new URL(request.url).searchParams.get("filter") ?? undefined, FILTER_INVOICE) ?? "semua";
  const baris = await semuaPembayaranUntukEkspor({ filter });
  await catatAudit(admin.id, AKSI_AUDIT.pembayaranEkspor, null, { jumlah: baris.length, filter });

  const csv = susunCsv(
    ["No. invoice", "Nama", "Email", "Nomor anggota", "Jenis", "Jumlah", "Tanggal", "Status", "Diperiksa pada"],
    baris.map((b) => [
      nomorInvoice(b.id),
      b.nama,
      b.email,
      b.nomorAnggota,
      JENIS_PEMBAYARAN_TAMPIL[b.jenis],
      b.jumlah,
      tanggalJakarta(b.dibuatPada),
      STATUS_PEMBAYARAN_TAMPIL[b.status].label,
      b.diperiksaPada ? tanggalJakarta(b.diperiksaPada) : "",
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pembayaran-inapr-${tanggalJakarta(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

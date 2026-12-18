import { getDb } from "@/db";
import { idDariParam, susunCsv } from "@/lib/admin/aturan";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { LABEL_STATUS_SERTIFIKAT } from "@/lib/sertifikat/aturan";
import { dataKehadiran } from "@/lib/sertifikat/layanan";

/** B3 "Ekspor CSV": semua peserta satu kegiatan beserta kehadiran dan sertifikat. Hanya admin; dicatat di audit. */
export async function GET(request: Request) {
  const admin = await wajibAdmin();
  const id = idDariParam(new URL(request.url).searchParams.get("kegiatan") ?? "");
  const data = id ? await dataKehadiran(getDb(), id) : null;
  if (!data) return new Response("Kegiatan tidak ditemukan.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  await catatAudit(admin.id, AKSI_AUDIT.kehadiranEkspor, `kegiatan:${data.kegiatan.id}`, { jumlah: data.peserta.length });
  const csv = susunCsv(
    ["Nama", "Email", "Institusi", "No. HP", "Status", "Nomor anggota", "Grup Telegram", "Hadir", "Ditandai hadir pada", "Sertifikat", "Kode sertifikat", "Mendaftar pada"],
    data.peserta.map((p) => [
      p.nama,
      p.email,
      p.institusi,
      p.telepon,
      p.anggotaAktif ? "Anggota" : "Umum",
      p.nomorAnggota,
      p.sudahTelegram === null ? "" : p.sudahTelegram ? "Sudah" : "Belum",
      p.hadir ? "Ya" : "Tidak",
      p.hadirPada ? p.hadirPada.toISOString() : "",
      LABEL_STATUS_SERTIFIKAT[p.statusSertifikat],
      p.kodeSertifikat,
      p.dibuatPada.toISOString(),
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kehadiran-kegiatan-${data.kegiatan.id}-${tanggalJakarta(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

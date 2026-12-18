import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/layout";
import { jumlahMenunggu } from "@/lib/admin/data";
import { wajibAdmin, wajibSuperadmin, type AdminMasuk } from "@/lib/auth/penjaga";
import type { KebutuhanPeran } from "@/lib/auth/aturan";
import type { AdminNavId } from "@/lib/navigasi";
import { keluarAdmin } from "../actions";
import { MemuatAdmin } from "@/components/admin/memuat";

/**
 * Panel admin terjaga: memeriksa sesi (dan peran) di server SEBELUM merender apa pun, lalu membungkus isi dengan
 * AdminShell (B1). `isi` adalah fungsi supaya isi halaman hanya dibuat setelah penjaga lolos dan menerima data admin.
 * Bungkus pemanggilnya dengan <Suspense fallback={<MemuatAdmin />}> (membaca cookie = data per permintaan).
 */
export async function PanelAdmin({
  aktif,
  perlu = "admin",
  isi,
}: {
  aktif: AdminNavId;
  perlu?: KebutuhanPeran;
  isi: (admin: AdminMasuk) => ReactNode | Promise<ReactNode>;
}) {
  const admin = perlu === "superadmin" ? await wajibSuperadmin() : await wajibAdmin();
  const [isiHalaman, menunggu] = await Promise.all([isi(admin), jumlahMenunggu()]);
  return (
    <AdminShell
      aktif={aktif}
      pengguna={{ nama: admin.nama, peran: admin.peran }}
      jumlahMenunggu={menunggu}
      aksiKeluar={
        <form action={keluarAdmin}>
          <button type="submit" className="text-[0.875rem] font-semibold text-teks-terang underline decoration-1 underline-offset-4 hover:text-rose-muda">
            Keluar
          </button>
        </form>
      }
    >
      {isiHalaman}
    </AdminShell>
  );
}

/** Kepala halaman admin (B1): eyebrow mono crimson dan judul. */
export function KepalaAdmin({ eyebrow, judul, kanan }: { eyebrow: string; judul: ReactNode; kanan?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="eyebrow text-crimson">{eyebrow}</p>
        <h1 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.02em] text-tinta">{judul}</h1>
      </div>
      {kanan}
    </header>
  );
}

/**
 * SEMENTARA: halaman menu admin yang isinya belum dibuat (tugas panel admin). Tetap dijaga di server, dan mencegah
 * tautan menu (dan prefetch-nya) berujung 404.
 */
export function halamanSegera(aktif: AdminNavId, judul: string) {
  return function HalamanSegera() {
    return (
      <Suspense fallback={<MemuatAdmin />}>
        <PanelAdmin
          aktif={aktif}
          isi={() => (
            <>
              <KepalaAdmin eyebrow={judul} judul={judul} />
              <p className="mt-4 text-teks-sekunder">Halaman ini sedang disiapkan.</p>
            </>
          )}
        />
      </Suspense>
    );
  };
}

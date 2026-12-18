// Nilai tautan dari database bisa berupa URL, path berkas unggahan publik, atau placeholder desain ("[Tautan DOI]").

export type JenisTautan =
  | { jenis: "url"; href: string }
  | { jenis: "berkas"; href: string }
  | { jenis: "placeholder"; teks: string }
  | { jenis: "kosong" };

/** Path berkas publik yang aman disajikan lewat /media (tanpa "..", tanpa garis miring di depan). */
const POLA_BERKAS = /^publik\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:jpe?g|png|webp|pdf)$/;

export function berkasPublikValid(path: string): boolean {
  return POLA_BERKAS.test(path) && !path.split("/").some((s) => s === "." || s === ".." || s.startsWith("."));
}

export function urlMedia(path: string): string | null {
  return berkasPublikValid(path) ? `/media/${path}` : null;
}

export function jenisTautan(nilai: string | null | undefined): JenisTautan {
  const v = nilai?.trim();
  if (!v) return { jenis: "kosong" };
  if (/^https?:\/\/[^\s]+$/i.test(v)) return { jenis: "url", href: v };
  const media = urlMedia(v);
  if (media) return { jenis: "berkas", href: media };
  return { jenis: "placeholder", teks: v };
}

/** Tempat yang aman ditampilkan publik: tautan rapat daring (Zoom, Meet) tidak dibocorkan, cukup "Daring". */
export function tempatPublik(lokasiAtauTautan: string | null | undefined): string | null {
  const v = lokasiAtauTautan?.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v) || /(zoom\.us|meet\.google|teams\.microsoft)/i.test(v)) return "Daring";
  return v;
}

/** Nama platform webinar untuk publik (N4 "[Platform]"): nama layanan dari tautan rapat, tanpa membocorkan tautannya. */
export function platformPublik(lokasiAtauTautan: string | null | undefined): string | null {
  const v = lokasiAtauTautan?.trim();
  if (!v) return null;
  if (/zoom\.us/i.test(v)) return "Zoom";
  if (/meet\.google/i.test(v)) return "Google Meet";
  if (/teams\.(microsoft|live)/i.test(v)) return "Microsoft Teams";
  if (/youtu(\.be|be\.com)/i.test(v)) return "YouTube";
  return tempatPublik(v);
}

// Respons HTTP berkas PDF (kartu anggota, sertifikat): tidak di-cache bersama, nama berkas aman.

export function responsPdf(pdf: Uint8Array, namaBerkas: string, sebaris = false): Response {
  const aman = namaBerkas.replace(/[^A-Za-z0-9._-]/g, "-");
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `${sebaris ? "inline" : "attachment"}; filename="${aman}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

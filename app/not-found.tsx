import Link from "next/link";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1rem",
        padding: "2rem",
        textAlign: "center",
        background: "#f1e9e4",
        color: "#250001",
        fontFamily: "Lato, system-ui, sans-serif",
      }}
    >
      <p style={{ fontSize: "0.9rem", letterSpacing: "0.12em", margin: 0 }}>404</p>
      <h1 style={{ fontSize: "2rem", margin: 0 }}>Halaman tidak ditemukan</h1>
      <p style={{ maxWidth: "32rem", margin: 0 }}>
        Halaman yang Anda cari tidak ada atau sudah dipindahkan.
      </p>
      <Link
        href="/"
        style={{
          marginTop: "0.5rem",
          padding: "0.6rem 1.4rem",
          borderRadius: "999px",
          background: "#250001",
          color: "#f1e9e4",
          textDecoration: "none",
        }}
      >
        Kembali ke beranda
      </Link>
    </main>
  );
}

import { describe, expect, it } from "vitest";
import { tambahHari } from "@/lib/domain/tanggal";
import { formatTanggalKalender } from "@/lib/publik/format";
import { awalBulanJakarta, bacaKueriAnggota, batasStatus, formatUkuran, hariSejak, idDariParam, nomorInvoice, selCsv, susunCsv } from "./aturan";

describe("CSV", () => {
  it("memberi petik pada koma, kutip, dan baris baru", () => {
    expect(selCsv("Universitas [Nama]")).toBe("Universitas [Nama]");
    expect(selCsv("a,b")).toBe('"a,b"');
    expect(selCsv('kata "kutip"')).toBe('"kata ""kutip"""');
    expect(selCsv("baris\nbaru")).toBe('"baris\nbaru"');
    expect(selCsv(null)).toBe("");
    expect(selCsv(100000)).toBe("100000");
  });

  it("menetralkan sel yang bisa dibaca sebagai rumus", () => {
    expect(selCsv("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(selCsv("+62812")).toBe("'+62812");
    expect(selCsv("-1")).toBe("'-1");
    expect(selCsv("@cmd")).toBe("'@cmd");
  });

  it("dokumen ber-BOM dengan CRLF", () => {
    expect(susunCsv(["A", "B"], [["1", "x,y"]])).toBe('﻿A,B\r\n1,"x,y"\r\n');
  });
});

describe("nomor dan parameter", () => {
  it("nomor invoice", () => {
    expect(nomorInvoice(1)).toBe("INV-0001");
    expect(nomorInvoice(12345)).toBe("INV-12345");
  });

  it("id dari segmen URL hanya bilangan bulat positif", () => {
    expect(idDariParam("12")).toBe(12);
    for (const salah of ["0", "01", "-1", "1e3", "1.5", "abc", "", "99999999999"]) expect(idDariParam(salah)).toBeNull();
  });

  it("kueri anggota: nilai rusak jatuh ke bawaan, arah bawaan per kolom", () => {
    expect(bacaKueriAnggota({})).toMatchObject({ filter: "semua", urut: "nomor", arah: "turun", urutUrl: undefined });
    expect(bacaKueriAnggota({ status: "xx", urut: "sandi", arah: "acak" })).toMatchObject({ filter: "semua", urut: "nomor", arah: "turun" });
    expect(bacaKueriAnggota({ status: "kedaluwarsa", urut: "nama", q: "  Anindya  " })).toMatchObject({
      filter: "kedaluwarsa",
      urut: "nama",
      arah: "naik",
      q: "Anindya",
    });
  });
});

describe("tanggal dan ukuran", () => {
  it("batas status mengikuti kalender WIB", () => {
    // 31 Des 2026 18.00 UTC = 1 Jan 2027 WIB.
    expect(batasStatus(new Date("2026-12-31T18:00:00Z"), 30)).toEqual({ hariIni: "2027-01-01", batasSegera: "2027-01-31" });
    expect(tambahHari("2028-02-28", 1)).toBe("2028-02-29");
    expect(tambahHari("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("awal bulan dan selisih hari menurut WIB", () => {
    expect(awalBulanJakarta(new Date("2026-12-31T18:00:00Z")).toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(hariSejak(new Date("2026-12-10T03:00:00Z"), new Date("2026-12-13T16:59:00Z"))).toBe(3);
    expect(hariSejak(new Date("2026-12-13T03:00:00Z"), new Date("2026-12-10T03:00:00Z"))).toBe(0);
  });

  it("format ukuran dan tanggal kalender", () => {
    expect(formatUkuran(1.2 * 1024 * 1024)).toBe("1,2 MB");
    expect(formatUkuran(320 * 1024)).toBe("320 KB");
    expect(formatUkuran(10)).toBe("1 KB");
    expect(formatTanggalKalender("2027-12-10")).toBe("10 Desember 2027");
    expect(formatTanggalKalender("2027-08-01", true)).toBe("1 Agu 2027");
  });
});

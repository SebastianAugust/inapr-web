import { describe, expect, it } from "vitest";
import { PULAU, PETA_LEBAR, PETA_TINGGI } from "./data";
import { pusatPulau } from "./pusat";

describe("pusatPulau", () => {
  it("memakai pusat kotak pembatas poligon terbesar", () => {
    expect(pusatPulau("M0 0L10 0L10 10L0 10ZM100 100L102 100L102 102Z")).toEqual({ x: 5, y: 5 });
  });

  it("tanpa poligon mengembalikan 0,0", () => {
    expect(pusatPulau("")).toEqual({ x: 0, y: 0 });
  });

  it("setiap pulau di data peta punya pusat di dalam bidang gambar", () => {
    for (const p of PULAU) {
      const { x, y } = pusatPulau(p.d);
      expect(x, p.id).toBeGreaterThan(0);
      expect(x, p.id).toBeLessThan(PETA_LEBAR);
      expect(y, p.id).toBeGreaterThan(0);
      expect(y, p.id).toBeLessThan(PETA_TINGGI);
    }
  });
});

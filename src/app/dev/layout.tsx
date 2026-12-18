import type { Metadata } from "next";
import { hanyaDev } from "./hanya-dev";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Halaman /dev hanya untuk pengembangan. Setiap page juga memanggil hanyaDev() sendiri. */
export default function LayoutDev({ children }: LayoutProps<"/dev">) {
  hanyaDev();
  return children;
}

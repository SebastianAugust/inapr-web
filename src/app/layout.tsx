import type { Metadata } from "next";
import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import { getSiteUrl } from "@/lib/env";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  // URL kanonik dan Open Graph dibentuk dari SITE_URL (dibaca saat build/start).
  metadataBase: new URL(getSiteUrl()),
  title: { default: "INAPR", template: "%s · INAPR" },
  description: "Indonesian Association for Pattern Recognition",
  openGraph: { siteName: "INAPR", locale: "id_ID", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${spaceGrotesk.variable} ${ibmPlexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

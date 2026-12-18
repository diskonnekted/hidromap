import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flood Intelligence Platform — Banjarnegara",
  description:
    "WebGIS 3D pemantauan risiko banjir, luapan sungai, dan genangan Kabupaten Banjarnegara, Jawa Tengah.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body className="bg-slate-900 text-slate-100">{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SaaS Manajemen Sekolah Multi-Tenant",
  description:
    "Panel operasional, keuangan SPP, absensi, nilai, dan laporan WhatsApp wali murid untuk sekolah swasta dan yayasan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="min-h-screen bg-canvas font-sans text-text-primary antialiased">
        {children}
      </body>
    </html>
  );
}

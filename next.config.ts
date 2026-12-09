import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Konfigurasi Next.js App Router untuk SaaS Manajemen Sekolah Multi-Tenant */
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;

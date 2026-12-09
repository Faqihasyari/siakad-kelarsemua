# SIAKAD Multi-Tenant — SaaS Manajemen Sekolah (MVP)

Aplikasi web SaaS multi-tenant untuk operasional sekolah swasta, pesantren, dan yayasan: **Super Admin**, **Admin Tata Usaha**, **Bendahara**, serta **Guru Wali Kelas**.

Seluruh integrasi berbayar (**Payment Gateway** & **WhatsApp Gateway**) berjalan aman dalam **mode Sandbox / Mock (biaya Rp 0)** sebagai default dan dapat dialihkan ke mode Production lewat konfigurasi Environment Variables (lihat [docs/GO_LIVE.md](docs/GO_LIVE.md)).

---

## 1. Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack) + React 19 + TypeScript (Strict)
- **Styling & UI:** Tailwind CSS v4 + komponen bergaya shadcn/ui (`components/ui/`) + Lucide Icons
- **Database & ORM:** PostgreSQL (Supabase) + Prisma ORM (`db.forTenant(schoolId)` Client Extension)
- **Autentikasi:** Supabase Auth SSR (Email/Password & **Google OAuth Strict Invite-Only**)
- **Validasi & Utilitas:** Zod, ExcelJS (import `.xlsx`/`.csv` & ekspor laporan keuangan/akademik)
- **Pengujian:** Node.js Test Runner (`tsx --test`) untuk Unit Test & Integration Test Supabase

---

## 2. Ringkasan Fitur per Peran

| Peran | Rute | Fitur Utama |
|---|---|---|
| **Super Admin** | `/super-admin` | Onboarding sekolah baru + akun `school_admin` atomik, kelola status langganan (`trial`/`active`/`suspended`/`expired`), kuota siswa (`max_students`), saklar *Feature Flags*, dan `audit_logs`. |
| **Admin TU** | `/tu` | CRUD Tahun Ajaran (1 aktif), Kelas & Wali Kelas, Mata Pelajaran, Staf/Guru (Supabase Auth), Data Siswa (normalisasi WA `628...` & batas kuota), Kenaikan Kelas Massal, dan **Import Siswa via Excel (`.xlsx`) / CSV**. |
| **Bendahara** | `/bendahara` | Dashboard KPI & tren, CRUD Jenis Biaya, Generate Tagihan Massal idempoten, Catat Pembayaran Tunai/Transfer atomik (`UNPAID` -> `PARTIAL` -> `PAID`), penguncian tagihan `VOID`, Kuitansi siap cetak, Ekspor `.xlsx`/`.csv`, **Payment Gateway Sandbox** (`/bendahara/pembayaran/simulasi/[externalId]`), dan Webhook HMAC-SHA256 idempoten (`/api/webhooks/payment`). |
| **Guru Wali Kelas** | `/guru` | Antarmuka *mobile-first*: Absensi cepat `H \| S \| I \| A`, Input Nilai `0–100`, **Statistik & Rangkuman Perkembangan Per Siswa** (otomatis *rule-based* Rp 0: `Unggul` / `Tuntas` / `Perlu Dikembangkan`), Rekap & Ekspor `.xlsx`/`.csv`, kirim laporan WA satuan/massal via **WA Gateway Sandbox** maupun *fallback* gratis `wa.me` (masking nomor & deteksi duplikat), serta tab **Log WA** (`link_generated` -> `manual_sent`). |

---

## 3. Struktur Folder Proyek

```text
├── app/
│   ├── (auth)/             # Halaman login split-screen & Server Actions auth
│   ├── auth/callback/      # Handler callback Google OAuth (Strict Invite-Only)
│   ├── (super-admin)/      # Panel Super Admin lintas tenant
│   ├── (school)/           # Panel operasional sekolah (tu, bendahara, guru, langganan-terblokir)
│   └── api/                # Health check (/api/health), ekspor Excel/CSV, & webhook payment
├── components/             # Komponen UI bersama (ui/, SandboxBanner, RoleShell)
├── lib/
│   ├── auth/               # Guard sesi server, RBAC, resolver Google OAuth
│   ├── db/                 # Klien Prisma + extension isolasi tenant & transaksi atomik
│   ├── finance/            # Layanan keuangan, state machine pembayaran, ekspor laporan
│   ├── integrations/       # Adapter sandbox/production Payment Gateway & WhatsApp Gateway
│   ├── super-admin/        # Layanan onboarding tenant & feature flags
│   ├── teacher/            # Layanan absensi, nilai, statistik perkembangan siswa, ekspor
│   ├── tu/                 # Parser/validator import Excel/CSV & master data TU
│   └── env.ts              # Validasi environment terpusat (Zod)
├── prisma/
│   ├── migrations/         # Migrasi SQL Prisma + constraint manual & RLS deny-all
│   ├── schema.prisma       # Skema database multi-tenant
│   └── seed.ts             # Data demo & akun uji coba seluruh peran
├── docs/GO_LIVE.md         # Checklist peralihan Sandbox -> Production
└── proxy.ts                # Next.js 16 middleware proxy sesi & RBAC rute
```

---

## 4. Setup Lokal

### Prasyarat
- Node.js `>= 20` & npm
- Proyek **Supabase** (PostgreSQL + Supabase Auth)

### Langkah Instalasi
1. **Pasang dependensi:**
   ```bash
   npm install
   ```
2. **Konfigurasi Environment Variables:**
   Salin `.env.example` menjadi `.env` (atau `.env.local`), lalu isi kredensial Supabase:
   ```bash
   cp .env.example .env
   ```
   *(Jika mengaktifkan Login dengan Google, isi Google Client ID & Secret di **Supabase Dashboard -> Authentication -> Providers -> Google** dan daftarkan Redirect URL `http://localhost:3000/auth/callback`.)*
3. **Generate Prisma Client, jalankan migrasi & seed demo:**
   ```bash
   npx prisma generate
   npx prisma migrate dev
   npm run db:seed
   ```
4. **Jalankan server lokal:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000/login` atau cek status server & DB di `http://localhost:3000/api/health`.

### Akun Demo Hasil Seed (`prisma/seed.ts`)
Kata sandi default seluruh akun demo (kecuali diubah lewat `SEED_DEMO_PASSWORD`): **`DemoSekolah2026!`**

| Peran | Email Login | Rute Utama |
|---|---|---|
| `super_admin` | `superadmin@sekolah-demo.id` | `/super-admin` |
| `school_admin` (Admin TU) | `tu@smp-harapan.demo.id` | `/tu` |
| `treasurer` (Bendahara) | `bendahara@smp-harapan.demo.id` | `/bendahara` |
| `teacher` (Guru Wali 7A) | `guru7a@smp-harapan.demo.id` | `/guru` |

---

## 5. Menjalankan Pengujian & Build

```bash
npm test          # Jalankan seluruh unit test & integration test Supabase
npm run typecheck # Validasi TypeScript (tsc --noEmit)
npm run lint      # Validasi ESLint + aturan isolasi tenant (no-restricted-imports)
npm run build     # prisma generate && next build
```

---

## 6. Deploy ke Vercel (Mode Sandbox / Demo)

1. Push repositori ke GitHub (pastikan `.env` dan `.env.local` tidak ikut ter-commit).
2. Impor proyek di **Vercel** (`Build Command`: `npm run build`).
3. Isi Environment Variables di dashboard Vercel sesuai [.env.example](.env.example) (`APP_ENV=staging`, `PAYMENT_GATEWAY_MODE=sandbox`, `WA_GATEWAY_MODE=sandbox`, dan `DATABASE_URL` menggunakan Transaction Pooler port `6543`).
4. Verifikasi deployment via `GET /api/health`. Untuk panduan beralih ke production, baca [docs/GO_LIVE.md](docs/GO_LIVE.md).

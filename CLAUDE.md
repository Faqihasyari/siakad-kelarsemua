# CLAUDE.md — Aturan Main, Arsitektur & Keamanan

> File ini dibaca otomatis di setiap sesi. Dokumen rujukan: `docs/PRD.md` (apa yang dibuat), `docs/DATABASE.md` (skema), `docs/TASKS.md` (urutan kerja). `docs/DESIGN_SYSTEM.md` akan ditambahkan pemilik proyek kemudian.

## 1. Konteks Proyek

Platform **SaaS Manajemen Sekolah Multi-Tenant** untuk sekolah swasta dan yayasan. Satu codebase dan satu database melayani banyak sekolah (tenant) sekaligus dengan isolasi data yang ketat.

Fokus MVP: Master Data Akademik, Keuangan/SPP, Absensi, Nilai sederhana, dan pelaporan ke WhatsApp wali murid. Semua integrasi pihak ketiga berjalan di **mode sandbox** (biaya Rp 0) sampai ada sekolah yang berlangganan.

## 2. Tech Stack

| Lapisan | Teknologi |
|---|---|
| Framework & bahasa | Next.js (App Router) + TypeScript (`strict: true`) |
| UI & styling | Tailwind CSS + shadcn/ui (komponen modular; panduan visual di `docs/DESIGN_SYSTEM.md` menyusul) |
| Database | Supabase (PostgreSQL) |
| Autentikasi | Supabase Auth (sesi/JWT) dengan klaim `user_id`, `role`, `school_id` |
| ORM | Prisma ORM |
| Validasi | Zod (semua input server action / route handler dan env) |
| Integrasi eksternal | Lapisan adapter: Payment Gateway & WA Gateway (provider `mock` untuk sandbox) |

### 2.1 Keputusan Arsitektur (konfirmasi pemilik proyek diperlukan bila ingin diubah)

1. **Supabase Auth memegang kredensial.** Tabel `users` aplikasi adalah profil yang tertaut lewat `auth_user_id`. Tidak ada `password_hash` di tabel aplikasi. `role` dan `school_id` disimpan di `app_metadata` (hanya bisa diubah dari server) dan disalin ke tabel `users`.
2. **Prisma terhubung sebagai role database langsung sehingga melewati RLS.** Karena itu isolasi tenant ditegakkan di **lapisan aplikasi** (lihat 3.1). Untuk pertahanan berlapis, aktifkan RLS pada semua tabel dengan kebijakan *deny-all* untuk role `anon` dan `authenticated`, supaya Supabase Data API/PostgREST tidak bisa dipakai menembus isolasi. Data hanya diakses lewat server Next.js + Prisma.
3. **Verifikasi sesi di server** memakai `supabase.auth.getUser()`, bukan hanya membaca cookie/JWT mentah.

## 3. Aturan Keamanan Keras (WAJIB DIPATUHI)

### 3.1 Isolasi multi-tenant mutlak
- Setiap query `SELECT`, `INSERT`, `UPDATE`, `DELETE` pada tabel operasional **wajib** memakai `school_id` yang diambil dari **sesi server terverifikasi**. Jangan pernah dari body, query string, header, atau parameter URL.
- Semua akses data lewat helper tenant (`lib/tenant.ts`): `getTenantContext()` mengembalikan `{ userId, role, schoolId }`, dan `db.forTenant(schoolId)` adalah Prisma Client Extension yang menyuntikkan filter `schoolId` otomatis pada semua operasi baca/ubah/hapus dan mengisi `schoolId` saat create.
- **Dilarang** memakai `prisma` mentah di luar `lib/db/` dan modul `super-admin/`. Aturan lint (`no-restricted-imports`) harus menegakkan ini.
- Operasi berdasarkan `id` dari client (mis. `/siswa/[id]`) wajib berupa `findFirst({ where: { id, schoolId } })` atau `updateMany/deleteMany` dengan `schoolId`. Jangan pakai `findUnique({ where: { id } })` saja.
- Relasi antar tabel operasional memakai **composite FK `(school_id, id)`** sehingga record Sekolah A tidak mungkin menunjuk record Sekolah B (lihat `docs/DATABASE.md`).
- Raw SQL (`$queryRaw`) dilarang untuk tabel operasional kecuali ada filter `school_id` dan disetujui eksplisit.

### 3.2 Pengecualian Super Admin
Hanya `super_admin` (`users.school_id = NULL`) yang boleh mengakses data lintas sekolah, dan **seluruh aksesnya melalui middleware dan modul khusus** (`app/(super-admin)/` + `lib/super-admin/`). Setiap aksi tulis oleh Super Admin dicatat ke log audit.

### 3.3 Validasi status langganan
Setiap request dari akun sekolah wajib memeriksa `schools.subscription_status`. Jika `suspended` atau `expired`, blokir akses operasional dan arahkan ke halaman pemberitahuan langganan. Status `trial` dan `active` diizinkan. Pemeriksaan juga berlaku untuk server action, route handler, dan webhook yang memakai konteks sekolah.

### 3.4 Kontrol fitur (feature flags)
Dilarang membuat branch atau salinan kode khusus satu sekolah. Fitur opsional dikontrol lewat `schools.feature_flags` (JSONB) dan dibaca lewat helper `isFeatureEnabled(schoolId, flag)`. Pengecekan flag dilakukan **di server**, bukan hanya menyembunyikan tombol di UI.

### 3.5 Integritas transaksi keuangan
Pencatatan pembayaran dan perubahan status `invoices` wajib dalam **satu `prisma.$transaction`**: insert `payments`, update `invoices.paid_amount` dan `status`, dengan penguncian baris atau pengecekan kondisi agar tidak terjadi *double payment*. Nilai uang disimpan sebagai integer rupiah (tanpa desimal). Webhook payment gateway harus **idempoten**.

### 3.6 Mode integrasi pihak ketiga: sandbox dulu (WAJIB)
- Payment Gateway (Midtrans/Xendit/Mayar) dan WA Gateway **hanya diakses lewat adapter** (`lib/integrations/payment/*`, `lib/integrations/whatsapp/*`). Kode fitur tidak boleh memanggil SDK/HTTP provider secara langsung.
- Provider default adalah `mock`. Mode default adalah `sandbox`. Jika variabel env hilang atau tidak valid, sistem **gagal aman ke sandbox/mock**, bukan ke production.
- Mode `production` hanya sah jika `NODE_ENV=production` **dan** `*_MODE=production` **dan** kredensial production terisi. Kombinasi lain ditolak saat startup (validasi Zod di `lib/env.ts`).
- Kredensial sandbox dan production dipisah dengan prefix berbeda di `.env` (lihat bagian 5). Dilarang hardcode key atau meng-commit `.env`.
- UI wajib menampilkan **banner "SANDBOX"** jika ada integrasi yang berjalan di mode sandbox/mock, dan setiap record `wa_logs` / `payment_transactions` menyimpan kolom `mode`.
- Webhook: verifikasi signature, cari transaksi lewat ID internal, **ambil `school_id` dari record transaksi di database, bukan dari payload webhook**.

### 3.7 Privasi data siswa
Nilai, absensi, dan nomor WA wali murid adalah data pribadi (sebagian milik anak di bawah umur). Jangan log isi pesan lengkap ke console/log aplikasi. `wa_logs` menyimpan isi pesan hanya di database tenant. Jangan menaruh data siswa di URL (gunakan ID). Nomor telepon dimasking pada tampilan log (`6281****1234`).

## 4. Standar Kode

- TypeScript strict, tanpa `any` kecuali dikomentari alasannya.
- Server Components secara default; Client Component hanya bila perlu interaktivitas.
- Mutasi lewat Server Actions atau Route Handlers; **setiap** handler memanggil `getTenantContext()` lalu `requireRole([...])` sebagai baris pertama.
- Validasi input dengan Zod sebelum menyentuh database. Jangan percaya `school_id`, `role`, atau `recorded_by` dari client.
- Penamaan: tabel/kolom DB `snake_case` (dipetakan dengan `@map`/`@@map` di Prisma); variabel TS `camelCase`; komponen `PascalCase`.
- Struktur folder yang diusulkan:
  ```
  app/(auth)/            login, logout
  app/(super-admin)/     panel Super Admin
  app/(school)/          panel sekolah (TU, bendahara, guru)
  app/api/webhooks/      webhook payment & WA (verifikasi signature)
  lib/db/                prisma client + extension tenant
  lib/auth/              sesi, RBAC, guard langganan
  lib/integrations/      payment/ & whatsapp/ (interface, mock, provider)
  lib/env.ts             validasi env (Zod)
  prisma/schema.prisma   prisma/seed.ts
  ```
- Bahasa UI: Bahasa Indonesia. Mata uang `Rp` format `id-ID`. Zona waktu `Asia/Jakarta` untuk tanggal absensi dan tagihan.
- Gunakan komponen shadcn/ui dari satu folder (`components/ui/`); jangan hardcode warna/ukuran yang akan diatur di `DESIGN_SYSTEM.md`.
- Tulis test untuk: helper tenant, guard langganan, transaksi pembayaran, normalisasi nomor WA, dan pengujian lintas-tenant.

## 5. Konfigurasi Environment

File `.env.example` wajib dibuat dan di-commit (tanpa nilai rahasia). `.env`, `.env.local` masuk `.gitignore`.

```bash
# --- App ---
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_ENV=development            # development | staging | production

# --- Supabase & Database ---
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # server only, jangan pernah ke client
DATABASE_URL=                  # pooled (Prisma runtime)
DIRECT_URL=                    # direct (Prisma migrate)

# --- Payment Gateway ---
PAYMENT_GATEWAY_MODE=sandbox   # sandbox | production
PAYMENT_PROVIDER=mock          # mock | midtrans | xendit | mayar
# sandbox
PAYMENT_SANDBOX_API_KEY=
PAYMENT_SANDBOX_WEBHOOK_SECRET=
# production (kosong selama MVP)
PAYMENT_PROD_API_KEY=
PAYMENT_PROD_WEBHOOK_SECRET=

# --- WhatsApp Gateway ---
WA_GATEWAY_MODE=sandbox        # sandbox | production
WA_PROVIDER=mock               # mock | <provider pilihan, mis. fonnte/wablas>
# sandbox
WA_SANDBOX_API_TOKEN=
# production (kosong selama MVP)
WA_PROD_API_TOKEN=
WA_SEND_DELAY_MS=1500          # jeda antar pesan massal
```

Aturan: kode hanya membaca env lewat `lib/env.ts` (objek bertipe, tervalidasi). Beralih ke production = ubah `*_MODE` dan `*_PROVIDER` serta isi kredensial `*_PROD_*`, **tanpa perubahan kode**.

## 6. Protokol Kerja AI Agent

1. **Jangan menulis kode aplikasi** sebelum pemilik proyek menyetujui keempat file dokumentasi ini.
2. Kerjakan **hanya 1 sub-tugas** dari `docs/TASKS.md` per sesi (ID seperti `1.4`, `4.6`) agar perubahan mudah ditinjau.
3. Jangan menambah fitur di luar `docs/PRD.md` tanpa persetujuan eksplisit. Jika ada konflik antar dokumen, hentikan dan tanyakan.
4. Setelah selesai: centang tugas di `docs/TASKS.md`, lalu jelaskan file apa saja yang dibuat/diubah, cara mengujinya, dan apa yang belum dikerjakan.
5. Perubahan skema hanya lewat migrasi Prisma dan harus memperbarui `docs/DATABASE.md` dalam commit yang sama.
6. Sebelum menutup tugas yang menyentuh data: pastikan ada pengujian bahwa user Sekolah A tidak bisa membaca/mengubah data Sekolah B.
7. Jika ragu soal keamanan atau tenant, pilih opsi yang lebih ketat dan tanyakan.

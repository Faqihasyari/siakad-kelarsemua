# TASKS — Roadmap & Checklist Eksekusi

Aturan: kerjakan **1 sub-tugas per sesi** (ID seperti `1.4`). Setiap fase harus lulus pengujian sebelum lanjut. Setelah selesai, centang `[x]` dan jelaskan file yang berubah.

> Status: **menunggu persetujuan pemilik proyek atas CLAUDE.md, PRD.md, DATABASE.md, TASKS.md.** Jangan mulai Fase 1 sebelum disetujui.

---

## Fase 1: Fondasi, Autentikasi, Multi-Tenancy & Lapisan Integrasi

- [x] **1.1** Inisialisasi proyek Next.js (App Router) + TypeScript strict + Tailwind + shadcn/ui + ESLint/Prettier; buat struktur folder (`CLAUDE.md` bagian 4); tambahkan aturan lint pembatasan import `prisma` mentah.
- [x] **1.2** Buat `lib/env.ts` (validasi Zod) dan `.env.example` lengkap (Supabase, `PAYMENT_*`, `WA_*` dengan pemisahan sandbox/production). Aturan: default aman ke sandbox/mock; tolak mode production jika kredensial kosong atau `APP_ENV` bukan production.
- [x] **1.3** Konfigurasi koneksi Supabase + Prisma (`DATABASE_URL`, `DIRECT_URL`) dan tulis `schema.prisma` sesuai `docs/DATABASE.md` (semua tabel, enum, composite FK, indeks).
- [x] **1.4** Migrasi awal + SQL manual: partial unique `academic_years`, CHECK constraint, RLS deny-all untuk `anon`/`authenticated`.
- [x] **1.5** Autentikasi Supabase Auth (Login, Logout) dengan `role` dan `school_id` di `app_metadata`; tautan ke tabel `users` lewat `auth_user_id`; verifikasi sesi di server dengan `getUser()`.
- [x] **1.6** Middleware RBAC (`super_admin`, `school_admin`, `treasurer`, `teacher`) + helper `requireRole()`.
- [x] **1.7** Helper isolasi tenant: `getTenantContext()` dan Prisma extension `db.forTenant(schoolId)` (auto-filter & auto-isi `schoolId`), plus guard `subscription_status` (halaman pemberitahuan langganan untuk `suspended`/`expired`) dan `isFeatureEnabled()`.
- [x] **1.8** Lapisan adapter integrasi: interface `PaymentGateway` dan `WhatsAppGateway`, implementasi **`mock`** untuk keduanya, factory yang memilih provider dari `lib/env.ts`, dan komponen **banner SANDBOX**.
- [x] **1.9** Utilitas `normalizeWaNumber()` (`08…`/`+62…`/`62…` → `62…`, validasi panjang) dan `buildWaMeLink(number, message)`, lengkap dengan unit test.
- [x] **1.10** Seeder: `super_admin` awal, sekolah contoh (trial) + user tiap role, tahun ajaran, kelas, siswa (dengan `parent_wa_number`), mapel; dan sekolah kedua untuk uji isolasi.
- [x] **1.11** Unit test helper tenant, guard langganan, dan RBAC (termasuk uji bahwa `school_id` dari input client diabaikan).

## Fase 2: Panel Super Admin

- [x] **2.1** Middleware & layout khusus Super Admin; halaman daftar sekolah (jumlah siswa, status langganan).
- [x] **2.2** Form tambah/edit sekolah + pembuatan akun `school_admin` pertama (via Supabase Auth Admin API) + pengaturan `max_students`.
- [x] **2.3** Toggle `subscription_status` dan pengaturan `feature_flags` per sekolah (termasuk `whatsapp_notification` dan `online_payment_gateway`), tervalidasi Zod.
- [x] **2.4** Catat aksi Super Admin ke `audit_logs`; tampilkan riwayat sederhana per sekolah.

## Fase 3: Master Data Akademik (TU)

- [x] **3.1** CRUD Tahun Ajaran (satu aktif) dan Kelas (wali kelas).
- [x] **3.2** CRUD akun Staf/Guru dalam lingkup sekolah aktif (undang via Supabase Auth, role dibatasi `teacher`/`treasurer`/`school_admin`).
- [x] **3.3** CRUD Mata Pelajaran (`subjects`).
- [x] **3.4** CRUD Data Siswa (pencarian, filter per kelas, field `parent_wa_number` dengan normalisasi & validasi, penegakan kuota `max_students`).
- [x] **3.5** Import Data Siswa CSV/Excel (template unduhan termasuk kolom `parent_wa_number`, validasi per baris, laporan error, import atomik, cek kuota).
- [x] **3.6** Kenaikan Kelas Massal antar tahun ajaran (pratinjau sebelum eksekusi, dalam satu transaksi).

## Fase 4: Keuangan & Tagihan SPP (Bendahara)

- [x] **4.1** CRUD Jenis Tagihan (`fee_types`).
- [x] **4.2** Generate Tagihan massal (1 kelas atau seluruh siswa aktif, per bulan) dengan penomoran invoice dan pencegahan duplikat.
- [x] **4.3** Daftar Tagihan dengan filter (Kelas, Bulan, Status Lunas/Tunggakan).
- [x] **4.4** Aksi **Catat Pembayaran** manual dalam `prisma.$transaction` (insert `payments`, update `paid_amount` & `status`, cegah overpayment/double submit) + uji konkurensi dasar.
- [x] **4.5** Kuitansi Pembayaran siap cetak/PDF.
- [x] **4.6** Ringkasan Laporan Pemasukan & Tunggakan.
- [x] **4.7** **Payment Gateway Sandbox:** aksi "Buat Link Bayar" (cek flag `online_payment_gateway`), simpan `payment_transactions`, dan halaman simulasi mock (Bayar Berhasil / Gagal / Kedaluwarsa).
- [x] **4.8** Webhook `/api/webhooks/payment/[provider]`: verifikasi signature, ambil `school_id` dari record transaksi, validasi status langganan, **idempoten**, dan proses sukses dalam satu transaksi (insert `payments` bersumber `gateway` + update invoice). Sertakan test pengulangan webhook.

## Fase 5: Absensi Digital (Guru)

- [x] **5.1** Halaman input absensi harian per kelas, mobile-first (default Hadir, ubah yang tidak hadir, catatan singkat; guru terbatas pada kelas wali).
- [x] **5.2** Halaman Rekap Kehadiran bulanan per kelas/siswa dan ekspor CSV/Excel.

## Fase 6: Nilai Siswa & Teruskan ke WhatsApp Wali Murid

- [x] **6.1** Input Nilai per kelas (pilih mapel, jenis penilaian `assignment`/`quiz`/`exam`, judul, tanggal, semester; tabel isian nilai seluruh siswa; mobile-friendly; validasi `0 ≤ score ≤ max_score`).
- [x] **6.2** Rekap Nilai per siswa dan per kelas + ekspor CSV/Excel.
- [x] **6.3** Layanan pesan WA: template laporan **absensi** dan **nilai** (Bahasa Indonesia), pembuat pesan dengan pratinjau & edit, serta penyimpan `wa_logs`.
- [x] **6.4** Kirim **Laporan Absensi** ke WA wali dari halaman absensi (pilih siswa; default yang tidak hadir; lewati nomor tidak valid; peringatan duplikat; pengiriman massal berurutan dengan jeda `WA_SEND_DELAY_MS`) lewat WA Gateway adapter **mode sandbox/mock** (cek flag `whatsapp_notification`).
- [x] **6.5** Kirim **Laporan Nilai** ke WA wali dari halaman nilai (filter mapel/semester/rentang tanggal) lewat jalur yang sama.
- [x] **6.6** **Fallback `wa.me`:** tombol "Buka WhatsApp" dengan pesan otomatis (tersedia walau flag WA mati), log `link_generated`, dan aksi "Tandai terkirim" (`manual_sent`).
- [x] **6.7** Halaman **Log WA** (filter tanggal/jenis/status/mode, nomor dimasking, hak akses sesuai matriks PRD).

## Fase 7: Finalisasi MVP & Kesiapan Production

- [x] **7.1** Pengujian keamanan lintas-tenant otomatis: user Sekolah A tidak bisa membaca/mengubah/menghapus ID milik Sekolah B di **semua** modul (siswa, tagihan, pembayaran, absensi, nilai, `wa_logs`, `payment_transactions`, webhook). Sertakan uji akses `teacher` ke kelas yang bukan walinya.
- [x] **7.2** Pengujian sekolah `suspended`/`expired` terblokir di semua rute, termasuk server action, kirim WA, dan webhook.
- [x] **7.3** Dokumen & checklist **peralihan sandbox → production** (`docs/GO_LIVE.md`): daftar env yang diubah, pemilihan provider, uji coba kecil, rollback. Verifikasi bahwa startup menolak konfigurasi production yang tidak lengkap.
- [x] **7.4** Audit akhir: tidak ada kredensial di repo, tidak ada log berisi isi pesan/nomor penuh, banner sandbox muncul di semua layar terkait.
- [x] **7.5** Persiapan integrasi tampilan akhir setelah `docs/DESIGN_SYSTEM.md` selesai dibuat.

---

## Catatan Perubahan terhadap Blueprint Awal

- Menambah **Fase 6** (Nilai & WA) dan menjadikan finalisasi **Fase 7**; Fase 5 sekarang hanya Absensi.
- Menambah `1.2`, `1.8`, `1.9`, `4.7`, `4.8` untuk mode sandbox/mock dan adapter integrasi.
- Mata pelajaran (`3.3`) ditambahkan karena dibutuhkan oleh modul Nilai.

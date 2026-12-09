# SWIMLANE_FLOWS.md — Dokumentasi Alur Sistem (Swimlane)

Dokumen ini merangkum **7 alur utama** sistem **SaaS Manajemen Sekolah Multi-Tenant** berdasarkan implementasi aktual pada `app/`, `lib/`, `proxy.ts`, dan `prisma/schema.prisma`. Seluruh tabel disusun agar siap dikonversi langsung menjadi diagram swimlane visual.

---

## Alur 1: Autentikasi, RBAC & Guard Status Langganan

**Tujuan Singkat:** Memverifikasi identitas pengguna melalui Supabase Auth di server, menautkan `school_id` dari database, memblokir sekolah berstatus `suspended`/`expired`, dan mengarahkan pengguna ke panel sesuai perannya.

**Daftar Swimlane:**
1. `Pengguna`
2. `Frontend UI (/login)`
3. `Proxy & Auth Server`
4. `Database (Supabase & Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 1.1 | Pengguna | Start | Masukkan email, kata sandi, dan klik Masuk | 1.2 |
| 1.2 | Frontend UI (/login) | Process | Kirim FormData ke Server Action `loginAction` | 1.3 |
| 1.3 | Proxy & Auth Server | Decision | Validasi Zod email dan sandi >= 6 karakter? | Ya -> 1.4 \| Tidak -> 1.13 |
| 1.4 | Proxy & Auth Server | Process | Autentikasi via `signInWithPassword` dan `getUser` | 1.5 |
| 1.5 | Proxy & Auth Server | Decision | Kredensial benar dan user auth terverifikasi? | Ya -> 1.6 \| Tidak -> 1.13 |
| 1.6 | Database (Supabase & Prisma) | Database | Ambil profil `users` berdasarkan `auth_user_id` | 1.7 |
| 1.7 | Proxy & Auth Server | Decision | Profil ditemukan dan `is_active` bernilai true? | Ya -> 1.8 \| Tidak -> 1.12 |
| 1.8 | Proxy & Auth Server | Decision | Role pengguna adalah `super_admin` (`school_id = NULL`)? | Ya -> 1.11 \| Tidak -> 1.9 |
| 1.9 | Database (Supabase & Prisma) | Database | Ambil `subscription_status` sekolah dari `school_id` profil | 1.10 |
| 1.10 | Proxy & Auth Server | Decision | Status langganan sekolah `trial` atau `active`? | Ya -> 1.11 \| Tidak -> 1.14 |
| 1.11 | Frontend UI (/login) | End | Redirect ke beranda sesuai role pengguna | - |
| 1.12 | Proxy & Auth Server | Process | Panggil `signOut` untuk membersihkan sesi tidak aktif | 1.13 |
| 1.13 | Frontend UI (/login) | End | Tampilkan pesan error autentikasi pada formulir | - |
| 1.14 | Frontend UI (/login) | End | Redirect paksa ke halaman `/langganan-terblokir` | - |

**Catatan Edge Case / Keamanan:**
- `proxy.ts` dan `getTenantContext()` selalu memverifikasi sesi lewat `supabase.auth.getUser()`, tidak pernah mempercayai JWT/cookie mentah atau input `school_id` dari client.
- Setiap halaman terproteksi memanggil `requirePageRole([...])`, sedangkan setiap Server Action dan Route Handler terproteksi memanggil `requireRole([...])` atau `requireSchoolRole([...])` pada baris pertama.
- Jika status langganan sekolah diubah menjadi `suspended` atau `expired`, `resolveTenantContext()` melempar `SubscriptionBlockedError` sehingga pengguna langsung terblokir ke `/langganan-terblokir`.

---

## Alur 2: Super Admin — Onboarding Sekolah, Status Langganan & Feature Flags

**Tujuan Singkat:** Mengelola tenant sekolah lintas platform oleh `super_admin`: mendaftarkan sekolah baru beserta akun `school_admin` pertama secara atomik (dengan rollback Auth) serta mengatur status langganan, kuota, dan *feature flags* dengan pencatatan `audit_logs`.

**Daftar Swimlane:**
1. `Super Admin`
2. `Frontend UI (/super-admin)`
3. `Server Action Super Admin`
4. `Supabase Auth Admin`
5. `Database (Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 2.1 | Super Admin | Start | Buka panel `/super-admin` untuk kelola tenant | 2.2 |
| 2.2 | Super Admin | Decision | Ingin mendaftarkan sekolah tenant baru? | Ya -> 2.3 \| Tidak -> 2.11 |
| 2.3 | Frontend UI (/super-admin) | Process | Isi form sekolah, kuota, dan akun Admin TU | 2.4 |
| 2.4 | Server Action Super Admin | Decision | Guard `requireRole(["super_admin"])` & `createSchoolSchema` valid? | Ya -> 2.5 \| Tidak -> 2.16 |
| 2.5 | Database (Prisma) | Database | Cek keunikan `slug` sekolah dan `email` admin | 2.6 |
| 2.6 | Supabase Auth Admin | Process | Buat user `school_admin` dengan `app_metadata.school_id` | 2.7 |
| 2.7 | Database (Prisma) | Database | `$transaction`: simpan `schools`, `users`, dan `audit_logs` | 2.8 |
| 2.8 | Server Action Super Admin | Decision | Transaksi penyimpanan database berhasil penuh? | Ya -> 2.9 \| Tidak -> 2.10 |
| 2.9 | Frontend UI (/super-admin) | End | Tutup modal/panel dan perbarui daftar sekolah | - |
| 2.10 | Supabase Auth Admin | Process | Rollback: hapus user baru lewat `admin.deleteUser` | 2.16 |
| 2.11 | Frontend UI (/super-admin) | Process | Ubah status langganan, kuota, atau saklar feature flags | 2.12 |
| 2.12 | Server Action Super Admin | Decision | Guard `requireRole(["super_admin"])` & `updateSchoolSettingsSchema` valid? | Ya -> 2.13 \| Tidak -> 2.16 |
| 2.13 | Database (Prisma) | Database | `$transaction`: update `schools` dan catat `audit_logs` | 2.14 |
| 2.14 | Server Action Super Admin | Decision | Status langganan diubah menjadi `suspended` atau `expired`? | Ya -> 2.15 \| Tidak -> 2.9 |
| 2.15 | Frontend UI (/super-admin) | End | Sesi pengguna sekolah target terblokir di permintaan berikut | - |
| 2.16 | Frontend UI (/super-admin) | End | Tampilkan pesan error validasi tanpa data tersimpan | - |

**Catatan Edge Case / Keamanan:**
- Modul `lib/super-admin/` dan `app/(super-admin)/` adalah satu-satunya area fitur yang boleh mengimpor `rawPrisma` (ditegakkan lewat aturan ESLint `no-restricted-imports`).
- Jika `rawPrisma.$transaction` gagal saat onboarding, akun yang telanjur dibuat di Supabase Auth otomatis dihapus (*compensating rollback*) agar tidak menyisakan akun yatim.
- Seluruh perubahan menyimpan metadata `before` dan `after` ke `audit_logs` bersama `actor_user_id`.

---

## Alur 3: Admin TU — Import Siswa via Excel/CSV & Validasi Kuota

**Tujuan Singkat:** Mengunggah file `.xlsx` atau `.csv` data siswa, memvalidasi format per baris (NIS unik, kelas, normalisasi nomor WA `628...`, batas kuota `max_students`), memperbaiki baris bermasalah di pratinjau, lalu menyimpan batch valid secara atomik.

**Daftar Swimlane:**
1. `Admin TU`
2. `Frontend UI (/tu & Drawer)`
3. `Server Action & Parser ExcelJS`
4. `Database (db.forTenant & Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 3.1 | Admin TU | Start | Buka drawer Import Excel atau unduh templat | 3.2 |
| 3.2 | Frontend UI (/tu & Drawer) | Process | Unggah file `.xlsx`/`.csv` ke `previewStudentImportAction` | 3.3 |
| 3.3 | Server Action & Parser ExcelJS | Decision | Guard `requireSchoolRole(["school_admin"])` & file valid? | Ya -> 3.4 \| Tidak -> 3.13 |
| 3.4 | Server Action & Parser ExcelJS | Process | Ekstrak baris via `parseStudentImportBuffer` (ExcelJS/CSV) | 3.5 |
| 3.5 | Database (db.forTenant & Prisma) | Database | Ambil daftar NIS, kelas, dan kuota via `db.forTenant` | 3.6 |
| 3.6 | Server Action & Parser ExcelJS | Process | Validasi duplikat NIS, kelas, `normalizeWaNumber`, dan kuota | 3.7 |
| 3.7 | Frontend UI (/tu & Drawer) | Process | Tampilkan tabel pratinjau status Valid vs Error | 3.8 |
| 3.8 | Admin TU | Decision | Ada baris error atau ingin mengedit data pratinjau? | Ya -> 3.9 \| Tidak -> 3.10 |
| 3.9 | Frontend UI (/tu & Drawer) | Process | Edit sel langsung lalu klik `Validasi Ulang` | 3.5 |
| 3.10 | Admin TU | Process | Klik `Simpan Siswa Valid` ke `commitStudentImportAction` | 3.11 |
| 3.11 | Server Action & Parser ExcelJS | Decision | Baris valid > 0 dan total <= `max_students`? | Ya -> 3.12 \| Tidak -> 3.13 |
| 3.12 | Database (db.forTenant & Prisma) | Database | `$transaction`: cek ulang kuota/NIS lalu `createMany` siswa | 3.14 |
| 3.13 | Frontend UI (/tu & Drawer) | End | Tampilkan pesan error tanpa menambah baris siswa | - |
| 3.14 | Frontend UI (/tu & Drawer) | End | Tutup drawer, tampilkan ringkasan jumlah siswa tersimpan | - |

**Catatan Edge Case / Keamanan:**
- Ukuran file dibatasi maksimal 5 MB dan 1.000 baris per unggahan; unduhan templat (`/api/tu/students/template`) juga diproteksi `requireSchoolRole(["school_admin"])`.
- Baris dengan nomor WA kosong tetap diterima (`parent_wa_number = NULL`, ditandai `-` di tabel), sedangkan nomor tidak valid ditandai error.
- `importStudentsAtomicForSchool` mengunci ulang pengecekan `schoolId`, kepemilikan `classId`, duplikasi NIS, dan kuota `max_students` di dalam transaksi atomik.

---

## Alur 4: Bendahara — Generate Tagihan Massal & Catat Pembayaran Manual

**Tujuan Singkat:** Menerbitkan tagihan SPP/biaya massal secara idempoten, mencatat pembayaran tunai/transfer dalam transaksi atomik dengan perlindungan anti-overpayment dan penguncian tagihan `VOID`, serta mencetak kuitansi.

**Daftar Swimlane:**
1. `Bendahara`
2. `Frontend UI (/bendahara)`
3. `Server Action Keuangan`
4. `Database (db.forTenant & Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 4.1 | Bendahara | Start | Pilih aksi Generate Tagihan atau Catat Pembayaran | 4.2 |
| 4.2 | Bendahara | Decision | Ingin menerbitkan tagihan massal untuk siswa aktif? | Ya -> 4.3 \| Tidak -> 4.7 |
| 4.3 | Frontend UI (/bendahara) | Process | Pilih jenis biaya, target kelas/semua, dan periode | 4.4 |
| 4.4 | Server Action Keuangan | Decision | Guard `requireSchoolRole(["treasurer"])` & `generateInvoicesSchema` valid? | Ya -> 4.5 \| Tidak -> 4.13 |
| 4.5 | Database (db.forTenant & Prisma) | Database | `$transaction`: saring tagihan eksisting, lalu `createMany` tagihan | 4.6 |
| 4.6 | Frontend UI (/bendahara) | End | Tampilkan jumlah tagihan dibuat dan duplikat dilewati | - |
| 4.7 | Frontend UI (/bendahara) | Process | Buka drawer `Catat Pembayaran`, isi nominal & metode | 4.8 |
| 4.8 | Server Action Keuangan | Decision | Guard `requireSchoolRole(["treasurer"])` & `recordPaymentSchema` valid? | Ya -> 4.9 \| Tidak -> 4.13 |
| 4.9 | Database (db.forTenant & Prisma) | Database | `$transaction`: baca invoice terkunci pada `school_id` | 4.10 |
| 4.10 | Server Action Keuangan | Decision | Status `unpaid`/`partial` (bukan `void`) & nominal <= sisa? | Ya -> 4.11 \| Tidak -> 4.13 |
| 4.11 | Database (db.forTenant & Prisma) | Database | Update bersyarat `paid_amount`/`status` + insert `payments` | 4.12 |
| 4.12 | Frontend UI (/bendahara) | End | Perbarui badge `Cicilan`/`Lunas` dan siapkan modal Kuitansi | - |
| 4.13 | Frontend UI (/bendahara) | End | Tampilkan error validasi atau blokir tagihan terkunci | - |

**Catatan Edge Case / Keamanan:**
- Tagihan `one_time` dan `monthly` sama-sama idempoten karena `generateInvoicesBatchForSchool` menyaring tagihan yang sudah ada di dalam transaksi sebelum `createMany`.
- `recordManualPaymentForSchool` menggunakan *optimistic concurrency guard* (`where: { id, schoolId, paidAmount: invoice.paidAmount, status: { in: ["unpaid", "partial"] } }`) sehingga *double submit* bersamaan tidak bisa menyebabkan kelebihan bayar (`CHECK (paid_amount <= amount)`).
- Tagihan berstatus `void` mengunci tombol bayar di UI dan ditolak oleh server action serta transaksi database; tagihan yang sudah memiliki `paid_amount > 0` tidak dapat di-void.

---

## Alur 5: Payment Gateway Sandbox & Webhook Idempoten

**Tujuan Singkat:** Membuat link bayar simulasi melalui adapter `MockPaymentGateway`, menguji hasil pembayaran di halaman simulasi `02B`, dan memproses callback webhook bertanda tangan HMAC-SHA256 secara idempoten.

**Daftar Swimlane:**
1. `Bendahara`
2. `Frontend UI (02A & 02B)`
3. `Server Action & API Webhook`
4. `MockPaymentGateway`
5. `Database (Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 5.1 | Bendahara | Start | Klik tombol `Link Bayar` pada tagihan aktif | 5.2 |
| 5.2 | Server Action & API Webhook | Decision | Guard `treasurer`, flag `online_payment_gateway` aktif, bukan `void`? | Ya -> 5.3 \| Tidak -> 5.14 |
| 5.3 | MockPaymentGateway | Process | Buat link simulasi sandbox (`externalId`, `expiresAt`) | 5.4 |
| 5.4 | Database (Prisma) | Database | Simpan `payment_transactions` berstatus `pending` (`mode=sandbox`) | 5.5 |
| 5.5 | Frontend UI (02A & 02B) | Process | Buka halaman simulasi `02B` dan klik hasil simulasi | 5.6 |
| 5.6 | Server Action & API Webhook | Process | Hitung HMAC-SHA256 dan kirim ke `processPaymentWebhook` | 5.7 |
| 5.7 | MockPaymentGateway | Decision | Signature HMAC-SHA256 valid terhadap secret sandbox? | Ya -> 5.8 \| Tidak -> 5.13 |
| 5.8 | Database (Prisma) | Database | Cari `payment_transactions` lewat `(provider, mode, external_id)` | 5.9 |
| 5.9 | Server Action & API Webhook | Decision | Transaksi ada, sekolah aktif, flag on, nominal cocok? | Ya -> 5.10 \| Tidak -> 5.13 |
| 5.10 | Database (Prisma) | Database | `$transaction`: `updateMany` transaksi hanya jika `status='pending'` | 5.11 |
| 5.11 | Database (Prisma) | Decision | Update berhasil (`count > 0`) dan status webhook `paid`? | Ya -> 5.12 \| Tidak -> 5.15 |
| 5.12 | Database (Prisma) | Database | Insert `payments` (`source='gateway'`) & update status invoice | 5.15 |
| 5.13 | Server Action & API Webhook | End | Tolak webhook dengan HTTP 400/401/403 tanpa ubah data | - |
| 5.14 | Frontend UI (02A & 02B) | End | Tampilkan pesan fitur gateway nonaktif atau tagihan terkunci | - |
| 5.15 | Frontend UI (02A & 02B) | End | Kembalikan HTTP 200 (tandai idempotent replay bila duplikat) | - |

**Catatan Edge Case / Keamanan:**
- Sesuai `CLAUDE.md` 3.6, `school_id` **selalu diambil dari record `payment_transactions` di database**, tidak pernah dipercaya dari payload JSON webhook.
- Pengiriman webhook `paid` berulang kali aman (idempoten): panggilan kedua menghasilkan `updateMany count === 0` dan mengembalikan `idempotentReplay: true` tanpa membuat baris `payments` ganda.
- Jika sekolah berstatus `suspended`/`expired`, webhook ditolak dengan HTTP `403`.

---

## Alur 6: Guru — Absensi Harian Mobile & Input Nilai Siswa

**Tujuan Singkat:** Memungkinkan guru wali kelas menginput absensi harian (`H/S/I/A`) dan nilai siswa (`0–100`) pada antarmuka mobile-first, dengan pembatasan akses ketat hanya pada kelas yang diwali dan penyimpanan batch idempoten.

**Daftar Swimlane:**
1. `Guru`
2. `Frontend UI (/guru)`
3. `Server Action & Layanan Guru`
4. `Database (db.forTenant & Prisma)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 6.1 | Guru | Start | Buka `/guru` dan pilih kelas wali | 6.2 |
| 6.2 | Frontend UI (/guru) | Decision | Guru membuka tab Absensi Harian (bukan Nilai)? | Ya -> 6.3 \| Tidak -> 6.7 |
| 6.3 | Frontend UI (/guru) | Process | Pilih tanggal `Asia/Jakarta`, ketuk chip `H/S/I/A` dan catatan | 6.4 |
| 6.4 | Server Action & Layanan Guru | Decision | Guard `teacher`/`school_admin`, Zod valid, & kelas wali sah? | Ya -> 6.5 \| Tidak -> 6.11 |
| 6.5 | Database (db.forTenant & Prisma) | Database | `$transaction`: upsert `attendances` per `(school_id, student_id, date)` | 6.6 |
| 6.6 | Frontend UI (/guru) | End | Tampilkan notifikasi absensi tersimpan dan perbarui rekap | - |
| 6.7 | Frontend UI (/guru) | Process | Pilih mapel, jenis, semester, judul, lalu isi skor `0–100` | 6.8 |
| 6.8 | Server Action & Layanan Guru | Decision | Guard role, kelas wali sah, `0<=score<=max<=100`, semester `1\|2`? | Ya -> 6.9 \| Tidak -> 6.11 |
| 6.9 | Database (db.forTenant & Prisma) | Database | `$transaction`: upsert `grades` pada kunci unik penilaian | 6.10 |
| 6.10 | Frontend UI (/guru) | End | Tampilkan notifikasi nilai tersimpan dan perbarui tab rekap | - |
| 6.11 | Frontend UI (/guru) | End | Tolak aksi (`ForbiddenError` / pesan validasi) di layar | - |

**Catatan Edge Case / Keamanan:**
- `assertClassAccessForSchoolActor` memastikan pengguna ber-role `teacher` ditolak dengan `ForbiddenError` apabila mencoba membaca atau menulis kelas lain yang `homeroom_teacher_id`-nya bukan milik dirinya (sedangkan `school_admin` diizinkan mengakses semua kelas di sekolahnya).
- Seluruh chip kontrol utama (`H | S | I | A`), pemilih tanggal, dan tombol *sticky action bar* berukuran `>= 44×44px` serta memakai zona waktu `Asia/Jakarta` untuk tanggal default.
- Upsert absensi pada kunci `(school_id, student_id, date)` menjamin penyimpanan ulang di tanggal yang sama tidak pernah menimbulkan baris ganda.

---

## Alur 7: Guru — Pengiriman Laporan WA Wali Murid

**Tujuan Singkat:** Menyiapkan pratinjau pesan laporan absensi atau nilai dalam Bahasa Indonesia, melewati siswa tanpa nomor WA valid, memberi peringatan jika sudah pernah dikirim, lalu mengirim via `WA Gateway (Sandbox)` atau *fallback* gratis `wa.me` sambil mencatat `wa_logs`.

**Daftar Swimlane:**
1. `Guru`
2. `Frontend UI (Modal & Log WA)`
3. `Server Action & Layanan WA`
4. `WA Adapter / Fallback wa.me`
5. `Database (wa_logs)`

| ID | Lane | Tipe | Label Kotak | Transisi / Panah Berikutnya |
|---|---|---|---|---|
| 7.1 | Guru | Start | Klik `Kirim Laporan WA` dari tab Absensi/Nilai | 7.2 |
| 7.2 | Frontend UI (Modal & Log WA) | Process | Siapkan pratinjau pesan, masking WA, dan cek duplikat | 7.3 |
| 7.3 | Guru | Process | Pilih penerima WA valid, edit pesan, pilih jalur kirim | 7.4 |
| 7.4 | Server Action & Layanan WA | Decision | Guard role, Zod valid, kelas wali sah, sekolah aktif? | Ya -> 7.5 \| Tidak -> 7.14 |
| 7.5 | Server Action & Layanan WA | Process | Iterasi penerima berurutan; cek `normalizeWaNumber` per siswa | 7.6 |
| 7.6 | Server Action & Layanan WA | Decision | Nomor WA wali murid valid (`628...`)? | Ya -> 7.7 \| Tidak -> 7.13 |
| 7.7 | Server Action & Layanan WA | Decision | Flag `whatsapp_notification` aktif dan bukan mode `wa.me`? | Ya -> 7.8 \| Tidak -> 7.10 |
| 7.8 | WA Adapter / Fallback wa.me | Process | Kirim lewat `MockWhatsAppGateway` (jeda `WA_SEND_DELAY_MS`) | 7.9 |
| 7.9 | Database (wa_logs) | Database | Catat `wa_logs` (`channel='gateway'`, `mode='sandbox'`, `status='sent'`) | 7.15 |
| 7.10 | WA Adapter / Fallback wa.me | Process | Bentuk URL ter-encode `https://wa.me/628...?text=...` | 7.11 |
| 7.11 | Database (wa_logs) | Database | Catat `wa_logs` (`channel='wa_me'`, `status='link_generated'`) | 7.12 |
| 7.12 | Guru | Process | Buka link WhatsApp lalu klik `Tandai Terkirim` | 7.16 |
| 7.13 | Server Action & Layanan WA | Process | Lewati siswa tanpa nomor WA valid (tandai `-`) | 7.15 |
| 7.14 | Frontend UI (Modal & Log WA) | End | Tampilkan error izin, validasi, atau langganan terblokir | - |
| 7.15 | Frontend UI (Modal & Log WA) | End | Tampilkan ringkasan hasil kirim dan perbarui tab `Log WA` | - |
| 7.16 | Database (wa_logs) | Database | Update status log `wa.me` menjadi `manual_sent` | 7.15 |

**Catatan Edge Case / Keamanan:**
- Untuk menjaga privasi anak di bawah umur (`CLAUDE.md` 3.7), nomor WA pada DTO guru dan tampilan tab `Log WA` selalu dimasking (`6281****xxxx`) dan isi pesan tidak pernah ditulis ke `console.log`.
- `dispatchWaNotification()` memeriksa ulang `getSchoolAccessInfo()` sehingga sekolah `suspended`/`expired` langsung diblokir (`SubscriptionBlockedError`) sebelum menyentuh gateway maupun membentuk tautan `wa.me`.
- Deteksi duplikat menandai badge `Pernah Dikirim` pada modal apabila sudah ada log non-`failed` untuk siswa dan tanggal referensi/penilaian yang sama.

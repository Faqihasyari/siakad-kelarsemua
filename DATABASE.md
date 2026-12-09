# DATABASE — Skema Database Multi-Tenant

Pola: **shared database, shared schema**, dengan kolom `school_id` sebagai kunci isolasi tenant. Database: Supabase (PostgreSQL). ORM: Prisma.

## 1. Konvensi Umum

- Primary key `id`: `UUID` (`@default(uuid())`, `@db.Uuid`).
- Setiap tabel wajib punya `created_at` dan `updated_at` (`@updatedAt`).
- Semua tabel operasional wajib punya `school_id` (NOT NULL, FK ke `schools.id`). Pengecualian: `schools` dan `users` (kolom `school_id` nullable khusus `super_admin`).
- Nama tabel/kolom `snake_case` di DB; Prisma memakai `camelCase` dengan `@map` / `@@map`.
- Uang: `Int` dalam rupiah (tanpa desimal).
- Waktu: `timestamptz` (UTC). Tanggal bisnis (absensi, nilai): `DATE`, dihitung dengan zona `Asia/Jakarta`.
- **Isolasi lintas tenant di level DB:** setiap tabel operasional punya `@@unique([schoolId, id])`, dan relasi antar tabel operasional memakai **composite FK `(school_id, xxx_id) → (school_id, id)`**. Dengan begitu record Sekolah A tidak mungkin menunjuk record Sekolah B walau ada bug di aplikasi.
- **RLS:** aktifkan Row Level Security pada semua tabel dengan kebijakan deny-all untuk role `anon` dan `authenticated` (Prisma memakai role server yang melewati RLS). Tujuannya menutup akses lewat Supabase Data API. Isolasi utama tetap di lapisan aplikasi (`CLAUDE.md` 3.1).
- Soft delete tidak dipakai di MVP, kecuali `invoices.status = 'void'` dan `students.status`.

## 2. Daftar Tabel

| Tabel | Kolom utama | Catatan |
|---|---|---|
| `schools` | `id`, `name`, `slug` (unik), `address`, `phone`, `subscription_status`, `max_students`, `feature_flags` (JSONB) | Induk tenant. Status: `trial`, `active`, `suspended`, `expired`. |
| `users` | `id`, `school_id` (nullable), `auth_user_id` (unik, ke Supabase Auth), `name`, `email` (unik), `role`, `is_active` | `school_id = NULL` khusus `super_admin`. Kredensial dikelola Supabase Auth, sehingga tidak ada `password_hash`. Role: `super_admin`, `school_admin`, `treasurer`, `teacher`. |
| `academic_years` | `id`, `school_id`, `name` (mis. `2026/2027`), `is_active` | Hanya 1 aktif per sekolah (partial unique index). |
| `classes` | `id`, `school_id`, `academic_year_id`, `name`, `homeroom_teacher_id` | `homeroom_teacher_id` → `users.id` (role `teacher`). Unik `(school_id, academic_year_id, name)`. |
| `students` | `id`, `school_id`, `class_id`, `nis`, `full_name`, `parent_name`, **`parent_wa_number`**, `status` | `nis` unik per `school_id`. Status: `active`, `graduated`, `inactive`. `parent_wa_number` nullable, tersimpan ternormalisasi (`62…`, hanya digit). |
| `subjects` | `id`, `school_id`, `name`, `code` | **Baru.** Unik `(school_id, name)`. |
| `fee_types` | `id`, `school_id`, `name`, `default_amount`, `billing_cycle` | `monthly` atau `one_time`. |
| `invoices` | `id`, `school_id`, `student_id`, `fee_type_id`, `invoice_number`, `period_month`, `amount`, `paid_amount`, `due_date`, `status` | Status: `unpaid`, `partial`, `paid`, `void`. `period_month` = tanggal 1 bulan terkait (NULL untuk `one_time`). Unik `(school_id, invoice_number)` dan `(school_id, student_id, fee_type_id, period_month)` untuk mencegah duplikat generate. |
| `payments` | `id`, `school_id`, `invoice_id`, `amount`, `payment_method`, `source`, `payment_transaction_id`, `paid_at`, `recorded_by`, `notes` | `payment_method`: `cash`, `transfer`, `gateway`. `source`: `manual` atau `gateway`. `recorded_by` → `users.id` (NULL jika dari webhook gateway). |
| `payment_transactions` | `id`, `school_id`, `invoice_id`, `provider`, `mode`, `external_id`, `amount`, `status`, `payment_url`, `expires_at`, `paid_at`, `raw_payload` (JSONB), `created_by` | **Baru.** Jejak transaksi payment gateway (sandbox/production). Status: `pending`, `paid`, `failed`, `expired`. Unik `(provider, mode, external_id)`. |
| `attendances` | `id`, `school_id`, `student_id`, `class_id`, `date`, `status`, `notes`, `recorded_by` | Unik `(school_id, student_id, date)`. Status: `present`, `sick`, `permit`, `absent`. |
| `grades` | `id`, `school_id`, `student_id`, `class_id`, `subject_id`, `academic_year_id`, `assessment_type`, `title`, `score`, `max_score`, `semester`, `assessed_at`, `notes`, `recorded_by` | **Baru.** Lihat 4.1. |
| `wa_logs` | `id`, `school_id`, `student_id`, `message_type`, `reference_date`, `recipient_number`, `message_body`, `channel`, `provider`, `mode`, `status`, `provider_message_id`, `error_message`, `sent_by`, `sent_at` | **Baru.** Lihat 4.2. |
| `audit_logs` | `id`, `school_id` (nullable), `actor_user_id`, `action`, `entity`, `entity_id`, `metadata` (JSONB) | Dipakai minimal untuk aksi Super Admin (ubah langganan, feature flags, pembuatan sekolah). |

> Tabel `grades` dan `wa_logs` adalah permintaan eksplisit. Tabel `subjects`, `payment_transactions`, dan `audit_logs` adalah tambahan pendukung yang dibutuhkan agar Nilai, simulasi payment gateway, dan audit Super Admin bisa berjalan. Kolom `source` dan `payment_transaction_id` pada `payments` juga tambahan.

## 3. Enum

| Enum | Nilai |
|---|---|
| `SubscriptionStatus` | `trial`, `active`, `suspended`, `expired` |
| `UserRole` | `super_admin`, `school_admin`, `treasurer`, `teacher` |
| `StudentStatus` | `active`, `graduated`, `inactive` |
| `BillingCycle` | `monthly`, `one_time` |
| `InvoiceStatus` | `unpaid`, `partial`, `paid`, `void` |
| `PaymentMethod` | `cash`, `transfer`, `gateway` |
| `PaymentTxStatus` | `pending`, `paid`, `failed`, `expired` |
| `AttendanceStatus` | `present`, `sick`, `permit`, `absent` |
| `AssessmentType` | `assignment` (tugas), `quiz` (ulangan), `exam` (ujian) |
| `IntegrationMode` | `sandbox`, `production` |
| `WaMessageType` | `attendance`, `grades` (cadangan: `invoice_reminder`) |
| `WaChannel` | `gateway`, `wa_me` |
| `WaStatus` | `queued`, `sent`, `delivered`, `failed`, `link_generated`, `manual_sent` |

## 4. Detail Tabel Baru

### 4.1 `grades`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `score` | `Decimal(5,2)` | Nilai perolehan, `0 ≤ score ≤ max_score` (CHECK). |
| `max_score` | `Decimal(5,2)` default `100` | |
| `assessment_type` | enum `AssessmentType` | tugas / ulangan / ujian |
| `title` | `String` | mis. "Ulangan Bab 3" |
| `semester` | `SmallInt` | 1 atau 2 (CHECK) |
| `assessed_at` | `Date` | tanggal penilaian |
| `class_id` | FK | kelas saat nilai diinput (snapshot, agar tetap benar setelah kenaikan kelas) |

Indeks: `(school_id, class_id, subject_id, assessed_at)`, `(school_id, student_id, academic_year_id)`.
Unik (opsional, mencegah entri ganda): `(school_id, student_id, subject_id, assessment_type, title, assessed_at)`.

### 4.2 `wa_logs`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `message_type` | enum | `attendance` atau `grades` |
| `reference_date` | `Date?` | tanggal absensi yang dilaporkan (untuk deteksi duplikat); NULL untuk laporan nilai |
| `recipient_number` | `String` | nomor ternormalisasi `62…` (dimasking saat ditampilkan) |
| `message_body` | `Text` | isi pesan final yang dikirim/di-link |
| `channel` | enum | `gateway` atau `wa_me` |
| `provider` | `String` | `mock`, nama provider, atau `wa_me` |
| `mode` | enum | `sandbox` atau `production` |
| `status` | enum | lihat bagian 3 |
| `provider_message_id` | `String?` | ID dari provider (NULL untuk mock/wa_me) |
| `error_message` | `String?` | alasan gagal |
| `sent_by` | FK `users.id` | pengguna yang memicu pengiriman |
| `sent_at` | `timestamptz?` | waktu kirim/log dibuat |

Indeks: `(school_id, created_at DESC)`, `(school_id, student_id, message_type, reference_date)`, `(school_id, status)`.

### 4.3 `payment_transactions`

Dibuat saat bendahara membuat payment link. Webhook mencari baris ini lewat `external_id`/`provider`, lalu **mengambil `school_id` dari baris ini, bukan dari payload**. Perubahan `pending → paid` hanya boleh terjadi sekali (idempotensi) dan dilakukan dalam transaksi yang sama dengan insert `payments` dan update `invoices`.

## 5. Indeks & Constraint Penting

| Tabel | Indeks / constraint |
|---|---|
| `students` | `UNIQUE (school_id, nis)`; `INDEX (school_id, class_id)`; `INDEX (school_id, status)` |
| `academic_years` | partial unique `(school_id) WHERE is_active = true` (SQL manual di migrasi) |
| `invoices` | `INDEX (school_id, status)`; `INDEX (school_id, student_id)`; `INDEX (school_id, period_month)`; CHECK `paid_amount ≤ amount` |
| `payments` | `INDEX (school_id, invoice_id)`; `INDEX (school_id, paid_at)` |
| `attendances` | `UNIQUE (school_id, student_id, date)`; `INDEX (school_id, class_id, date)` |
| `grades` | lihat 4.1 |
| `wa_logs` | lihat 4.2 |
| semua tabel operasional | `UNIQUE (school_id, id)` (target composite FK) dan `INDEX (school_id)` |

## 6. Feature Flags (`schools.feature_flags`)

```json
{
  "whatsapp_notification": false,
  "online_payment_gateway": false,
  "tahfidz_module": false,
  "ppdb_online": false
}
```

| Flag | Efek |
|---|---|
| `whatsapp_notification` | `true` → jalur WA Gateway (adapter) tersedia. Tetap mengikuti `WA_GATEWAY_MODE`: di sandbox tidak ada pesan sungguhan terkirim. Fallback `wa.me` tersedia **terlepas dari flag ini**. |
| `online_payment_gateway` | `true` → bendahara dapat membuat payment link dan webhook untuk sekolah ini diproses. |
| `tahfidz_module`, `ppdb_online` | Placeholder; belum ada modul di MVP. |

Aturan: flag yang tidak ada dianggap `false`. Validasi bentuk JSON dengan Zod saat disimpan. Pengecekan flag **di server**.

## 7. Skema Prisma (Bagian Penting)

Berikut tabel baru dan tabel yang berubah. Tabel lain mengikuti konvensi bagian 1 dan kolom di bagian 2.

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

enum AssessmentType   { assignment quiz exam }
enum IntegrationMode  { sandbox production }
enum WaMessageType    { attendance grades invoice_reminder }
enum WaChannel        { gateway wa_me }
enum WaStatus         { queued sent delivered failed link_generated manual_sent }
enum PaymentMethod    { cash transfer gateway }
enum PaymentTxStatus  { pending paid failed expired }

model Student {
  id             String   @id @default(uuid()) @db.Uuid
  schoolId       String   @map("school_id") @db.Uuid
  classId        String   @map("class_id") @db.Uuid
  nis            String
  fullName       String   @map("full_name")
  parentName     String?  @map("parent_name")
  parentWaNumber String?  @map("parent_wa_number") // ternormalisasi: 62xxxxxxxxxx
  status         StudentStatus @default(active)
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime @updatedAt @map("updated_at") @db.Timestamptz

  school  School  @relation(fields: [schoolId], references: [id])
  class   Class   @relation(fields: [schoolId, classId], references: [schoolId, id])
  grades  Grade[]
  waLogs  WaLog[]

  @@unique([schoolId, id])
  @@unique([schoolId, nis])
  @@index([schoolId, classId])
  @@index([schoolId, status])
  @@map("students")
}

model Subject {
  id        String   @id @default(uuid()) @db.Uuid
  schoolId  String   @map("school_id") @db.Uuid
  name      String
  code      String?
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz

  school School  @relation(fields: [schoolId], references: [id])
  grades Grade[]

  @@unique([schoolId, id])
  @@unique([schoolId, name])
  @@map("subjects")
}

model Grade {
  id             String   @id @default(uuid()) @db.Uuid
  schoolId       String   @map("school_id") @db.Uuid
  studentId      String   @map("student_id") @db.Uuid
  classId        String   @map("class_id") @db.Uuid
  subjectId      String   @map("subject_id") @db.Uuid
  academicYearId String   @map("academic_year_id") @db.Uuid
  assessmentType AssessmentType @map("assessment_type")
  title          String
  score          Decimal  @db.Decimal(5, 2)
  maxScore       Decimal  @default(100) @map("max_score") @db.Decimal(5, 2)
  semester       Int      @db.SmallInt
  assessedAt     DateTime @map("assessed_at") @db.Date
  notes          String?
  recordedBy     String   @map("recorded_by") @db.Uuid
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt      DateTime @updatedAt @map("updated_at") @db.Timestamptz

  school       School       @relation(fields: [schoolId], references: [id])
  student      Student      @relation(fields: [schoolId, studentId], references: [schoolId, id])
  subject      Subject      @relation(fields: [schoolId, subjectId], references: [schoolId, id])
  class        Class        @relation(fields: [schoolId, classId], references: [schoolId, id])
  academicYear AcademicYear @relation(fields: [schoolId, academicYearId], references: [schoolId, id])
  recorder     User         @relation(fields: [recordedBy], references: [id])

  @@unique([schoolId, id])
  @@unique([schoolId, studentId, subjectId, assessmentType, title, assessedAt])
  @@index([schoolId, classId, subjectId, assessedAt])
  @@index([schoolId, studentId, academicYearId])
  @@map("grades")
  // CHECK (score >= 0 AND score <= max_score) dan (semester IN (1,2)) ditambahkan di SQL migrasi
}

model WaLog {
  id                String          @id @default(uuid()) @db.Uuid
  schoolId          String          @map("school_id") @db.Uuid
  studentId         String          @map("student_id") @db.Uuid
  messageType       WaMessageType   @map("message_type")
  referenceDate     DateTime?       @map("reference_date") @db.Date
  recipientNumber   String          @map("recipient_number")
  messageBody       String          @map("message_body")
  channel           WaChannel
  provider          String
  mode              IntegrationMode
  status            WaStatus
  providerMessageId String?         @map("provider_message_id")
  errorMessage      String?         @map("error_message")
  sentBy            String          @map("sent_by") @db.Uuid
  sentAt            DateTime?       @map("sent_at") @db.Timestamptz
  createdAt         DateTime        @default(now()) @map("created_at") @db.Timestamptz
  updatedAt         DateTime        @updatedAt @map("updated_at") @db.Timestamptz

  school  School  @relation(fields: [schoolId], references: [id])
  student Student @relation(fields: [schoolId, studentId], references: [schoolId, id])
  sender  User    @relation(fields: [sentBy], references: [id])

  @@unique([schoolId, id])
  @@index([schoolId, createdAt(sort: Desc)])
  @@index([schoolId, studentId, messageType, referenceDate])
  @@index([schoolId, status])
  @@map("wa_logs")
}

model PaymentTransaction {
  id          String          @id @default(uuid()) @db.Uuid
  schoolId    String          @map("school_id") @db.Uuid
  invoiceId   String          @map("invoice_id") @db.Uuid
  provider    String
  mode        IntegrationMode
  externalId  String          @map("external_id")
  amount      Int
  status      PaymentTxStatus @default(pending)
  paymentUrl  String?         @map("payment_url")
  expiresAt   DateTime?       @map("expires_at") @db.Timestamptz
  paidAt      DateTime?       @map("paid_at") @db.Timestamptz
  rawPayload  Json?           @map("raw_payload")
  createdBy   String          @map("created_by") @db.Uuid
  createdAt   DateTime        @default(now()) @map("created_at") @db.Timestamptz
  updatedAt   DateTime        @updatedAt @map("updated_at") @db.Timestamptz

  school  School  @relation(fields: [schoolId], references: [id])
  invoice Invoice @relation(fields: [schoolId, invoiceId], references: [schoolId, id])

  @@unique([schoolId, id])
  @@unique([provider, mode, externalId])
  @@index([schoolId, invoiceId])
  @@index([schoolId, status])
  @@map("payment_transactions")
}
```

`School`, `User`, `AcademicYear`, `Class`, `FeeType`, `Invoice`, `Payment`, `Attendance` dan `AuditLog` mengikuti bagian 1, 2 dan 5. `School.featureFlags` bertipe `Json @default("{...}")`.

## 8. Catatan Migrasi & Seed

- Migrasi dibuat dengan `prisma migrate`; constraint yang tidak didukung Prisma (partial unique `academic_years`, CHECK, RLS deny-all) ditulis sebagai SQL manual dalam file migrasi.
- `prisma/seed.ts`: 1 akun `super_admin` (via Supabase Auth Admin API), 1 sekolah contoh dengan `subscription_status = trial` dan semua flag `false`, 1 `school_admin`, 1 `treasurer`, 1 `teacher`, 1 tahun ajaran aktif, 2 kelas, beberapa siswa **dengan `parent_wa_number` contoh**, 3 mata pelajaran, dan 1 sekolah kedua kosong untuk menguji isolasi lintas-tenant.
- Perubahan skema apa pun harus memperbarui dokumen ini dalam commit yang sama.

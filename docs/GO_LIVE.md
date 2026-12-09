# Panduan Peralihan Sandbox ke Production (`GO_LIVE.md`)

Dokumen ini merupakan checklist resmi untuk memindahkan **SaaS Manajemen Sekolah Multi-Tenant** dari mode **Sandbox / Mock (Rp 0)** ke **Production** tanpa mengubah logika bisnis aplikasi (`CLAUDE.md` bagian 3.6 & 5).

---

## 1. Syarat Wajib Sebelum Go-Live

1. **Sudah ada sekolah berlangganan aktif (`active`)** atau uji coba produksi disetujui.
2. **Validasi Startup `lib/env.ts`:** Aplikasi akan otomatis **menolak** startup/mode production bila salah satu syarat berikut belum lengkap:
   - `NODE_ENV=production` dan `APP_ENV=production`
   - `PAYMENT_GATEWAY_MODE=production` wajib disertai `PAYMENT_PROVIDER` selain `mock` (`midtrans` | `xendit` | `mayar`), serta `PAYMENT_PROD_API_KEY` dan `PAYMENT_PROD_WEBHOOK_SECRET` terisi.
   - `WA_GATEWAY_MODE=production` wajib disertai `WA_PROVIDER` selain `mock` (`fonnte` | `wablas`), serta `WA_PROD_API_TOKEN` terisi.
3. **Database & Migrasi:** Pastikan migrasi Prisma dan constraint manual (`DATABASE.md` bagian 6: `academic_years` partial unique, `CHECK` constraints, dan RLS deny-all) sudah diterapkan pada database Supabase produksi.

---

## 2. Daftar Environment Variables yang Diubah (Dashboard Vercel)

| Variabel | Nilai Sandbox / MVP | Nilai Production | Keterangan |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://<domain-demo>.vercel.app` | `https://<domain-resmi>` | Base URL aplikasi tanpa trailing slash |
| `APP_ENV` | `development` / `staging` | `production` | Wajib `production` agar mode prod diizinkan |
| `PAYMENT_GATEWAY_MODE` | `sandbox` | `production` | Mengaktifkan jalur produksi |
| `PAYMENT_PROVIDER` | `mock` | `midtrans` / `xendit` / `mayar` | Pilih adapter provider |
| `PAYMENT_PROD_API_KEY` | *(kosong)* | Server key provider | Secret server only |
| `PAYMENT_PROD_WEBHOOK_SECRET` | *(kosong)* | Webhook signing secret provider | Dipakai verifikasi HMAC/token |
| `WA_GATEWAY_MODE` | `sandbox` | `production` | Mengaktifkan pengiriman WA nyata |
| `WA_PROVIDER` | `mock` | `fonnte` / `wablas` | Pilih provider WA resmi |
| `WA_PROD_API_TOKEN` | *(kosong)* | Token API WA provider | Secret server only |
| `WA_SEND_DELAY_MS` | `1500` | `1500` - `3000` | Jeda antarpengiriman massal agar aman |

> **Catatan:** Jangan pernah menghapus `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (pooled), atau `DIRECT_URL` (direct) di dashboard Vercel.

---

## 3. Implementasi Adapter Provider Sungguhan

Saat memilih provider production (misalnya Midtrans/Xendit untuk Payment atau Fonnte/Wablas untuk WA):
1. Tambahkan implementasi kelas provider di `lib/integrations/payment/<provider>.ts` dan `lib/integrations/whatsapp/<provider>.ts` dengan mengimplementasikan interface `PaymentGateway` dan `WhatsAppGateway`.
2. Hubungkan factory `getPaymentGateway()` (`lib/integrations/payment/index.ts`) dan `getWhatsAppGateway()` (`lib/integrations/whatsapp/index.ts`).
3. Arahkan callback URL di dashboard payment gateway ke `https://<domain-resmi>/api/webhooks/payment/<provider>`.

---

## 4. Uji Coba Kecil (Smoke Test Terkontrol)

1. Lakukan **1 transaksi pembayaran nominal kecil** pada 1 sekolah pilot:
   - Pastikan webhook callback mengembalikan HTTP `200`, record `payment_transactions` berubah ke `paid`, tabel `payments` terisi `source = 'gateway'`, dan pengiriman ulang webhook bersifat **idempoten** (tidak ada double payment).
2. Aktifkan *feature flag* `whatsapp_notification` pada 1 sekolah pilot melalui `/super-admin`, lalu kirim **1 pesan uji** ke nomor admin sendiri:
   - Pastikan pesan terkirim, `wa_logs` menyimpan `mode = 'production'`, dan UI tetap memasking nomor (`6281****xxxx`).
3. Cek `GET /api/health` memastikan `ok: true`, `database: "connected"`, dan `integrationMode: "production"`.

---

## 5. Prosedur Rollback Cepat

Jika terjadi kendala pada provider pihak ketiga saat go-live:
1. Di dashboard **Vercel → Settings → Environment Variables**, kembalikan:
   - `PAYMENT_GATEWAY_MODE=sandbox` dan `PAYMENT_PROVIDER=mock`, atau
   - `WA_GATEWAY_MODE=sandbox` dan `WA_PROVIDER=mock`.
2. Atau matikan saklar *Feature Flags* sekolah terkait di panel `/super-admin` (pembayaran manual kasir dan fallback gratis `wa.me` tetap berfungsi normal 100%).
3. Jalankan *Redeploy* pada deployment stabil terakhir di Vercel.

# Rencana Desain UI: SaaS Manajemen Sekolah Multi-Tenant (Final Plan)

> **Status:** Disetujui pemilik proyek untuk dieksekusi di FigCraft (dengan `antislop` Mode 1: DURING).

Dokumen ini mengunci arah desain setelah sesi klarifikasi, memetakan gaya visual referensi ke konteks MVP pada `CLAUDE.md`, `PRD.md`, `DATABASE.md`, dan `TASKS.md`.

---

## 1. Keputusan Terkunci & Alasan Desain (`antislop` R-31)

- **Design Read:** Membaca desain ini sebagai **panel operasional dan keuangan sekolah multi-tenant** untuk **Bendahara, Staf TU, Guru Wali Kelas, dan Super Admin**, dengan gaya visual **clean minimalist berbasis data terstruktur**, dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.
- **Ruang Lingkup Prioritas Pertama (Paket Inti Bertahap):**
  1. `00 - Design System & Komponen` (token, komponen modular setara `shadcn/ui`, state Empty/Loading/Error).
  2. `01 - Dashboard Bendahara` (Desktop `1440x900`).
  3. `02 - Daftar Tagihan, Catat Pembayaran & Simulasi Payment Sandbox` (Desktop `1440x900`).
  4. `03 - Absensi Cepat Guru Wali Kelas` (Mobile-First `390x844`).
- **Palet Warna (R-25, R-29):**
  - Kanvas aplikasi: `#F4F6F9` / `#F8FAFC` (abu-abu sangat muda, mengurangi silau saat dipakai kerja lama).
  - Permukaan kartu: `#FFFFFF` dengan border halus `#E2E8F0` dan elevasi minimal (shadow hanya untuk pemisah hierarki kartu/modal, bukan melayang semua, sesuai R-12).
  - Warna inti & aksen: Biru Akademik `#2563EB` (aksi utama, tab aktif, fokus garis grafik) + `#60A5FA` (gradasi lembut area/batang grafik).
  - Status semantik: Hijau pastel/teks gelap untuk tren positif & status `Lunas`/`Hadir`; Merah pastel/teks gelap untuk tunggakan/`Alpa`; Kuning lembut untuk `Cicilan`/`Sakit` dan banner **SANDBOX**.
  - Semua teks, termasuk label kecil kapital kartu (`PEMASUKAN SPP`), dikunci kontras minimal `4.5:1` (`#475569` atau lebih gelap di atas `#FFFFFF`).
- **Tema (R-21, R-26, R-34):** **Light Mode saja untuk MVP**. Ikon *theme toggle* di kiri bawah referensi dihilangkan agar tidak menjadi tombol pasif.
- **Navigasi Desktop (R-24):** **Slim Icon-Only Sidebar** dengan tooltip saat hover serta judul halaman + konteks role yang jelas di header atas. Menu hanya menampilkan modul sesuai role aktif.
- **Bahasa & Format (CLAUDE.md):** **100% Bahasa Indonesia**. Format nominal `Rp` (`id-ID`, tanpa desimal), angka menggunakan *tabular numerals*, zona waktu `Asia/Jakarta`.
- **Aset Visual & Data Contoh (R-17, R-23, R-38):**
  - Logo placeholder geometris sederhana + marker `[LOGO SEKOLAH]`.
  - Avatar inisial huruf (misal `BD` untuk Bendahara, `WK` untuk Wali Kelas), tanpa foto profil generik.
  - Seluruh angka pada mockup diberi penanda jelas **`DATA DEMO / SANDBOX`** pada top bar.

---

## 2. Inventaris Navigasi & Cakupan Layar Paket Inti

### A. `00 - Design System & Komponen`
- Token warna (permukaan, teks, aksen Biru Akademik, semantik status, banner `SANDBOX`).
- Skala tipografi (judul halaman, angka KPI tabular besar, label kartu kapital ringkas, teks tabel/form).
- Skala radius (kartu `16px`, panel dalam `12px`, kontrol/input/tombol `8px-10px`, pill hanya untuk badge status agar tetap ada variasi hierarki sesuai R-11).
- Komponen wajib: `SandboxBanner`, `KpiCard`, `SegmentedTabs`, `StatusBadge`, `DataTable`, serta blok visual **Empty State**, **Loading Skeleton**, dan **Error State** (`R-27`).

### B. `01 - Dashboard Bendahara` (`treasurer`, Desktop `1440x900`)
- **Sidebar Kiri (Slim Icon-Only):**
  1. `Ringkasan Keuangan` (aktif)
  2. `Daftar Tagihan`
  3. `Catat Pembayaran`
  4. `Jenis Biaya`
  5. `Laporan Tunggakan`
  - Bawah: Avatar inisial `BD` + info akun.
- **Top Bar:**
  - Kiri: Segmented tabs `HARI INI | MINGGU INI | BULAN INI | SEMESTER | TAHUN AJARAN | RENTANG TANGGAL`.
  - Kanan: Badge status **`MODE SANDBOX • DATA DEMO`**, nama sekolah contoh (`[Nama Sekolah]`), tombol sekunder `Generate Tagihan`, tombol utama `Catat Pembayaran`.
- **Area Konten (Adaptasi Referensi):**
  - Grid 2x2 Kartu KPI:
    1. `PEMASUKAN SPP BULAN INI` (nominal `Rp` + badge % tren + grafik garis arus kas).
    2. `TINGKAT PELUNASAN` (% invoice lunas + grafik batang membulat per tingkat kelas).
    3. `TOTAL TUNGGAKAN AKTIF` (nominal `Rp` `unpaid` + `partial` + grafik batang tunggakan per kelas).
    4. `RATA-RATA BAYAR PER SISWA` (nominal `Rp` + grafik progres mingguan).
  - Kartu Lebar Bawah: `TREN PELUNASAN & TUNGGAKAN TAHUN AJARAN` (grafik garis horizontal per bulan).
  - Panel Kanan Atas: `KOMPOSISI METODE BAYAR` (3 batang membulat: `Tunai`, `Transfer`, `Gateway`) + CTA `Buat Link Bayar (Sandbox)`.
  - Panel Kanan Bawah: Tab `RINCIAN | AKTIVITAS` menampilkan hitungan jumlah invoice per status, total perubahan masuk, serta daftar transaksi terbaru.

### C. `02 - Daftar Tagihan, Catat Pembayaran & Simulasi Payment Sandbox` (`1440x900`)
- **Daftar Tagihan:** Filter `Kelas`, `Bulan`, `Jenis Biaya`, dan `Status` (`Belum Bayar`, `Cicilan`, `Lunas`, `Dibatalkan`).
- **Aksi Per Baris:** `Catat Bayar` (buka modal/drawer pembayaran tunai/transfer/cicilan dengan validasi `sisa tagihan`), `Buat Link Bayar` (aktif saat flag `online_payment_gateway` menyala), dan `Cetak Kuitansi` (untuk yang sudah ada pembayaran).
- **Layar Simulasi Payment Gateway (Sandbox):** Banner `SANDBOX` di atas, rincian tagihan & nominal `Rp`, serta 3 tombol simulasi hasil webhook idempoten: `Simulasi Bayar Berhasil`, `Simulasi Gagal`, dan `Simulasi Kedaluwarsa`.

### D. `03 - Absensi Cepat Guru Wali Kelas` (`teacher`, Mobile `390x844`)
- **Header Ringkas:** Nama kelas wali (`Kelas 7A • Tahun Ajaran 2026/2027`), pemilih tanggal (`Hari Ini, Asia/Jakarta`), serta **Banner SANDBOX** ringkas di atas jika fitur WA Gateway aktif dalam mode sandbox.
- **Kartu Status Singkat:** 1 kartu ringkas hitungan cepat (`Hadir`, `Sakit`, `Izin`, `Alpa` pada tanggal terpilih).
- **Daftar Siswa Action-First:** Semua siswa default `Hadir`. Tiap baris memiliki nama, NIS, dan kontrol tap `H | S | I | A` berukuran minimal `44px` (`R-03`) plus input catatan opsional bila tidak hadir.
- **Sticky Action Bar Bawah:** Tombol `Simpan Absensi` dan tombol `Kirim Laporan WA` (otomatis memilih siswa tidak hadir, menampilkan pratinjau pesan Bahasa Indonesia yang bisa diedit, peringatan duplikat bila sudah pernah dikirim hari ini, dan opsi fallback `Buka WhatsApp (wa.me)`).
- **Bottom Navigation Bar:** `Beranda`, `Absensi` (aktif), `Nilai`, `Log WA`.

---

## 3. Langkah Eksekusi FigCraft

1. Gambar frame di FigCraft secara berurutan: `00 - Design System`, `01 - Dashboard Bendahara`, `02 - Tagihan & Payment Sandbox`, dan `03 - Absensi Mobile Guru`.
2. Setelah selesai, jalankan **Delivery Gate `antislop`** untuk memastikan tidak ada kontras rendah, kontrol pasif, atau inkonsistensi sebelum lanjut ke layar Admin TU & Super Admin serta penyusunan `docs/DESIGN_SYSTEM.md`.

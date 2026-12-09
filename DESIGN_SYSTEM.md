# DESIGN_SYSTEM.md — Panduan Sistem Desain UI (MVP)

> **Sumber Kebenaran Visual:** `ui-design-mvp.figcraft` (Halaman `00 - Design System & Komponen` s.d. `07 - Super Admin`)
> **Status Verifikasi FigCraft:** `design.assert` seluruh dokumen lulus (`score: 100.0`, `high: 0`, `medium: 0`, `low: 0`).
> **Arah Desain & Dial:** Panel operasional dan keuangan sekolah multi-tenant (*clean minimalist* berbasis data terstruktur), **ENERGY 1 / RHYTHM 2 / MOTION 1**, **Light Mode saja untuk MVP**.

---

## 1. Prinsip & Konvensi Global

1. **Bahasa & Format:** 100% Bahasa Indonesia. Nominal rupiah memakai format `id-ID` tanpa desimal (`Rp 142.500.000`). Angka KPI, tabel, NIS, dan kode transaksi wajib memakai *tabular numerals* (`font-variant-numeric: tabular-nums` / `tnum`). Tanggal bisnis mengikuti zona waktu `Asia/Jakarta`.
2. **Penanda Sandbox (Wajib):** Selama integrasi pihak ketiga berjalan di mode sandbox/mock, seluruh layar operasional wajib menampilkan `SandboxBanner` atau badge `MODE SANDBOX • DATA DEMO` secara jelas.
3. **Aksesibilitas & Target Sentuh:**
   - Kontras teks minimal **WCAG AA `4.5:1`** untuk teks normal dan **`3:1`** untuk teks besar (`20px+` / `28px+`).
   - Pada tampilan mobile-first (`390×844` untuk Guru Wali Kelas & Login Mobile), seluruh kontrol interaktif utama (`AttendanceChip`, input, tombol *sticky action bar*, pemilih tanggal) memiliki tinggi minimal **`44px`**.
4. **Privasi UI:** Nomor WA wali murid pada layar log dan ringkasan pengiriman dimasking (contoh: `6281****7801`), dan tombol aksi pada invoice `void` dikunci (`Terkunci (Void)`).

---

## 2. Token Warna (`Tokens` Collection — Mode `Light`)

Seluruh warna di FigCraft terikat pada 20 variabel token berikut.

### 2.1 Permukaan, Teks & Garis Tepi
| Token FigCraft | Nilai Hex | Peran Penggunaan |
|---|---|---|
| `bg/canvas` | `#F4F6F9` | Kanvas aplikasi utama (meredam silau kerja lama) |
| `bg/surface` | `#FFFFFF` | Permukaan kartu, tabel, sidebar, drawer, dan modal |
| `bg/subtle` | `#F8FAFC` | Header tabel, latar input sekunder, ringkasan info dalam kartu |
| `border/default` | `#E2E8F0` | Garis tepi kartu, divider tabel, dan border kontrol `1px` |
| `text/primary` | `#0F172A` | Judul halaman, angka KPI, nilai tabel, dan teks utama |
| `text/secondary` | `#475569` | Label kapital kartu, subjudul, deskripsi, dan metadata (`>= 4.5:1` di atas `#FFFFFF` & `#F4F6F9`) |

### 2.2 Warna Merek (Biru Akademik)
| Token FigCraft | Nilai Hex | Peran Penggunaan |
|---|---|---|
| `brand/primary` | `#2563EB` | Tombol aksi utama (`Primary`), tab aktif, garis utama grafik, toggle ON |
| `brand/soft` | `#EFF6FF` | Latar item sidebar aktif, tombol sekunder (`Secondary`), baris terpilih |
| `brand/chart` | `#60A5FA` | Seri sekunder grafik batang dan garis tunggakan |
| `brand/chartSoft` | `#DBEAFE` | Area isian lembut di bawah sparkline dan track progres bar |

### 2.3 Status Semantik
| Status | Background Token | Text Token | Contoh Penggunaan |
|---|---|---|---|
| **Success** | `status/successBg` (`#DCFCE7`) | `status/successText` (`#166534`) | `Lunas`, `Aktif`, `Hadir (H)`, tren naik `+12,4%`, nomor WA valid |
| **Warning** | `status/warningBg` (`#FEF3C7`) | `status/warningText` (`#92400E`) | `Cicilan`, `Trial`, `Sakit (S)`, `SandboxBanner`, peringatan duplikat WA |
| **Info** | `status/infoBg` (`#E0F2FE`) | `status/infoText` (`#075985`) | `Izin (I)`, status integrasi Gateway |
| **Danger** | `status/dangerBg` (`#FEE2E2`) | `status/dangerText` (`#991B1B`) | `Belum Bayar`, `Ditangguhkan`, `Alpa (A)`, error validasi import/WA |
| **Neutral** | `status/neutralBg` (`#F1F5F9`) | `status/neutralText` (`#334155`) | `Dibatalkan`, `Lulus`, `Kedaluwarsa`, kuota & metadata netral |

### 2.4 Ekspor Tailwind CSS v4 (`@theme`)
Diambil langsung dari `variable.export` di FigCraft:

```css
@import "tailwindcss";

/* Tokens · Light */
@theme static {
  --color-canvas: #F4F6F9;
  --color-surface: #FFFFFF;
  --color-subtle: #F8FAFC;
  --color-default: #E2E8F0;
  --color-text-primary: #0F172A;
  --color-secondary: #475569;
  --color-brand-primary: #2563EB;
  --color-soft: #EFF6FF;
  --color-chart: #60A5FA;
  --color-chartsoft: #DBEAFE;
  --color-successbg: #DCFCE7;
  --color-successtext: #166534;
  --color-warningbg: #FEF3C7;
  --color-warningtext: #92400E;
  --color-infobg: #E0F2FE;
  --color-infotext: #075985;
  --color-dangerbg: #FEE2E2;
  --color-dangertext: #991B1B;
  --color-neutralbg: #F1F5F9;
  --color-neutraltext: #334155;
}
```

---

## 3. Tipografi, Spasi, Radius & Elevasi

### 3.1 Skala Tipografi (`Inter`)
Hanya memakai 5 ukuran huruf dan maksimal bobot `600` (`SemiBold`) untuk menjaga hierarki yang tenang dan konsisten:

| Peran | Ukuran | Bobot | Fitur / Catatan |
|---|---|---|---|
| **KPI Big Number** | `28px` | `SemiBold (600)` | Wajib `tnum` (contoh: `Rp 142.500.000`, `84,2%`) |
| **Page Title** | `20px` | `SemiBold (600)` | Judul halaman pada top bar & kartu auth |
| **Section / Card / Modal Title** | `16px` | `SemiBold (600)` | Judul drawer, header mobile, dan blok state |
| **Body / Table / Control** | `14px` | `Regular (400)` / `SemiBold (600)` | Isi tabel, teks tombol utama, input form |
| **Micro Label / Badge / Caption** | `12px` | `Regular (400)` / `SemiBold (600)` | Label kapital kartu (`PEMASUKAN SPP BULAN INI`), header kolom tabel, badge status, footer paginasi |

### 3.2 Grid Spasi & Skala Radius (`4px` Grid)
- **Spasi:** Kelipatan `4px` (`4, 8, 12, 16, 20, 24, 28, 32, 40px`). Padding kartu standar `20px`–`24px` (desktop) dan `12px`–`16px` (mobile).
- **Skala Radius (Hierarki R-11):**
  - `8px`: Tombol, input teks, chip filter, tab segmen, `AttendanceChip`.
  - `12px`: Panel ringkasan di dalam kartu/drawer, kartu baris siswa mobile, blok error/info.
  - `16px`: Kartu utama (`KpiCard`, `DataTable`, kartu login, drawer, modal simulasi).
  - `999px` (Pill): Khusus `StatusBadge`, avatar inisial, dan saklar toggle (`Switch`).

### 3.3 Elevasi (Bayangan Netral Selektif)
- **Kartu & Tabel Permukaan:** `0px 2px 8px rgba(15, 23, 42, 0.04)` (`#0F172A0A`) + border `1px solid #E2E8F0`.
- **Drawer, Modal & Kartu Fokus:** `0px 4px 16px rgba(15, 23, 42, 0.08)` (`#0F172A14`) + border `1px solid #E2E8F0`.

---

## 4. Katalog Komponen UI (`components/ui/`)

Seluruh komponen berikut tersedia sebagai *Component / Component Set* di halaman `00 - Design System & Komponen`:

| Komponen | Varian / Properti | Spesifikasi Inti |
|---|---|---|
| **`StatusBadge`** | `Status`: `Lunas`, `Cicilan`, `BelumBayar`, `Dibatalkan`, `Sandbox` • Prop: `Label` | Pill (`999px`), padding `4px 12px`, teks `12px SemiBold` |
| **`Button`** | `Variant`: `Primary`, `Secondary`, `Outline`, `Danger` • Prop: `Label` | Radius `8px`, padding `8px 16px`, teks `14px SemiBold`, tinggi `>= 44px` untuk aksi utama/mobile |
| **`SandboxBanner`** | `Format`: `Desktop`, `Compact` | Latar `status/warningBg`, badge pill `SANDBOX` (`#92400E`), teks pengingat simulasi Rp 0 |
| **`SegmentedTabs`** | 6 tab waktu (`HARI INI` s.d. `RENTANG TANGGAL`) | Wadah `bg/subtle`, radius `8px`, tab aktif `bg/surface` dengan teks `brand/primary` |
| **`AttendanceChip`** | `Status`: `Hadir`, `Sakit`, `Izin`, `Alpa`, `Inactive` • Prop: `Letter` | Ukuran tetap `44×44px` (`R-03`), radius `8px`, huruf `14px SemiBold` |
| **`SidebarNavItem`** | Slim Icon-Only (`72px` desktop) | Ikon vektor geometris `20×20px` dalam tombol `44×44px`, aktif memakai `brand/soft` + `brand/primary` |

---

## 5. Blok State UI Wajib (`antislop` R-27)

Setiap modul berbasis data (`DataTable`, `KpiCard`, `Log WA`, `Daftar Sekolah`) wajib menangani tiga state berikut:

1. **Empty State:** Ikon dokumen geometris di dalam kotak `48×48px` (`bg/subtle`), judul `Belum ada tagihan untuk filter terpilih`, deskripsi singkat, dan satu tombol CTA aksi kontekstual (`Generate Tagihan Bulan Ini`).
2. **Loading Skeleton:** Label status (`Memuat ringkasan dan daftar tagihan...`) disertai blok placeholder netral (`#E2E8F0` & `#F1F5F9`, radius `8px`) tanpa *shimmer* berlebihan.
3. **Error State:** Kartu dengan border `border/default`, ikon peringatan dalam kotak `status/dangerBg` (`48×48px`), judul merah `status/dangerText` (`Gagal memuat data tagihan`), penjelasan singkat, dan tombol pemulihan (`Muat Ulang Data`).

---

## 6. Inventaris Layar di `ui-design-mvp.figcraft`

| Halaman FigCraft | Peran | Viewport | Isi Utama |
|---|---|---|---|
| `00 - Design System & Komponen` | Semua | Desktop | Token warna, tipografi, radius, 5 component set, dan Empty/Loading/Error state |
| `01 - Dashboard Bendahara` | `treasurer` | `1440×900` | Slim sidebar, topbar sandbox, segmented tabs, grid 2×2 KPI, tren tahunan, komposisi metode bayar, rincian/aktivitas |
| `02 - Tagihan & Payment Sandbox` | `treasurer` | `1440×900` | `02A`: Tabel tagihan + drawer `Catat Pembayaran`; `02B`: Layar simulasi webhook idempoten (`Berhasil`, `Gagal`, `Kedaluwarsa`) |
| `03 - Absensi Mobile Guru` | `teacher` | `390×844` | `03A`: Absensi cepat default Hadir (`H\|S\|I\|A` `44px`); `03B`: Pratinjau WA + peringatan duplikat + fallback `wa.me` |
| `04 - Login & Auth` | Semua | `1440×900` & `390×844` | `04A` (Desktop) & `04B` (Mobile): Form login Supabase Auth multi-tenant + badge sandbox + akses peran demo |
| `05 - Admin TU (Master Data & Import Excel)` | `school_admin` | `1440×900` | Tabel siswa lengkap dengan `parent_wa_number` & status kuota + drawer `Import Siswa via Excel` (validasi per baris & atomik) |
| `06 - Input Nilai & Kirim WA` | `teacher` | `390×844` | `06A`: Form input nilai per mapel/jenis/judul; `06B`: Pratinjau ringkasan nilai Bahasa Indonesia + `WA Gateway` / `wa.me` |
| `07 - Super Admin` | `super_admin` | `1440×900` | Strip ringkasan lintas tenant, tabel sekolah (`active`, `trial`, `suspended`, `expired`), panel saklar `feature_flags` & `audit_logs` |

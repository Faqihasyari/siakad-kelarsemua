# PRD — Product Requirements Document (MVP)

Ruang lingkup Minimum Viable Product agar sistem cepat siap didemokan dan fokus pada masalah utama sekolah: administrasi siswa, penagihan SPP, absensi harian, nilai sederhana, dan komunikasi ke wali murid lewat WhatsApp.

Rujukan: `CLAUDE.md` (aturan), `docs/DATABASE.md` (skema), `docs/TASKS.md` (urutan kerja).

## 1. Prinsip MVP

1. **Multi-tenant dari hari pertama:** satu codebase, banyak sekolah, isolasi `school_id` ketat.
2. **Biaya Rp 0 di awal:** semua integrasi berbayar (Payment Gateway, WA Gateway) berjalan di **mode Sandbox / Mock / Simulasi**, sehingga bisa didemokan tanpa langganan.
3. **Siap production tanpa ubah kode:** peralihan sandbox → production cukup lewat konfigurasi `.env` (lihat `CLAUDE.md` bagian 5).
4. **Demo-able:** setiap fitur yang butuh pihak ketiga punya jalur simulasi yang terlihat dan dapat diuji.

## 2. Daftar Peran (Roles)

| Role | Perangkat | Hak akses & tanggung jawab utama |
|---|---|---|
| `super_admin` | Desktop | Pemilik SaaS. Membuat akun sekolah, mengatur status langganan & kuota siswa, menyalakan/mematikan `feature_flags`. Satu-satunya peran lintas sekolah. |
| `school_admin` | Desktop | Staf Tata Usaha. Mengelola tahun ajaran, kelas, mata pelajaran, guru, siswa, import Excel/CSV, kenaikan kelas. Dapat melihat/mengisi absensi dan nilai semua kelas, serta mengirim laporan WA. |
| `treasurer` | Desktop | Bendahara/Yayasan. Jenis tagihan, generate tagihan massal, catat pembayaran, buat link bayar (sandbox), kuitansi, laporan pemasukan & tunggakan. |
| `teacher` | Mobile-first | Guru/Wali kelas. Input absensi & nilai untuk **kelas yang ia wali**, melihat rekap, dan mengirim laporan absensi/nilai ke WA wali murid untuk siswa kelasnya. |

### Matriks akses ringkas

| Modul | super_admin | school_admin | treasurer | teacher |
|---|:-:|:-:|:-:|:-:|
| Sekolah, langganan, feature flags | ✅ | ❌ | ❌ | ❌ |
| Master data (tahun ajaran, kelas, guru, siswa, mapel) | ❌ | ✅ CRUD | 👁 lihat siswa | 👁 siswa kelasnya |
| Tagihan & pembayaran | ❌ | 👁 lihat | ✅ | ❌ |
| Absensi | ❌ | ✅ | ❌ | ✅ kelas wali |
| Nilai | ❌ | ✅ | ❌ | ✅ kelas wali |
| Kirim laporan WA (absensi/nilai) | ❌ | ✅ | ❌ | ✅ kelas wali |
| Log WA | ❌ | ✅ semua | ❌ | 👁 yang ia kirim |

## 3. Fitur Inti MVP (In-Scope)

### Modul 1 — Super Admin & Onboarding Sekolah
- CRUD `schools`; pembuatan akun `school_admin` pertama.
- Kuota siswa (`max_students`) — penambahan/import siswa ditolak bila kuota terlampaui.
- Status langganan: `trial`, `active`, `suspended`, `expired`.
- Saklar `feature_flags` per sekolah: `whatsapp_notification`, `online_payment_gateway`, `tahfidz_module`, `ppdb_online` (dua terakhir hanya placeholder, belum ada modulnya).
- Daftar sekolah menampilkan jumlah siswa dan status langganan.

### Modul 2 — Master Data Akademik
- Tahun ajaran (hanya satu aktif per sekolah), kelas/rombel dengan wali kelas, data guru/staf.
- Data siswa: NIS, nama, kelas, status (`active`/`graduated`/`inactive`), nama wali, **`parent_wa_number`** (dinormalisasi ke format `62xxxxxxxxxx`).
- **Mata pelajaran** (`subjects`) per sekolah, diperlukan untuk modul Nilai.
- Import siswa via CSV/Excel (template unduhan, validasi baris, laporan error per baris, atomik: semua berhasil atau tidak ada yang tersimpan).
- Kenaikan kelas massal antar tahun ajaran.

### Modul 3 — Keuangan & Tagihan SPP
- Jenis biaya (SPP bulanan, uang buku, uang kegiatan, dll.).
- Generate tagihan massal per kelas atau seluruh siswa aktif untuk bulan tertentu; **tidak membuat duplikat** bila dijalankan dua kali.
- Pencatatan pembayaran tunai/transfer manual; mendukung cicilan (`partial`).
- Kuitansi digital siap cetak/PDF.
- Dasbor pemasukan dan daftar tunggakan.
- **Pembayaran online (sandbox):** bendahara membuat *payment link* untuk tagihan lewat adapter Payment Gateway. Di mode sandbox/mock tersedia halaman simulasi "Bayar Berhasil / Gagal / Kedaluwarsa" yang memicu webhook internal. Aktif hanya jika flag `online_payment_gateway` menyala. Pembayaran yang berhasil tercatat otomatis lewat webhook (idempoten).

### Modul 4 — Absensi Digital Siswa
- Form absensi cepat ramah HP: Hadir, Sakit, Izin, Alpa + catatan singkat; default semua "Hadir", guru hanya mengubah yang tidak hadir.
- Satu catatan per siswa per tanggal (dapat diedit di hari yang sama oleh guru; koreksi hari lain oleh `school_admin`).
- Rekap bulanan per siswa/kelas; ekspor CSV/Excel.

### Modul 5 — Nilai Siswa (sederhana)
- Input nilai per **siswa × mata pelajaran × jenis penilaian**: `assignment` (tugas), `quiz` (ulangan), `exam` (ujian).
- Satu entri memiliki judul (mis. "Ulangan Bab 3"), nilai, nilai maksimum (default 100), tanggal, semester, dan catatan.
- Input cepat per kelas: pilih mapel + jenis + judul, lalu isi nilai seluruh siswa dalam satu tabel (mobile-friendly).
- Rekap nilai per siswa dan per kelas; ekspor CSV/Excel.
- Bukan e-Rapor: tidak ada bobot, predikat, deskripsi kompetensi, atau cetak rapor.

### Modul 6 — Teruskan Laporan ke WhatsApp Wali Murid
Dua jalur pengiriman, dipilih otomatis berdasarkan konfigurasi:

| Jalur | Kapan dipakai | Perilaku |
|---|---|---|
| **A. WA Gateway (adapter)** | Flag `whatsapp_notification` aktif | Di **sandbox/mock**: pesan **tidak benar-benar terkirim**; sistem membuat `wa_logs` dengan `mode=sandbox`, `status=sent` (simulasi) dan menampilkan pratinjau pesan. Di production: dikirim lewat provider sungguhan. |
| **B. Fallback link `wa.me`** | Selalu tersedia, gratis | Sistem menyusun pesan otomatis dan membuka `https://wa.me/<nomor>?text=<pesan ter-encode>`. Pengirim menekan "Kirim" sendiri di aplikasi WhatsApp. Log berstatus `link_generated`, lalu dapat ditandai `manual_sent`. |

Kebutuhan fungsional:
1. **Laporan Absensi harian:** dari halaman absensi, pilih satu/beberapa/semua siswa (default: yang tidak hadir) lalu "Kirim ke WA Wali".
2. **Laporan Nilai siswa:** dari halaman nilai, kirim ke WA wali untuk satu siswa, dengan filter mapel dan rentang tanggal/semester.
3. **Pratinjau & edit pesan** sebelum dikirim; template tetap otomatis terisi.
4. Pengiriman massal berjalan berurutan dengan jeda (`WA_SEND_DELAY_MS`) dan melaporkan sukses/gagal per siswa.
5. Siswa tanpa nomor valid ditandai "Nomor belum diisi/valid" dan dilewati.
6. Mencegah duplikat tidak sengaja: peringatan jika laporan absensi siswa yang sama pada tanggal yang sama sudah pernah dikirim.
7. Halaman **Log WA**: tanggal, siswa, jenis, jalur (`gateway`/`wa_me`), mode, status, pengirim; nomor dimasking.
8. Banner "SANDBOX" terlihat di semua layar pengiriman bila mode sandbox/mock.

**Contoh template pesan (Bahasa Indonesia, bisa disesuaikan):**

```
Yth. Bapak/Ibu {parent_name},

Laporan kehadiran ananda {student_name} ({class_name})
Tanggal: {date}
Status: {status_label}
Catatan: {notes}

Terima kasih.
{school_name}
```

```
Yth. Bapak/Ibu {parent_name},

Laporan nilai ananda {student_name} ({class_name})
Periode: {period}

{subject}: {title} — {score}/{max_score} ({type_label})
...

Terima kasih.
{school_name}
```

## 4. Aturan Bisnis Penting

- `school_id` tidak pernah berasal dari input client (lihat `CLAUDE.md` 3.1).
- Sekolah `suspended`/`expired` tidak dapat memakai fitur operasional apa pun, termasuk mengirim WA dan menerima webhook pembayaran.
- Invoice `void` tidak dapat dibayar; invoice `paid` tidak dapat dibayar lagi; `paid_amount` tidak boleh melebihi `amount`.
- Nomor WA disimpan ternormalisasi: `08123…` → `628123…`, `+62…` → `62…`; selain itu dianggap tidak valid.
- Tahun ajaran aktif dipakai sebagai default pada kelas, nilai, dan tagihan.
- Semua tanggal absensi mengikuti zona waktu `Asia/Jakarta`.

## 5. Mode Sandbox: Definisi "Selesai"

| Integrasi | Sandbox/Mock harus bisa… |
|---|---|
| Payment Gateway | Membuat payment link; membuka halaman simulasi; memicu webhook sukses/gagal/kedaluwarsa; menghasilkan `payments` + update `invoices` yang benar; aman diulang (idempoten). |
| WA Gateway | Menerima permintaan kirim, menyimpan `wa_logs` dengan `mode=sandbox`, mengembalikan status simulasi tanpa panggilan jaringan ke provider. |
| `wa.me` | Menghasilkan link valid dengan pesan ter-encode (karakter Indonesia, baris baru). |
| Peralihan | Ubah `.env` ke production **tanpa perubahan kode**; startup menolak konfigurasi production yang tidak lengkap. |

## 6. Batasan MVP (Out-of-Scope — Jangan Dibuat Dulu)

- Portal login orang tua/wali.
- Payment Gateway **production** (Midtrans/Xendit/Mayar sungguhan) dan WA Gateway **production** — hanya adapter + sandbox/mock; provider sungguhan baru diaktifkan setelah ada sekolah berlangganan.
- Pengiriman WA otomatis terjadwal/tanpa aksi pengguna (semua pengiriman dipicu manual).
- Pesan WA dua arah / menerima balasan wali.
- e-Rapor, kurikulum, bobot nilai & predikat, e-Learning/ujian online, penggajian guru.
- Modul `tahfidz_module` dan `ppdb_online` (hanya flag placeholder).
- Penugasan guru per mata pelajaran (guru mapel non-wali) — MVP hanya wali kelas.

## 7. Asumsi (Mohon Dikoreksi Jika Salah)

1. Pada MVP, guru hanya dapat mengisi absensi/nilai untuk kelas yang ia jadi wali kelasnya; `school_admin` dapat untuk semua kelas.
2. Pembayaran lewat gateway hanya dibuatkan link oleh bendahara (tidak ada portal wali); link dapat disalin/dibagikan manual.
3. Mata uang rupiah bulat (tanpa desimal).
4. Satu sekolah memakai satu provider WA/payment yang sama dengan konfigurasi global aplikasi (belum ada kredensial per sekolah).

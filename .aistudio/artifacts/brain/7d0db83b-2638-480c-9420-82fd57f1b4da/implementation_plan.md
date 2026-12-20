# Rencana Pembaruan — Revault Build Log (Read-Only Public Showcase)

Rencana ini merapikan **Revault Build Log** menjadi showcase pengembangan publik yang sepenuhnya read-only, menutup pendaftaran akun publik, memperkuat akses admin dengan allowlist `ADMIN_EMAILS`, mengunci seluruh viewer terminal menjadi 100% read-only, serta memusatkan konfigurasi server dan worker di `.env`.

---

## Keputusan yang Sudah Dikonfirmasi

- **Allowlist `ADMIN_EMAILS`**: Akses `/api/admin/*` dan halaman Admin tetap memakai verifikasi JWT Supabase, ditambah lapisan allowlist email dari variabel `.env` `ADMIN_EMAILS` (dipisahkan koma, tidak sensitif huruf besar/kecil). Akun Supabase yang tidak terdaftar akan ditolak dengan pesan akses ditolak (`403`).
- **WebSocket Viewer 100% Read-Only**: Semua koneksi viewer ke `/ws/terminal` (termasuk pemilik proyek/admin) dibuat read-only sepenuhnya. Jalur kirim input `stdin` ke agen dihapus sehingga viewer hanya menerima stream output.
- **Pertahankan Manajemen Integrasi di Admin UI**: Tab Integrasi & API Key di Admin tetap aktif agar admin yang sudah login dapat membuat/mencabut key `bl_live_...`, memantau status webhook, dan mengelola proyek, dengan catatan jelas bahwa secret utama diatur melalui `.env`.

---

## Alur Arsitektur Setelah Pembaruan

```text
Pengunjung Publik                         Admin (Email di ADMIN_EMAILS)
       │                                              │
       │ HTTPS (Read-Only)                            │ Login Supabase (Tanpa Sign Up)
       │ WS Viewer (100% Read-Only)                   │ Bearer JWT + Cek ADMIN_EMAILS
       ▼                                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   Server Express + WebSocket                         │
│  • Endpoint publik read-only & redaksi secret (redactSecrets)        │
│  • Endpoint /api/admin/* (verifySupabaseUser + ADMIN_EMAILS)         │
│  • Ingest server-side: POST /api/v1/events & WS ?mode=ingest         │
│    (menggunakan Authorization: Bearer bl_live_...)                   │
└──────────────────────────────────────────────────────────────────────┘
                                ▲
                                │ Secret utama dari .env
                       Worker / Terminal Agent
                (BUILDLOG_URL, BUILDLOG_SLUG, BUILDLOG_API_KEY)
```

---

## Cakupan Perubahan

1. **Hapus Sign Up Publik & Tambah Allowlist `ADMIN_EMAILS`**
   - Menghapus mode pendaftaran (`signup`), input `displayName`, tombol toggle, dan panggilan `sb.auth.signUp(...)` dari halaman Sign In. Menyisakan form login email/password khusus admin.
   - Memastikan tidak ada tautan, tombol, atau teks ajakan *Sign up* / *Create account* di seluruh antarmuka (Navbar, Sign In, App, Dokumentasi).
   - Menambahkan pembacaan `ADMIN_EMAILS` pada konfigurasi server dan menegakkannya di middleware `requireAdmin` untuk seluruh endpoint `/api/admin/*` (dan status sesi admin di endpoint auth bila relevan, agar UI menampilkan pesan ditolak yang jelas).
   - Menambahkan catatan di halaman Dokumentasi dan README bahwa pendaftaran publik juga wajib dimatikan di **Supabase Auth Dashboard**, dan akun admin dibuat secara manual di sana.

2. **Rapikan Penampil Terminal Publik (Display-Only) & Kunci WebSocket**
   - Mengubah `/ws/terminal` mode viewer menjadi 100% read-only untuk semua koneksi (termasuk owner): setiap pesan masuk dari viewer langsung ditolak dan jalur penerusan `stdin` dihapus.
   - Mempertahankan fitur penampil terminal read-only yang ada (pause/resume, auto-scroll, pencarian, filter sesi, fullscreen, dan tampilan dark `#060607`).
   - Memperjelas indikator pengunjung dengan label `Live Feed · Read-Only`, tampilan kosong (*empty state*) yang rapi saat belum ada stream aktif, serta waktu pembaruan terakhir.

3. **Integrasi Server-Side, Catatan Admin UI, & Dokumentasi `.env`**
   - Menambahkan catatan ringkas pada tab Integrasi di Admin UI bahwa konfigurasi secret utama (`GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_SECRET`, `ADMIN_EMAILS`) dikelola melalui `.env`.
   - Merapikan `.env.example` dengan dokumentasi lengkap variabel server (`PORT`, `NODE_ENV`, `APP_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `ADMIN_EMAILS`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `ENCRYPTION_SECRET`, `HEARTBEAT_TIMEOUT_SECONDS`, `GEMINI_API_KEY` opsional) dan variabel worker/agen (`BUILDLOG_URL`, `BUILDLOG_SLUG`, `BUILDLOG_API_KEY`, `BUILDLOG_AGENT`, `BUILDLOG_BRANCH`).
   - Memperbarui `README.md` dan `DocsPage.tsx` dengan panduan mematikan Sign Up di Supabase, mengisi `ADMIN_EMAILS`, serta contoh ringkas menjalankan `scripts/terminal-agent.ts` dan mengirim event backend ke `POST /api/v1/events` memakai `.env`.
   - Mengaudit kode frontend dan respons API publik untuk memastikan tidak ada secret server yang memakai prefix `VITE_`, direferensikan di kode klien, atau bocor pada endpoint publik.

---

## Ringkasan Keamanan yang Akan Diterapkan

- **Proteksi admin berlapis**: Hanya akun Supabase valid yang email-nya tercantum di `ADMIN_EMAILS` yang dapat mengakses `/api/admin/*`, selain pendaftaran publik ditutup di UI maupun Supabase Dashboard.
- **Isolasi terminal total**: Tidak ada satu pun koneksi viewer WebSocket (publik maupun owner) yang dapat mengirim `stdin` ke agen; seluruh output tetap melewati `redactSecrets` sebelum disimpan dan disiarkan.
- **Pemisahan secret klien dan server**: Hanya URL dan anon key Supabase yang berawalan `VITE_`; seluruh kredensial sensitif, webhook secret, kunci enkripsi, dan API key agen tetap berada di server/`.env`.

---

## Verifikasi Akhir

- Pemeriksaan otomatis seluruh kode klien untuk memastikan tidak ada sisa `signUp` atau kebocoran secret `VITE_*`.
- Build produksi (`compile_applet`) dan pengecekan TypeScript (`lint_applet`) dijalankan bersamaan, diikuti restart server dan smoke test endpoint utama (`/`, `/signin`, `/docs`, `/api/health`, dan pengecekan `401` pada `/api/admin/overview` tanpa token).
- Tampilan dan tata letak tema **ArtCraft** yang ada dipertahankan tanpa perubahan struktur penempatan komponen.

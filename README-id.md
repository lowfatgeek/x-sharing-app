# Halaman Resource Share-to-Unlock

> Versi bahasa Inggris tersedia di [README.md](README.md).

Aplikasi web pribadi yang di-host sendiri untuk membagikan resource digital dengan alur share-to-unlock berbasis kepercayaan di X (Twitter). Pemilik dapat menerbitkan file unduhan atau link ke halaman eksternal sebanyak apa pun melalui panel admin yang ramah ponsel, dengan penyimpanan SQLite dan object storage kompatibel S3 (seperti Contabo Object Storage).

---

## Daftar Isi

- [Fitur](#fitur)
- [Arsitektur & Stack Teknologi](#arsitektur--stack-teknologi)
- [Struktur Proyek](#struktur-proyek)
- [Environment Variable](#environment-variable)
- [Penyiapan Object Storage (Contabo / Kompatibel S3)](#penyiapan-object-storage-contabo--kompatibel-s3)
- [Pengembangan Lokal](#pengembangan-lokal)
- [Pengujian](#pengujian)
- [Deployment](#deployment)
  - [Opsi 1: Deploy di EasyPanel (Direkomendasikan)](#opsi-1-deploy-di-easypanel-direkomendasikan)
  - [Opsi 2: Deploy dengan Docker](#opsi-2-deploy-dengan-docker)
- [Pengaturan Awal](#pengaturan-awal)
- [Operasional, Backup & Keamanan](#operasional-backup--keamanan)
- [Pemecahan Masalah](#pemecahan-masalah)

---

## Fitur

- **Galeri Publik (`/`)**: Menampilkan seluruh resource berstatus `published` (terbaru lebih dulu) dengan gambar cover 16:9, judul, tagline, dan baris meta. Resource berstatus `draft` tidak pernah muncul di halaman publik. Berfungsi penuh tanpa JavaScript di browser.
- **Halaman Resource (`/r/[slug]`)**:
  - Kartu unlock tiga langkah: **Repost my post**, **Follow me on X**, dan **Paste the post link**.
  - Memvalidasi URL status X/Twitter yang ditempel terhadap handle X pemilik pada pengaturan (`x.com` atau `twitter.com`).
  - Berfungsi baik **tanpa JavaScript** (submit form `POST` + pengalihan Post-Redirect-Get) maupun **dengan JavaScript** (transisi di tempat + pengumuman `role="status"`).
  - URL tujuan maupun link unduhan file **tidak pernah** dirender ke dalam HTML atau skrip selama resource masih terkunci.
  - Mengingat pengunjung yang sudah membuka resource selama 1 tahun lewat cookie pihak pertama `HttpOnly` yang anonim (`visitor_id`).
  - Bagian opsional: **What's inside** (maksimal 6 item), **Preview image** beserta caption, **Usage note** yang bisa dilipat, serta hingga 3 **More resources**.
  - Tag Open Graph, Twitter Card, URL kanonik, dan `/favicon.svg` dinamis bawaan.
- **Unduhan File Privat (`/r/[slug]/download`)**: Memeriksa catatan unlock pengunjung, lalu mengirim redirect `302` ke signed URL S3 berumur 5 menit dengan `Content-Disposition: attachment` dan nama file aslinya.
- **Dashboard Admin (`/login`, `/admin`, `/admin/new`, `/admin/[id]/edit`, `/admin/settings`)**:
  - Sesi login dilindungi password dan disimpan di volume persisten (bertahan lintas restart/redeploy container; mengubah `ADMIN_PASSWORD` langsung membatalkan semua sesi aktif).
  - Membuat, mengedit, mempublikasikan/menarik publikasi, dan menghapus resource (`link` atau `file` hingga 1 GB).
  - Upload langsung dari browser ke S3 lewat presigned URL `PUT` berumur 1 jam lengkap dengan bilah progres, tombol `RETRY` saat gagal, verifikasi ulang di server (tipe, magic bytes, dan batas ukuran), serta pembersihan otomatis objek yang diganti, dihapus, atau tidak terpakai (>24 jam).
  - Statistik per resource: jumlah kunjungan (tidak menghitung sesi admin dan bot/crawler pratinjau link) serta jumlah unlock unik per pengunjung.
  - Pengaturan nama situs, brand mark 1–2 karakter, handle X, teks pengantar galeri, dan warna aksen (divalidasi kontrasnya minimal `4.5:1` terhadap `#080808`).

---

## Arsitektur & Stack Teknologi

```text
Browser ──HTTPS──► Reverse Proxy (Traefik / EasyPanel) ──► Server Node Astro (:4321)
   │                                                          ├─ /                    Galeri publik
   │                                                          ├─ /r/[slug]            Halaman resource & unlock
   │                                                          ├─ /r/[slug]/download   Redirect unduhan setelah unlock
   │                                                          ├─ /login               Login admin
   │                                                          ├─ /admin/*             CRUD admin & pengaturan
   │                                                          ├─ /healthz             Pemeriksaan kesehatan layanan
   │                                                          └─ Volume (/app/data)   app.db, sessions/, backups/
   │
   └── Upload PUT langsung & muat gambar publik ───────► Object Storage Kompatibel S3
                                                              ├─ S3_BUCKET_IMAGES (baca publik)
                                                              └─ S3_BUCKET_FILES  (privat)
```

| Lapisan | Teknologi |
|---|---|
| Framework | Astro (`output: 'server'`), `@astrojs/node` (mode standalone) |
| Backend | Astro Actions (`src/actions/index.ts`) + Astro Middleware (`src/middleware.ts`) |
| Validasi | Zod (`src/lib/validation.ts`) |
| Database | SQLite + Drizzle ORM (`drizzle-orm`, `better-sqlite3`) |
| Object Storage | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` |
| Sesi | Session bawaan Astro dengan driver filesystem dinamis (`DATA_DIR/sessions`) |
| Font | Self-hosted subset latin `Space Grotesk` (700) & `DM Sans` (400, 500, 600) |
| Pengujian | Vitest + Playwright |
| Runtime | Node.js 24 LTS |

---

## Struktur Proyek

```text
.
├── astro.config.mjs              # Konfigurasi SSR Astro, adapter Node, sesi, skema env, hook startup
├── drizzle.config.ts             # Konfigurasi Drizzle Kit
├── drizzle/                      # File migrasi SQL SQLite hasil generate
├── Dockerfile                    # Multi-stage build Docker untuk produksi
├── .env.example                  # Contoh environment variable
├── src/
│   ├── actions/index.ts          # Action untuk auth, unlock, upload S3, CRUD resource, dan pengaturan
│   ├── assets/fonts/             # File font woff2 subset latin self-hosted
│   ├── components/               # Komponen Astro (header, footer, kartu, ResourceForm, ErrorView)
│   ├── layouts/BaseLayout.astro  # Shell HTML, token aksen dinamis, tag OG/Twitter, favicon
│   ├── lib/
│   │   ├── auth.ts               # Verifikasi password timing-safe, token sesi, rate limiter IP
│   │   ├── db/                   # Skema Drizzle, migrasi + backup pra-migrasi, seluruh query SQL
│   │   ├── env.ts                # Validasi dan nilai bawaan environment variable saat runtime
│   │   ├── session-driver.mjs    # Driver penyimpanan sesi berbasis DATA_DIR saat runtime
│   │   ├── startup.ts            # Urutan mulai: direktori, migrasi DB, cek bucket S3, pembersihan harian
│   │   ├── storage.ts            # Presigned upload/download S3, verifikasi objek, hapus & cleanup
│   │   └── validation.ts         # Aturan link post X, slugify, cek kontras WCAG, skema Zod
│   ├── middleware.ts             # Header keamanan/CSP, penjaga admin, cookie visitor_id, PRG unlock
│   ├── pages/                    # Rute publik, rute admin, /healthz, /robots.txt, /favicon.svg
│   ├── scripts/                  # Peningkatan progresif sisi klien (unlock, admin-list, resource-form)
│   └── styles/tokens.css         # Token sistem desain (tema gelap Amber Slate)
└── tests/
    ├── unit.test.ts              # Tes unit validasi, slug, kontras, URL, dan skema
    ├── data.test.ts              # Tes integrasi SQLite + Drizzle
    ├── storage.test.ts           # Tes layanan storage dengan driver memori
    ├── e2e.spec.ts               # Tes E2E Playwright terhadap server produksi hasil build
    └── helpers/mock-s3-server.ts # Mock HTTP S3 lokal untuk pengujian E2E
```

---

## Environment Variable

Semua rahasia dibaca **hanya saat runtime** dan tidak pernah dimasukkan ke dalam image Docker.

| Variabel | Wajib | Bawaan | Keterangan |
|---|---|---|---|
| `ADMIN_PASSWORD` | Ya | — | Password untuk `/login`. Mengubah nilai ini membatalkan seluruh sesi admin yang masih aktif. |
| `SITE_URL` | Ya | `http://localhost:4321` (fallback helper URL) | URL origin publik (misalnya `https://resources.example.com`). Dipakai untuk URL kanonik, tag OG, dan pemeriksaan same-origin Astro di belakang reverse proxy. |
| `S3_ENDPOINT` | Ya | — | URL endpoint kompatibel S3 (misalnya `https://sin1.contabostorage.com`). |
| `S3_ACCESS_KEY_ID` | Ya | — | Access key ID object storage. |
| `S3_SECRET_ACCESS_KEY` | Ya | — | Secret access key object storage. |
| `S3_BUCKET_IMAGES` | Ya | — | Nama bucket untuk gambar cover dan preview (**harus bisa dibaca publik**). |
| `S3_BUCKET_FILES` | Ya | — | Nama bucket untuk file resource unduhan (**harus tetap privat**). |
| `DATA_DIR` | Tidak | `/app/data` (Linux) / `.data` (Windows) | Direktori penyimpanan `app.db`, `sessions/`, dan `backups/`. |
| `HOST` | Tidak | `0.0.0.0` | Alamat host tempat server HTTP mengikat port. |
| `PORT` | Tidak | `4321` | Port server HTTP. |

> **Penting:** Aplikasi mewajibkan `ADMIN_PASSWORD`, `SITE_URL`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_IMAGES`, dan `S3_BUCKET_FILES` terisi saat startup. Jika salah satu bucket tidak ada atau gagal merespons, server akan mencatat error ke log dan menolak untuk berjalan.

---

## Penyiapan Object Storage (Contabo / Kompatibel S3)

1. **Pilih endpoint wilayah terdekat** (contoh untuk Contabo):
   - Singapura: `https://sin1.contabostorage.com`
   - Uni Eropa: `https://eu2.contabostorage.com`
   - Amerika Serikat: `https://usc1.contabostorage.com`
2. **Buat dua bucket** (misalnya `images` dan `files`):
   - `S3_BUCKET_IMAGES` (`images`): Terapkan **bucket policy baca publik** agar browser pengunjung memuat gambar cover dan preview langsung dari object storage.
   - `S3_BUCKET_FILES` (`files`): Biarkan **privat** (tanpa akses baca publik). File hanya dibagikan melalui presigned download URL berumur 5 menit setelah unlock.
3. **Konfigurasi CORS di kedua bucket**:
   Karena form admin mengunggah gambar dan file langsung dari browser menggunakan presigned `PUT`, **kedua bucket** harus mengizinkan permintaan `PUT` dari origin `SITE_URL`:

   ```json
   [
     {
       "AllowedOrigins": ["https://resources.example.com"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   > **Saran:** Sebelum peluncuran, uji langsung upload dari browser ke bucket sungguhan (Skenario 0): unggah gambar cover dan file uji dari `/admin/new`, pastikan file bisa diunduh dengan nama aslinya setelah unlock, pastikan URL langsung bucket file mengembalikan `403`/`AccessDenied`, dan pastikan menghapus resource ikut menghapus kedua objek di storage.

---

## Pengembangan Lokal

### Prasyarat

- Node.js 24 LTS (`node -v`)
- npm

### 1. Pasang dependensi

```bash
npm install
```

### 2. Siapkan environment

```bash
cp .env.example .env
```

Isi `.env` dengan kredensial S3 lokal/staging, nama bucket, `ADMIN_PASSWORD`, dan `SITE_URL=http://localhost:4321`.

> **Mengembangkan UI tanpa S3?** Anda dapat melewati pemeriksaan bucket saat `astro dev` sementara dengan `SKIP_S3_STARTUP_CHECK=true npm run dev` (upload gambar/file dan verifikasi bucket tetap membutuhkan S3 yang aktif).

### 3. Jalankan server pengembangan

```bash
npm run dev
```

Buka `http://localhost:4321` untuk galeri atau `http://localhost:4321/login` untuk panel admin.

### 4. Migrasi database

Migrasi SQL Drizzle berada di `drizzle/`. Jika Anda mengubah `src/lib/db/schema.ts`, buat migrasi baru sebelum build:

```bash
npm run db:generate
```

Migrasi dijalankan otomatis saat aplikasi mulai (`src/lib/startup.ts`). Jika ada migrasi yang tertunda pada database yang sudah ada, aplikasi membuat salinan backup atomik di `DATA_DIR/backups/` (menyimpan 5 salinan terbaru) sebelum memigrasi.

### 5. Build dan jalankan produksi secara lokal

```bash
npm run build
npm start
```

---

## Pengujian

### Tes Unit, Data, dan Storage (Vitest)

```bash
npm test
```

Mencakup:
- Aturan validasi link post X, pemeriksaan URL tujuan, pembuatan & keunikan slug, validasi kontras warna aksen WCAG, deteksi magic-byte gambar, deteksi bot, dan skema Zod (`tests/unit.test.ts`).
- Skema SQLite, migrasi, siklus `draft`/`published`, penyimpanan `published_at`, counter kunjungan dan unlock, hapus berantai, serta pengecekan konsistensi handle X (`tests/data.test.ts`).
- Pembuatan presigned URL upload/download, verifikasi server & penolakan/penghapusan upload yang melanggar ukuran atau tipe file, serta pembersihan objek yatim >24 jam (`tests/storage.test.ts`).

### Tes End-to-End (Playwright)

Pasang browser Chromium Playwright sekali jika belum tersedia:

```bash
npx playwright install chromium
```

Build bundle produksi lalu jalankan suite E2E:

```bash
npm run build
npm run test:e2e
```

Playwright menjalankan server hasil build `node ./dist/server/entry.mjs` dengan `DATA_DIR` sementara yang terisolasi serta mock server S3 HTTP lokal (`tests/helpers/mock-s3-server.ts`), menguji:
- Header keamanan, CSP (`script-src 'self'`), `/robots.txt`, `/favicon.svg`, `/healthz`, dan redirect `/login` / HTTP `401` JSON untuk permintaan `/admin` tanpa sesi.
- Login pemilik, validasi Settings (penolakan kontras rendah, proteksi perubahan handle X), isolasi draf, publikasi, upload gambar & file langsung dari browser ke S3, edit, penarikan publikasi, serta penghapusan resource beserta objek S3-nya.
- Alur pengunjung dengan **JavaScript aktif** dan **JavaScript nonaktif** (URL tujuan tersembunyi saat terkunci, pesan error link tidak valid, unlock di tempat, submit form tanpa JS + redirect PRG, pengingatan cookie pengunjung, proteksi `/r/[slug]/download`, dan penolakan URL bucket privat).
- Kompatibilitas header proxy (`X-Forwarded-Proto`, `X-Forwarded-Host`, `Origin`) tanpa error CSRF `403`.

### Pengecekan Tipe TypeScript

```bash
npx tsc --noEmit
```

---

## Deployment

### Persyaratan Keras: Hanya 1 Replika

Aplikasi ini **wajib dijalankan dengan tepat 1 replika**. Pembatasan percobaan (rate limit) disimpan di memori proses dan database berupa file SQLite lokal di volume terpasang. Menjalankan lebih dari satu replika akan merusak pembatasan percobaan, counter, dan penguncian SQLite.

---

### Opsi 1: Deploy di EasyPanel (Direkomendasikan)

1. **Push repositori ini** ke GitHub (atau penyedia Git lain yang didukung EasyPanel).
2. **Siapkan Object Storage** sesuai bagian [Penyiapan Object Storage](#penyiapan-object-storage-contabo--kompatibel-s3).
3. Di EasyPanel, buat service **App** baru di dalam proyek Anda:
   - **Source**: Pilih repositori dan branch (`main`).
   - **Build**:
     - Metode build: **Dockerfile**
     - Path: `Dockerfile`
   - **Environment**: Tambahkan variabel berikut:
     ```env
     ADMIN_PASSWORD=password-admin-yang-kuat
     SITE_URL=https://$(PRIMARY_DOMAIN)
     S3_ENDPOINT=https://sin1.contabostorage.com
     S3_ACCESS_KEY_ID=access-key-anda
     S3_SECRET_ACCESS_KEY=secret-key-anda
     S3_BUCKET_IMAGES=images
     S3_BUCKET_FILES=files
     ```
     *(Di EasyPanel, `https://$(PRIMARY_DOMAIN)` otomatis terisi domain utama yang dikonfigurasi pada tab Domains.)*
   - **Mounts**:
     - Tambahkan volume persisten bernama `data` yang dipasang di **`/app/data`**.
     - *Peringatan: Tanpa mount ini, setiap restart atau redeploy container akan menghapus database SQLite dan sesi admin.*
   - **Domains**:
     - Tambahkan domain Anda (misalnya `resources.example.com`), aktifkan HTTPS **Let's Encrypt**, dan atur port proxy ke **`4321`**.
   - **Deploy Settings**:
     - Atur **Replicas** ke **`1`**.
     - Aktifkan **Auto Deploy** bila ingin setiap push ke repositori memicu deploy otomatis.
4. **Deploy** lalu periksa log container di EasyPanel:
   - Jika berhasil, Astro mencatat server berjalan di `0.0.0.0:4321` dan `/healthz` mengembalikan `{"ok":true}`.
5. **Verifikasi di belakang proxy**:
   - Buka `https://domain-anda.com/login` dan login.
   - Simpan pengaturan di `/admin/settings` dan uji unlock resource untuk memastikan header terusan Traefik dan pemeriksaan `checkOrigin` Astro berjalan mulus tanpa HTTP `403`.

---

### Opsi 2: Deploy dengan Docker

Bangun image multi-stage:

```bash
docker build -t share-to-unlock .
```

Siapkan file `.env` (atau teruskan flag `-e` saat runtime) lalu jalankan dengan volume persisten di `/app/data`:

```bash
docker volume create share_to_unlock_data

docker run -d \
  --name share-to-unlock \
  --restart unless-stopped \
  -p 4321:4321 \
  -v share_to_unlock_data:/app/data \
  --env-file .env \
  share-to-unlock
```

Pasang reverse proxy yang mengakhiri TLS (Traefik, Caddy, atau Nginx) di depan port `4321` dengan meneruskan header `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, dan `X-Forwarded-For`, serta pastikan `SITE_URL` sama persis dengan origin `https://` publik Anda.

Periksa kesehatan container:

```bash
curl -f http://127.0.0.1:4321/healthz
```

---

## Pengaturan Awal

1. Buka `/login` dan masuk dengan `ADMIN_PASSWORD`.
2. Buka **Settings** (`/admin/settings`) dan atur:
   - **Site name** (misalnya `Bruce Kit`)
   - **Brand mark** (1–2 karakter untuk header dan `/favicon.svg`)
   - **Accent color** (kode hex dengan rasio kontras `>= 4.5:1` terhadap `#080808`, bawaan `#ff914d`)
   - **X handle** (tanpa `@`, wajib diisi sebelum membuat atau menerbitkan resource)
   - **Gallery intro** (pengantar opsional di bagian atas galeri publik)
3. Buka **Resources** (`/admin`) → **New resource** (`/admin/new`):
   - Isi judul, tagline, deskripsi, lalu unggah gambar cover 16:9 (disarankan `1200 × 675 px`, `<= 300 KB`; batas maksimal `5 MB`, JPEG/PNG/WebP).
   - Tempel URL post X tentang resource tersebut.
   - Pilih **Link** (URL eksternal `http`/`https`) atau **File** (unggah file apa pun hingga `1 GB` langsung ke bucket privat).
   - Secara opsional isi **What's inside** (maksimal 6 item), **Preview image**, dan **Usage note**.
   - Klik **Save as draft** atau **Publish**, lalu salin link publiknya dari `/admin`.

> **Catatan tentang mengganti handle X nanti:** Aplikasi menolak perubahan `x_handle` di Settings selama masih ada resource yang memiliki `post_url` yang tidak cocok dengan handle baru, sambil menampilkan daftar resource yang harus diperbaiki terlebih dahulu.

---

## Operasional, Backup & Keamanan

- **Isi Volume (`DATA_DIR`, bawaan `/app/data`)**:
  - `app.db` — Database SQLite (mode WAL)
  - `sessions/` — File sesi admin persisten
  - `backups/` — Backup otomatis sebelum migrasi (5 salinan terbaru disimpan)
- **Backup**:
  - **Volume**: Di EasyPanel, direktori volume di host berada di `/etc/easypanel/projects/<project>/<service>/volumes/data`. Cadangkan secara berkala (misalnya lewat SFTP atau cron di host).
  - **Object Storage**: Sinkronkan kedua bucket `S3_BUCKET_IMAGES` dan `S3_BUCKET_FILES` memakai utilitas S3 seperti `rclone` melalui cron terjadwal.
- **Pembaruan**: Push perubahan ke repositori Git (atau build ulang image Docker) lalu deploy ulang. Migrasi Drizzle yang tertunda berjalan otomatis saat mulai setelah membuat salinan backup, dan pemilik tetap login lintas deploy selama `ADMIN_PASSWORD` tidak berubah dan `/app/data` tetap terpasang.
- **Membatalkan Sesi Admin**: Ubah `ADMIN_PASSWORD` lalu restart container. Semua sesi yang ada langsung tidak berlaku.
- **Kontrol Keamanan**:
  - Setiap respons menyertakan `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, dan `Content-Security-Policy` yang membatasi `script-src` ke `'self'`.
  - Halaman admin dan `/login` menyertakan `<meta name="robots" content="noindex, nofollow" />`, dan `/robots.txt` melarang `/admin` serta `/login`.
  - Pembatasan percobaan: `/login` mengizinkan 5 percobaan gagal per IP dalam 15 menit (`HTTP 429`); unlock mengizinkan 30 pengiriman per IP per menit (`HTTP 429`).

---

## Pemecahan Masalah

- **Container berhenti saat mulai dengan `[startup] Storage check failed`**:
  Pastikan `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_IMAGES`, dan `S3_BUCKET_FILES` sudah disetel saat runtime, kedua bucket sudah dibuat, dan container memiliki akses jaringan keluar ke `S3_ENDPOINT`.
- **Upload gambar atau file gagal di browser dan muncul tombol `RETRY`**:
  Periksa tab Network/Console di DevTools browser. Penyebab paling umum adalah aturan CORS belum mengizinkan metode `PUT` dari origin `SITE_URL` pada bucket S3.
- **HTTP `403` saat submit form di belakang Traefik / reverse proxy**:
  Pastikan `SITE_URL` persis sama dengan skema dan domain publiknya (misalnya `https://resources.example.com`) dan proxy meneruskan `X-Forwarded-Proto` serta `X-Forwarded-Host`.
- **Pengunjung melihat `This file is unavailable.` saat mengunduh**:
  Objek `file_key` milik resource tidak ditemukan di `S3_BUCKET_FILES` (cek log container untuk melihat key yang hilang). Unggah ulang filenya melalui `/admin/[id]/edit`.

# Dokumen Kebutuhan Produk (PRD): Halaman Resource Share-to-Unlock

| | |
|---|---|
| Versi | 1.1 |
| Tanggal | 6 Desember 2026 |
| Status | Disetujui pemilik pada 6 Desember 2026 |
| Cakupan | v1 |
| Versi bahasa | `docs/PRD.en.md` (Inggris) dan `docs/PRD.id.md` (Indonesia). Versi Indonesia adalah acuan. Jika keduanya berbeda, versi Indonesia yang berlaku. |

## 1. Ringkasan

Aplikasi web pribadi untuk membagikan resource digital. Sebuah resource berupa file yang diunggah pemilik atau link ke halaman eksternal, misalnya produk digital. Pemilik menerbitkan satu resource lewat halaman admin, dan aplikasi membuatkan halaman publik untuk resource itu. Di halaman tersebut, pengunjung bisa mendapatkan resource setelah me-repost post X milik pemilik, follow akun X pemilik, dan menempelkan link post tersebut.

Modelnya adalah halaman satu resource di `bruce-stickstyle.pages.dev`, dijadikan umum untuk resource sebanyak apa pun dengan create, read, update, dan delete (CRUD) penuh dari admin. File dan gambar yang diunggah disimpan di object storage yang kompatibel dengan S3. Pemilik memakai Contabo Object Storage.

## 2. Latar belakang

- Selama ini, halaman seperti referensi dibuat manual. Kontennya ditulis langsung di HTML, satu halaman untuk satu resource, dan setiap perubahan berarti mengedit kode lalu men-deploy ulang.
- Halaman referensi bekerja atas dasar kepercayaan. Skripnya hanya mengecek apakah link yang ditempel cocok dengan pola post X milik pemilik. Skrip itu tidak mengecek apakah post-nya ada, dan tidak memverifikasi follow maupun repost. File-nya sendiri berada di URL publik.
- Pemilik butuh cara untuk menerbitkan halaman resource baru dalam hitungan menit, dari perangkat mana pun, tanpa menyentuh kode.

## 3. Tujuan dan kriteria keberhasilan

| ID | Tujuan | Kriteria keberhasilan |
|---|---|---|
| G1 | Terbit tanpa kode | Halaman resource baru tayang dalam waktu di bawah 2 menit dari form admin, termasuk dari ponsel. |
| G2 | Unlock cepat untuk pengunjung | Pengunjung memahami resource dan menyelesaikan unlock dalam waktu di bawah 60 detik. |
| G3 | Meminta dukungan di X | Setiap halaman resource meminta repost dan follow, serta mengingat pengunjung yang kembali. |
| G4 | Tanpa biaya tambahan | Tidak ada layanan berbayar di luar VPS dan object storage yang sudah dipakai pemilik. |
| G5 | Mudah dioperasikan | Satu image Docker, dua tempat penyimpanan data (volume dan object storage), satu tempat membaca log. |

## 4. Pengguna dan peran

| Peran | Siapa | Yang bisa dilakukan |
|---|---|---|
| Pemilik | Satu orang, pemilik akun | Login ke admin dengan password. Membuat, mengedit, mempublikasikan, menarik publikasi, dan menghapus resource, bersama file dan gambar miliknya. Mengubah pengaturan. Melihat jumlah kunjungan dan unlock. |
| Pengunjung | Siapa pun yang punya link, anonim | Menjelajahi galeri dan halaman resource. Unlock resource dengan menempelkan link post X. Tanpa akun, tanpa login. |

## 5. Cakupan

Termasuk dalam v1:

- Galeri publik resource yang sudah diterbitkan.
- Halaman resource publik dengan unlock tiga langkah: repost, follow, tempel link post.
- Dua jenis resource: link ke halaman eksternal, atau file yang diunggah pemilik.
- Admin: login dengan password, daftar resource beserta jumlahnya, form buat dan edit dengan unggah gambar dan file, publikasi dan penarikan publikasi, hapus, pengaturan.
- Statistik per resource: kunjungan dan unlock.
- Penyimpanan: database dan sesi di volume Docker. Gambar dan file di object storage yang kompatibel dengan S3.
- Satu container Docker, di-deploy ke VPS pemilik lewat EasyPanel.

Tidak termasuk dalam v1:

- Akun pengunjung, pembayaran, komentar, pengumpulan email.
- Posting ke X secara otomatis.
- Mengubah ukuran atau mengonversi gambar yang diunggah.
- Pratinjau file yang diunggah di dalam aplikasi. Pengunjung mengunduh filenya.
- Upload yang bisa dilanjutkan (multipart) dan file di atas 1 GB.
- Counter jumlah unduhan.
- Verifikasi follow atau repost yang sebenarnya melalui API X atau login OAuth.
- Mode bukti share, yaitu pengunjung menempelkan link quote-post miliknya sendiri.
- Lebih dari satu admin, API publik, aplikasi mobile.
- Antarmuka dalam lebih dari satu bahasa, grafik statistik harian, sitemap atau RSS.
- Tombol Repost dan Follow yang membuka aplikasi X dengan aksi yang sudah terisi (intent link). Perlu diuji dulu di klien X terbaru.
- Backup bucket dari dalam aplikasi.

## 6. Keputusan

| ID | Keputusan | Alasan |
|---|---|---|
| D1 | Unlock bekerja atas dasar kepercayaan. Server hanya memvalidasi format link yang ditempel. | Verifikasi yang sebenarnya membutuhkan developer app X, login pengunjung dengan X, dan API X yang berbayar. Terlalu berat untuk aplikasi pribadi. |
| D2 | Payload sebuah resource berupa URL eksternal atau file yang diunggah pemilik. Pemilik memilih per resource. | Mencakup dua kasus: file yang sudah punya tempat (Drive, Dropbox, Gumroad, dan sebagainya) dan file yang belum punya tempat. |
| D3 | Resource dikelola di halaman admin yang dilindungi password. Data disimpan di SQLite. | Sesuai dengan "input atau post resource" dari perangkat mana pun, tanpa mengedit repositori. |
| D4 | Halaman utama berupa galeri publik. | Pengunjung yang unlock satu resource bisa menemukan resource lain, dan itu menambah satu alasan lagi untuk follow. |
| D5 | Statistik berupa dua jumlah per resource: kunjungan dan unlock. | Dua counter di database harganya murah dan sudah cukup untuk menunjukkan resource mana yang menarik orang. |
| D6 | Halaman resource selengkap referensi, disusun dari field terstruktur. | Mempertahankan tampilan yang sudah disukai pemilik, tanpa editor teks kaya. |
| D7 | Antarmuka berbahasa Inggris. Isi resource boleh ditulis dalam bahasa apa pun. | Pilihan pemilik. Halaman referensi juga berbahasa Inggris. |
| D8 | Hosting di VPS milik pemilik lewat EasyPanel, dengan Docker. Astro dipakai sebagai framework web. | Pilihan pemilik. |
| D9 | Backend berada di dalam Astro: rendering server, Actions, dan middleware dalam satu container. | Satu bahasa, satu repositori, satu container. Semua yang dibutuhkan sudah ada di Astro. |
| D10 | Database SQLite lewat Drizzle ORM, disimpan di volume Docker. | Cukup untuk satu penulis. Backup-nya satu file. Pindah ke PostgreSQL nanti tetap murah. |
| D11 | Status unlock pengunjung diingat lewat cookie pihak pertama yang anonim selama satu tahun. | Pengunjung yang kembali tidak perlu menempel link lagi. |
| D12 | Gambar cover dan preview diunggah lewat admin dan disimpan di object storage yang kompatibel dengan S3. Pemilik memakai Contabo Object Storage. | Pilihan pemilik. Gambar bersifat publik, jadi storage bisa mengirimkannya langsung ke browser dan VPS tidak memikul trafik gambar. |
| D13 | File resource yang diunggah disimpan di bucket terpisah yang tidak publik. Aplikasi membagikan signed link unduhan berumur pendek, dan hanya setelah unlock. | File tidak bisa diambil tanpa unlock. Ini menutup kelemahan halaman referensi, yang filenya berada di URL publik. |
| D14 | Upload berlangsung langsung dari browser ke object storage, lewat signed link upload yang dibuat aplikasi. | File besar tidak pernah melewati server aplikasi, sehingga memori dan batas ukuran permintaan server tidak membatasi ukuran file. |

## 7. Kebutuhan fungsional

### 7.1 Galeri: `/`

| ID | Kebutuhan |
|---|---|
| FR-G1 | Menampilkan semua resource berstatus `published` sebagai kartu berisi gambar cover, judul, tagline, dan baris meta. Setiap kartu menuju halaman resource-nya. |
| FR-G2 | Kartu diurutkan berdasarkan tanggal publikasi, terbaru lebih dulu. |
| FR-G3 | Halaman ini punya header berisi nama situs, brand mark, dan link ke profil X pemilik. Halaman ini juga menampilkan baris pengantar dari pengaturan serta footer berisi nama situs dan link X. |
| FR-G4 | Resource draf tidak pernah muncul di halaman publik mana pun. |
| FR-G5 | Jika belum ada resource yang diterbitkan, halaman menampilkan "No resources yet." |
| FR-G6 | Halaman ini berfungsi tanpa JavaScript di sisi klien. |

### 7.2 Halaman resource: `/r/[slug]`

| ID | Kebutuhan |
|---|---|
| FR-R1 | Halaman ini hanya publik jika resource berstatus `published`. Status lain mengembalikan 404. |
| FR-R2 | Halaman ini menampilkan, dengan urutan sebagai berikut: header; hero; kartu unlock; bagian "What's inside"; gambar preview; catatan penggunaan; hingga tiga resource terbit lainnya, yang terbaru diterbitkan lebih dulu; footer. Hero berisi badge dengan label harga jika terisi, judul, tagline, deskripsi, dan baris meta yang menggabungkan label yang terisi dengan " / ". Bagian opsional disembunyikan jika kosong (§9.1). |
| FR-R3 | Kartu unlock terdiri dari tiga langkah. Langkah 1, "Repost my post", dengan tombol yang membuka post X pemilik di tab baru. Langkah 2, "Follow me on X", dengan tombol yang membuka profil pemilik di tab baru. Langkah 3, "Paste the post link", dengan input, tombol Unlock, dan petunjuk untuk menyalin link dari menu Share di post tersebut. |
| FR-R4 | Selama resource terkunci, URL tujuan maupun link yang bisa dipakai untuk mengambil file tidak muncul di HTML halaman, skripnya, maupun respons lain yang bisa dijangkau browser. Nama file dan ukurannya boleh ditampilkan. |
| FR-R5 | Pengunjung mengirim link post. Server memvalidasinya dengan aturan di §8.1. Jika berhasil, halaman menampilkan keadaan terbuka: tombol tujuan, labelnya, dan baris di bawah tombol. |
| FR-R6 | Jika link tidak valid, halaman menampilkan pesan dari §13 di bawah input dan tetap terkunci. |
| FR-R7 | Pengunjung yang kembali dan sudah pernah unlock resource ini langsung melihat keadaan terbuka, tanpa menempel link lagi. |
| FR-R8 | Unlock berfungsi tanpa JavaScript, melalui POST form dan pengalihan kembali ke halaman. Dengan JavaScript, kartu beralih ke keadaan terbuka di tempat. Kedua jalur melewati validasi server yang sama. |
| FR-R9 | Halaman ini memiliki tag Open Graph dan Twitter Card yang disusun dari data resource: judul, tagline sebagai deskripsi, dan gambar cover. |
| FR-R10 | Judul di browser berbentuk "{title} — {site name}". Halaman ini memiliki URL kanonik. |
| FR-R11 | Setiap pemuatan halaman oleh pengunjung dihitung sebagai satu kunjungan (§10). |
| FR-R12 | Pada keadaan terbuka, resource bertipe link menampilkan tombol ke URL tujuan yang terbuka di tab baru. Resource bertipe file menampilkan tombol unduh yang menuju `/r/[slug]/download` (§8.2), diikuti nama file dan ukurannya. |

### 7.3 Admin: `/login` dan `/admin`

| ID | Kebutuhan |
|---|---|
| FR-A1 | `/login` meminta password. Setiap percobaan yang gagal menampilkan "Wrong password." Setelah 5 percobaan gagal dari satu alamat IP dalam 15 menit, percobaan berikutnya mendapat HTTP 429 dengan "Too many attempts. Try again later." |
| FR-A2 | Setiap halaman `/admin` dan setiap action admin membutuhkan sesi login. Tanpa itu, halaman dan submit form dialihkan ke `/login?next=<path semula>`, dan permintaan JSON mengembalikan HTTP 401. Parameter `next` hanya menerima path di dalam aplikasi. |
| FR-A3 | `/admin` menampilkan daftar semua resource beserta judul, status, kunjungan, unlock, dan pembaruan terakhir. Setiap baris punya Edit, Copy link, Publish atau Unpublish, dan Delete. |
| FR-A4 | Copy link menaruh URL publik resource di clipboard. Tanpa JavaScript, baris tersebut menampilkan URL di sebuah kolom. |
| FR-A5 | Delete meminta konfirmasi, lalu menghapus resource, catatan unlock-nya, serta gambar dan file miliknya dari storage. |
| FR-A6 | `/admin/new` dan `/admin/[id]/edit` menampilkan form yang sama, dikelompokkan seperti di §9.1. Form menyediakan enam baris tetap untuk item "What's inside" dan mengabaikan baris yang kosong. |
| FR-A7 | Slug dibuat dari judul dan bisa diedit. Slug unik untuk semua resource, sesuai dengan `^[a-z0-9]+(?:-[a-z0-9]+)*$`, dan maksimal 80 karakter. Jika judul menghasilkan slug kosong, aplikasi mengusulkan `resource-` diikuti enam karakter acak. |
| FR-A8 | Resource bisa disimpan sebagai `draft` atau `published`. Mempublikasikan membutuhkan field wajib di §9.1 untuk tipe target yang dipilih. Menarik publikasi mempertahankan data dan menghapus halaman dari publik. |
| FR-A9 | Mengubah slug resource yang sudah diterbitkan mengubah URL publiknya, dan URL lama mengembalikan 404. Form memberi peringatan tentang ini. |
| FR-A10 | Error validasi muncul di samping field-nya, dan data yang dimasukkan tetap terisi. |
| FR-A11 | Gambar cover dan preview diunggah lewat form. Yang diizinkan: JPEG, PNG, WebP, maksimal 5 MB per file. Mengganti atau menghapus gambar menghapus objek lamanya dari storage. |
| FR-A12 | `/admin/settings` mengedit nama situs, brand mark satu atau dua karakter, warna aksen, handle X, dan pengantar galeri. Favicon dibuat dari brand mark dan warna aksen. |
| FR-A13 | Warna aksen harus memberi rasio kontras minimal 4,5:1 untuk teks hitam. Nilai lain ditolak dengan penjelasan. |
| FR-A14 | Handle X hanya bisa diubah jika link post semua resource sudah cocok dengan handle baru. Jika tidak, menyimpan pengaturan menampilkan error yang memuat daftar resource yang perlu diperbaiki lebih dulu. |
| FR-A15 | Logout berupa tombol di navigasi admin. Tombol ini mengakhiri sesi dan kembali ke `/login`. |
| FR-A16 | Halaman admin dan `/login` membawa direktif `noindex`. `robots.txt` melarang `/admin` dan `/login`. |
| FR-A17 | Admin bisa dipakai di layar ponsel. |
| FR-A18 | Selama handle X belum diisi, `/admin` menampilkan pemberitahuan dengan link ke pengaturan, dan menyimpan resource ditolak dengan "Set your X handle in Settings first." |
| FR-A19 | Form punya pilihan tipe target: Link atau File. Link menampilkan kolom URL tujuan. File menampilkan kontrol unggah. Tepat satu dari keduanya yang berlaku. |
| FR-A20 | File resource boleh berukuran sampai 1 GB, dengan tipe apa pun. Form menampilkan progres upload dan menawarkan tombol "RETRY" setelah upload gagal. Bagian form lainnya tetap terisi. |
| FR-A21 | Setelah upload, aplikasi membaca kembali objek yang tersimpan di storage dan memeriksa tipenya serta ukurannya. Objek yang melanggar aturan dihapus, dan form menampilkan pesan dari §13. |
| FR-A22 | Untuk file, aplikasi menyimpan nama file asli dan ukurannya. Label ukuran di hero diisi dari data itu dan tidak bisa diedit. |
| FR-A23 | Mengganti tipe target, atau mengganti file, menghapus objek yang sudah tidak dipakai. |
| FR-A24 | Objek yang diunggah tetapi tidak dimiliki resource yang tersimpan dihapus setelah 24 jam. Pemeriksaan berjalan saat mulai dan kemudian sekali sehari. |

### 7.4 Alur pemilik: menerbitkan resource

1. Buat post tentang resource tersebut di X.
2. Buka `/admin`, lalu pilih New resource.
3. Isi konten dan unggah cover.
4. Pilih Link lalu tempel URL tujuan, atau pilih File lalu unggah file-nya.
5. Tempel link post X.
6. Simpan, lalu ubah statusnya ke Published.
7. Pakai Copy link, lalu bagikan link-nya.

### 7.5 Alur pengunjung: unlock resource

1. Buka halaman resource dari sebuah post di X.
2. Baca isi resource-nya.
3. Langkah 1: buka post-nya, lalu repost.
4. Langkah 2: buka profilnya, lalu follow.
5. Langkah 3: salin link post, lalu tempel.
6. Tombol tujuan muncul. Untuk file, tombol ini memulai unduhan. Untuk link, tombol ini membuka halaman tujuan.
7. Pada kunjungan berikutnya, halaman sudah terbuka.

### 7.6 Teks halaman

| Elemen | Teks |
|---|---|
| Langkah 1 | "Repost my post". "Open the post and repost it so more creators can find this." Tombol: "OPEN POST". |
| Langkah 2 | "Follow me on X". "Follow @{handle} for more creator resources." Tombol: "FOLLOW @{HANDLE}". |
| Langkah 3 | "Paste the post link". "On the post, tap Share, choose Copy link, and paste it below." Tombol: "UNLOCK". |
| Keadaan terkunci | Status "LOCKED". Tombol, nonaktif: "PASTE A LINK TO UNLOCK". Untuk file, nama file dan ukurannya mengikuti di bawah tombol. |
| Keadaan terbuka | Status "UNLOCKED". Tombol: label tombol resource. Bawaannya "OPEN LINK" untuk link dan "DOWNLOAD" untuk file. Untuk file, nama file dan ukurannya mengikuti di bawah tombol. |

Halaman ini meminta dukungan. Halaman ini tidak menjanjikan imbalan atas follow, dan tidak menyatakan follow sebagai kewajiban (§16, risiko R3).

## 8. Aturan unlock dan unduhan file

### 8.1 Aturan link post

Sebuah link yang ditempel dinyatakan valid jika semua hal berikut terpenuhi:

1. Setelah spasi di awal dan akhirnya dihapus, link bisa dibaca sebagai URL.
2. Protokolnya `https:`.
3. Host-nya salah satu dari `x.com`, `www.x.com`, `twitter.com`, `www.twitter.com`, tanpa membedakan huruf besar dan kecil.
4. Path-nya cocok dengan `^/{handle}/status/[1-9][0-9]*/?$`, tanpa membedakan huruf besar dan kecil. `{handle}` adalah handle X dari pengaturan, tanpa `@`.
5. Query string dan fragment boleh ada dan diabaikan.

Post mana pun dari handle pemilik diterima, bukan hanya post yang tersimpan di resource. Ini mengikuti halaman referensi dan menghindari friksi bagi pengunjung yang datang dari post yang lebih lama.

Link yang valid menyelesaikan unlock. Link itu tidak membuktikan pengunjung sudah follow atau repost, dan v1 tidak pernah mengeceknya (D1).

Pengiriman unlock dibatasi 30 kali per menit per alamat IP. Melebihi itu, permintaan mendapat HTTP 429.

### 8.2 Unduhan file

- Tombol unduh menuju `/r/[slug]/download` di aplikasi. Halaman tidak pernah memuat link ke storage.
- Aplikasi hanya melayani path tersebut untuk resource bertipe file yang sudah diterbitkan dan hanya untuk pengunjung yang punya catatan unlock untuk resource itu. Permintaan lain dialihkan ke halaman resource.
- Aplikasi kemudian menjawab dengan HTTP 302 ke signed link unduhan. Link itu berlaku selama 5 menit, dan memerintahkan storage mengirim file sebagai attachment dengan nama file aslinya.
- Objek file berada di bucket yang tidak publik, sehingga URL storage biasa dari sebuah file tidak cukup untuk mengambilnya.

## 9. Model data

Tiga tabel. Tipe field bersifat indikatif; migrasi dibuat dengan Drizzle.

### 9.1 `resources`

| Kelompok | Field | Wajib | Keterangan |
|---|---|---|---|
| Identitas | `id` | ya | Integer, bertambah otomatis. |
| | `slug` | ya | Unik. Dipakai di URL publik. |
| | `status` | ya | `draft` atau `published`. |
| | `published_at` | tidak | Diisi saat resource pertama kali diterbitkan. |
| | `created_at`, `updated_at` | ya | Cap waktu. |
| Hero | `title` | ya | Maksimal 80 karakter. |
| | `tagline` | ya | Satu kalimat, maksimal 120 karakter. |
| | `description` | ya | Teks polos, boleh berisi baris baru, maksimal 1.000 karakter. |
| | `cover_image` | ya | Object key gambar yang diunggah (§9.5). Juga dipakai untuk kartu galeri dan pratinjau sosial. |
| | `format_label` | tidak | Contoh: "ZIP download". |
| | `size_label` | tidak | Contoh: "23,6 MB". Diisi otomatis untuk file. |
| | `price_label` | tidak | Contoh: "Free". |
| Unlock | `target_type` | ya | `link` atau `file`. |
| | `target_url` | untuk `link` | URL absolut `http` atau `https`. |
| | `file_key` | untuk `file` | Object key di bucket files (§9.5). |
| | `file_name` | untuk `file` | Nama file asli, dipakai saat unduhan. |
| | `file_size` | untuk `file` | Ukuran dalam byte. Mengisi label ukuran. |
| | `button_label` | tidak | Bawaan "OPEN LINK" atau "DOWNLOAD", sesuai tipe target. |
| | `target_note` | tidak | Satu baris di bawah tombol. Hanya dipakai untuk link. |
| What's inside | `contents_heading` | tidak | Bawaan: "What's inside". |
| | `contents` | tidak | Daftar terurut maksimal 6 item, masing-masing berisi judul dan deskripsi singkat. |
| Preview | `preview_image` | tidak | Object key gambar yang diunggah (§9.5). |
| | `preview_caption` | tidak | Satu baris. |
| Catatan | `note_title` | tidak | Bawaan: "How to start". |
| | `note_body` | tidak | Teks polos. Catatan ditampilkan sebagai blok yang bisa dilipat. |
| Statistik | `views` | ya | Counter, dimulai dari 0. |

Bagian opsional disembunyikan jika kosong: "What's inside" tanpa item, preview tanpa gambar, dan catatan tanpa isi.

### 9.2 `unlocks`

`id`, `resource_id`, `visitor_id`, `created_at`. Pasangan (`resource_id`, `visitor_id`) unik, sehingga satu pengunjung terhitung sekali per resource. Catatan unlock ikut terhapus bersama resource-nya.

### 9.3 `settings`

Satu baris: `site_name` (bawaan "Resources"), `brand_mark` (bawaan "R"), `accent_color` (bawaan `#ff914d`), `x_handle`, `gallery_intro`. `x_handle` dimulai dalam keadaan kosong (FR-A18).

### 9.4 File di volume

| Path | Isi |
|---|---|
| `app.db` | Database SQLite. |
| `sessions/` | Sesi admin. |
| `backups/` | Salinan yang dibuat sebelum migrasi. |

### 9.5 Objek di object storage

| Bucket | Akses | Objek |
|---|---|---|
| Bucket images, namanya di `S3_BUCKET_IMAGES` | Publik. Siapa pun yang punya URL bisa membaca. | `images/{random-id}.{ext}`. Gambar cover dan preview, masing-masing dengan content type dari daftar izin dan header cache satu tahun. |
| Bucket files, namanya di `S3_BUCKET_FILES` | Tidak publik. Hanya bisa dibaca lewat signed link unduhan. | `files/{random-id}/{file-name}`. File resource yang diunggah, masing-masing disimpan sebagai `application/octet-stream` dengan `Content-Disposition: attachment`. |

## 10. Identitas pengunjung dan statistik

- **ID pengunjung.** ID acak yang disimpan dalam cookie pihak pertama dengan `HttpOnly`, `Secure`, `SameSite=Lax`, dan masa berlaku satu tahun. Cookie ini tidak memuat data pribadi.
- **Catatan unlock.** Saat unlock valid, aplikasi menyimpan pasangan (`resource_id`, `visitor_id`). Jika cookie tidak ada, unlock tetap berhasil sekali, tetapi tidak diingat.
- **Kunjungan.** Setiap pemuatan halaman resource yang sudah diterbitkan dihitung, kecuali permintaan yang membawa sesi admin dan permintaan dari bot umum serta pengambil pratinjau link. Sebuah permintaan dianggap bot jika User-Agent-nya memuat `bot`, `crawler`, `spider`, `slurp`, `headless`, atau `preview`, tanpa membedakan huruf besar dan kecil.
- **Unlock.** Jumlah ID pengunjung yang berbeda yang memiliki catatan unlock untuk resource tersebut.
- **Tampilan.** Kedua jumlah ditampilkan sebagai kolom di daftar admin.

## 11. Arsitektur

```
Browser ──HTTPS──► Traefik (EasyPanel) ──► satu container: Astro di Node, port 4321
   │                                            ├─ /                    galeri
   │                                            ├─ /r/[slug]            halaman resource, form unlock
   │                                            ├─ /r/[slug]/download   memulai unduhan file setelah unlock
   │                                            ├─ /login               login dengan password
   │                                            ├─ /admin/*             daftar, form, pengaturan, signed link upload
   │                                            ├─ /healthz             pemeriksaan status, tanpa login
   │                                            └─ volume /app/data ──► app.db, sessions/, backups/
   │                                                      │ signed link unduhan, hapus objek
   │                                                      ▼
   └── upload dan muat gambar ───────────► Object storage (kompatibel S3): bucket "images" (publik), bucket "files" (tidak publik)
```

### 11.1 Stack

| Bagian | Pilihan |
|---|---|
| Framework | Astro (versi mayor terkini), `output: 'server'`, adapter Node dalam mode standalone. Setiap halaman dirender di server. |
| Backend | Astro Actions untuk setiap operasi tulis: login, logout, buat resource, perbarui, hapus, publikasikan, tarik publikasi, pengaturan, signed link upload, konfirmasi upload, unlock. Middleware untuk penjaga sesi, cookie pengunjung, penghitungan kunjungan, dan header keamanan. |
| Validasi | Skema Zod yang dipakai bersama oleh form dan Actions. |
| Database | SQLite lewat Drizzle ORM, dengan driver `better-sqlite3`. |
| Object storage | Layanan apa pun yang kompatibel dengan S3, lewat pustaka klien S3 standar. Pemilik memakai Contabo Object Storage. |
| Sesi | Session bawaan Astro. Secara bawaan, adapter Node menyimpannya di sistem file container sendiri, sehingga penyimpanan sesi ditempatkan di volume data. Dengan begitu, pemilik tetap login lintas deployment. |
| Environment | Diberi tipe lewat `astro:env`. |
| Runtime | Node.js LTS, dengan versi yang dikunci di Dockerfile. |

### 11.2 Modul

| Modul | Tanggung jawab | Bergantung pada |
|---|---|---|
| `lib/validation` | Fungsi murni: aturan link post di §8.1, pemeriksaan URL, pembuatan slug, pemeriksaan kontras warna aksen, dan skema form. | Tidak ada. |
| `lib/db` | Skema, koneksi, migrasi, dan semua query. | Drizzle ORM, `better-sqlite3`. |
| `lib/auth` | Pemeriksaan password, pembatasan percobaan, helper sesi. | `lib/db`, API session. |
| `lib/storage` | Menandatangani link upload, membaca kembali objek, menandatangani link unduhan, menghapus objek. | Pustaka klien S3, pengaturan storage. |
| `actions/` | Satu Action untuk setiap operasi tulis. Mengubah input yang sudah divalidasi menjadi pemanggilan ke modul-modul di atas. | Empat modul di atas. |
| `middleware.ts` | Penjaga `/admin`, cookie pengunjung, penghitungan kunjungan, header keamanan. | `lib/auth`, `lib/db`. |
| `pages/`, `components/` | Hanya rendering. Modul ini membaca data lewat fungsi di `lib/db` dan tidak berisi logika bisnis. | `lib/db`. |

### 11.3 Environment variable

| Nama | Wajib | Fungsi |
|---|---|---|
| `ADMIN_PASSWORD` | ya | Password admin. Hanya dibaca saat runtime. Tidak pernah diberi awalan `PUBLIC_`, tidak pernah dicatat di log, tidak pernah dirender. |
| `SITE_URL` | ya | URL dasar publik, misalnya `https://resources.example.com`. Dipakai untuk URL kanonik dan tag pratinjau sosial. |
| `S3_ENDPOINT` | ya | Endpoint object storage, misalnya `https://sin1.contabostorage.com`. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | ya | Kredensial object storage. Hanya dibaca saat runtime. Tidak pernah dicatat di log. |
| `S3_BUCKET_IMAGES` | ya | Bucket publik untuk gambar. |
| `S3_BUCKET_FILES` | ya | Bucket tidak publik untuk file resource. |
| `DATA_DIR` | tidak | Direktori data. Bawaan `/app/data`. |
| `HOST`, `PORT` | tidak | Alamat pengikatan server Node. Bawaan `0.0.0.0` dan `4321`. |

### 11.4 Urutan saat mulai

1. Buat `DATA_DIR` dan subdirektorinya jika belum ada.
2. Pada pertama kali dijalankan, buat database dan terapkan skemanya.
3. Pada menjalanan berikutnya, jika ada migrasi yang tertunda, salin dulu file database ke `backups/`, lalu jalankan migrasi. Simpan lima salinan terbaru.
4. Periksa bahwa kedua bucket ada dan menanggapi. Jika tidak, tulis error yang jelas ke log dan jangan mulai.
5. Hapus objek yang diunggah tetapi tidak dimiliki resource yang tersimpan dan berumur lebih dari 24 jam (FR-A24). Pemeriksaan diulang sekali sehari.
6. Jalankan server HTTP.

### 11.5 Perilaku di belakang reverse proxy

- Traefik menangani HTTPS dan berkomunikasi dengan container lewat HTTP. Aplikasi mengambil alamat IP dan skema pengunjung dari header yang diteruskan proxy.
- Pemeriksaan same-origin untuk submit form milik Astro (`security.checkOrigin`) tetap aktif. Login dan unlock diuji di domain yang sebenarnya sebelum diluncurkan, karena host atau skema yang salah di belakang proxy bisa membuat Astro menolak submit form dengan HTTP 403.

### 11.6 Jalur upload

1. Browser meminta signed link upload dari aplikasi. Aplikasi menentukan object key-nya.
2. Browser mengirim objek langsung ke object storage.
3. Browser memberi tahu aplikasi. Aplikasi membaca kembali objeknya dan memeriksa tipenya serta ukurannya (FR-A21).
4. Saat resource disimpan, object key dituliskan ke record-nya. Jika penyimpanan gagal, objeknya dihapus.

## 12. Deployment di EasyPanel

Sudah dicek terhadap dokumentasi EasyPanel untuk App Service dan dokumentasi Contabo untuk Object Storage.

Prasyarat:

- Proyek berada di repositori Git di GitHub atau penyedia Git lain, dan repositori itu berisi `Dockerfile`.
- Object storage sudah disiapkan seperti di §12.1.

### 12.1 Object storage: dilakukan sekali

| Langkah | Tindakan |
|---|---|
| 1 | Buat object storage di wilayah yang terdekat dengan audiens. Endpoint-nya adalah Singapura `https://sin1.contabostorage.com`, Uni Eropa `https://eu2.contabostorage.com`, dan Amerika Serikat `https://usc1.contabostorage.com`. |
| 2 | Buat dua bucket, misalnya `images` dan `files`. Secara bawaan, Contabo mengizinkan 100 bucket per akun. |
| 3 | Jadikan bucket images dapat dibaca publik dengan bucket policy, seperti yang dijelaskan di panduan Contabo "Can I automatically share files from Object Storage publicly?". Biarkan bucket files tidak publik. |
| 4 | Catat endpoint dan access key. Contabo menampilkannya di customer panel pada menu Account → Security & Access → S3 Object Storage Credentials. |
| 5 | Izinkan upload dari browser dengan origin situs (`SITE_URL`) di kedua bucket, dengan aturan CORS untuk `PUT`. Dokumentasi Contabo yang ditinjau untuk PRD ini tidak menyinggung CORS, jadi hal ini diverifikasi lebih dulu (§15.2, skenario 0). |

### 12.2 App service

| Langkah | Pengaturan EasyPanel | Nilai |
|---|---|---|
| 1 | Source | Repositori GitHub. EasyPanel membangun image dari `Dockerfile` di repositori. |
| 2 | Build | Metode build Dockerfile, path `Dockerfile`. |
| 3 | Environment | `ADMIN_PASSWORD`, `SITE_URL`, dan lima variabel `S3_*` di §11.3. EasyPanel meneruskan environment variable saat build dan saat runtime. Aplikasi hanya membaca rahasia tersebut saat runtime, dan image tidak memuatnya. Untuk `SITE_URL`, nilai terdokumentasi `https://$(PRIMARY_DOMAIN)` akan diisi dengan domain utama service. |
| 4 | Mounts | Satu volume bernama `data`, dipasang di `/app/data`. Tanpa mount, setiap restart menghilangkan database dan sesi. |
| 5 | Domains | Tambahkan domain, aktifkan Let's Encrypt, atur proxy port ke `4321`. |
| 6 | Deploy settings | Tepat satu replica. |
| 7 | Auto Deploy | Opsional. Men-deploy setiap kali ada push ke repositori. |

- **Satu replica adalah persyaratan keras.** Aplikasi dirancang untuk satu proses: pembatasan disimpan di memori, dan database berupa file lokal.
- **Backup.** Data berada di dua tempat: volume dan dua bucket. Di host, volume berada di `/etc/easypanel/projects/<project>/<service>/volumes/data`. Salin lewat SFTP, seperti yang dijelaskan di panduan EasyPanel "File Management". Sinkronkan kedua bucket dengan tool yang mendukung S3 seperti rclone, misalnya lewat cron job tiap malam di host VPS.
- **Log dan console.** Panel menampilkan aliran log container dan menyediakan terminal di browser.
- **Image.** Build multi-stage. Tahap akhir menjalankan aplikasi dengan `node ./dist/server/entry.mjs`, `HOST=0.0.0.0`, dan `PORT=4321`.
- **Bandwidth storage.** Contabo mencatat bandwidth bawaan 10 MB/s untuk object storage. Itu cukup untuk gambar dan untuk file dengan ukuran seperti di §7.3.

## 13. Penanganan error

| Situasi | Perilaku |
|---|---|
| Link yang ditempel bukan post X milik pemilik | Action gagal dengan HTTP 400. Halaman menampilkan "Paste a post link from @{handle}, not a profile link." dan tetap terkunci. |
| Link yang ditempel kosong atau tidak terbaca | Halaman menampilkan "Paste a post link to unlock." |
| Terlalu banyak pengiriman unlock dari satu alamat IP | HTTP 429 dengan "Too many attempts. Try again in a minute." |
| Slug tidak dikenal, atau slug sebuah draf | Halaman 404 dengan gaya situs. |
| Password salah | "Wrong password." |
| Terlalu banyak percobaan login | HTTP 429 dengan "Too many attempts. Try again later." |
| Sesi berakhir saat pemilik submit form admin | Browser diarahkan ke `/login`. Setelah login, pemilik kembali ke halaman asalnya. |
| Field form tidak valid | Form dirender ulang dengan pesan di samping field, dan data yang dimasukkan tetap terisi. |
| Slug sudah dipakai | Pesan di samping field slug beserta alternatif pertama yang masih tersedia. |
| Gambar dengan tipe yang salah atau terlalu besar | Pesan di samping field unggah. |
| File lebih besar dari 1 GB | Upload ditolak, objeknya dihapus, dan pesan muncul di samping field unggah. |
| Upload terputus atau storage tidak terjangkau | Pesan dengan tombol "RETRY". Bagian form lainnya tetap terisi. |
| Menerbitkan saat field wajib masih kosong | Pesan yang memuat daftar field yang belum diisi. Resource tetap `draft`. |
| Permintaan unduh tanpa catatan unlock | Dialihkan ke halaman resource, yang tetap terkunci. |
| File tersimpan tidak ada di storage | Halaman HTTP 404 dengan "This file is unavailable." Error dicatat di log container. |
| Storage tidak terjangkau saat mulai | Aplikasi menulis error yang jelas ke log dan tidak memulai. |
| Database atau disk gagal | Halaman HTTP 500 dengan "Something went wrong. Try again later." Error dicatat di log container. |

## 14. Kebutuhan nonfungsional

### Performa

- NFR-P1: Halaman resource mengirim maksimal 60 KB HTML dan CSS terkompresi gzip, serta maksimal 15 KB JavaScript terkompresi gzip. Gambar tidak dihitung.
- NFR-P2: Server menjawab permintaan halaman dalam waktu di bawah 300 ms di origin, tanpa jaringan.
- NFR-P3: Aset statis di-cache browser selama satu tahun. Gambar yang diunggah membawa header cache satu tahun yang sama, karena object key-nya tidak pernah berubah.
- NFR-P4: Form admin menyarankan gambar cover berukuran 1200 × 675 piksel dan maksimal 300 KB. Batas yang diberlakukan adalah 5 MB.

### Keamanan

- NFR-S1: URL tujuan dan signed link unduhan hanya dikirim ke browser setelah unlock yang valid (FR-R4, §8.2).
- NFR-S2: URL tujuan harus berupa URL absolut `http` atau `https`. Skema lain ditolak.
- NFR-S3: Cookie sesi admin memiliki `HttpOnly`, `Secure`, dan `SameSite=Lax`, serta berumur 30 hari. Mengubah `ADMIN_PASSWORD` membatalkan semua sesi yang ada.
- NFR-S4: Pemeriksaan same-origin untuk submit form milik Astro tetap aktif.
- NFR-S5: Gambar yang diunggah disimpan dengan object key yang dibuat acak dan dengan content type dari daftar izin. File yang diunggah berada di bucket yang tidak publik dan hanya pernah dikirim sebagai attachment.
- NFR-S6: Setiap respons membawa `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `X-Frame-Options: DENY`. Setiap halaman mengirim Content-Security-Policy yang `script-src`-nya hanya mengizinkan origin aplikasi sendiri.
- NFR-S7: Aplikasi tidak pernah menulis password, ID sesi, maupun kredensial storage ke log.
- NFR-S8: Signed link upload berlaku selama satu jam dan hanya berlaku untuk satu object key yang dipilih aplikasi. Signed link unduhan berlaku selama lima menit.

### Privasi

- NFR-V1: Aplikasi tidak menyimpan data pribadi. Satu-satunya pengenal adalah ID pengunjung acak.
- NFR-V2: Tidak ada layanan analitik atau pelacakan dari pihak ketiga.

### Aksesibilitas

- NFR-A1: Teks dan kontrol memenuhi persyaratan kontras WCAG 2.2 AA.
- NFR-A2: Setiap fungsi bisa dijangkau dan dipakai hanya dengan keyboard. Unlock berfungsi dengan JavaScript dimatikan. Form admin bisa di-submit tanpa JavaScript, kecuali unggah gambar dan file, yang membutuhkan JavaScript karena browser mengunggah langsung ke object storage. Akibatnya, membuat resource membutuhkan JavaScript. Mengedit resource tanpa menyentuh unggahannya tidak.
- NFR-A3: Hasil unlock diumumkan ke pembaca layar melalui region status (`role="status"`).
- NFR-A4: Tata letak berfungsi mulai dari lebar 320 piksel.

### Kompatibilitas

- NFR-C1: Dua versi terakhir Chrome, Safari, Firefox, dan Edge, serta browser dalam aplikasi X di iOS dan Android.

### Kemudahan perawatan

- NFR-M1: Satu repositori, satu image, satu volume, satu object storage dengan dua bucket.
- NFR-M2: Memperbarui berarti melakukan push ke repositori. Migrasi berjalan sendiri saat mulai (§11.4).
- NFR-M3: Jalur ke PostgreSQL tetap terbuka, karena semua SQL berada di `lib/db`.

## 15. Pengujian dan penerimaan

### 15.1 Pengujian otomatis

| Lapisan | Tool | Yang dicakup |
|---|---|---|
| Unit | Vitest | Aturan link post di §8.1 dengan kasus valid dan tidak valid, pembuatan slug dan keunikannya, pemeriksaan URL, pemeriksaan kontras warna aksen, skema form, termasuk aturan bahwa link membutuhkan URL dan file membutuhkan objek yang diunggah. |
| Data | Vitest, dengan file SQLite sementara | Membuat, memperbarui, menerbitkan, menarik publikasi. Menghapus sekaligus menghapus unlock, gambar, dan file. Catatan unlock ditulis sekali per pengunjung. Jumlah kunjungan dan unlock. Aturan handle di FR-A14. |
| Storage | Vitest, dengan pengganti modul storage di memori | Signed link upload dan unduhan dibuat untuk object key yang benar. Objek yang melanggar aturan tipe atau ukuran dihapus. Pembersihan harian di FR-A24 hanya menghapus objek yang tidak dimiliki resource mana pun. |
| End to end | Playwright, terhadap image yang sudah dibangun | Skenario 1 sampai 3 di §15.2 dengan pengganti modul storage, masing-masing dengan JavaScript aktif dan nonaktif jika relevan. |
| Storage sungguhan | Dijalankan manual sebelum build dan sebelum diluncurkan | Skenario 0 di §15.2. |

### 15.2 Skenario end-to-end

0. **Storage, terhadap bucket sungguhan.** Unggah satu gambar dan satu file 100 MB dari admin. Keduanya berhasil diunggah dari browser, yang membuktikan aturan CORS. Unduh file setelah unlock: unduhan dimulai dengan nama file asli. Buka URL storage biasa dari file tersebut: ditolak. Hapus resource: kedua objek hilang.
1. **Pengunjung.** Buka resource yang sudah diterbitkan. Halaman terkunci dan HTML-nya tidak memuat URL tujuan maupun link ke file. Tempel link profil: muncul error, tetap terkunci. Tempel link post yang valid: tombol tujuan muncul. Untuk link, tombol itu membawa URL yang benar. Untuk file, tombol itu memulai unduhan dengan nama file asli. Muat ulang: tetap terbuka. Buka slug sebuah draf: 404. Buka `/r/[slug]/download` di browser yang belum pernah unlock: kembali ke halaman yang terkunci.
2. **Pemilik.** Login dengan password yang salah, lalu dengan yang benar. Buat satu resource bertipe link dan satu bertipe file, lalu simpan sebagai draf: keduanya tidak muncul di galeri dan URL-nya mengembalikan 404. Terbitkan: keduanya muncul di galeri dan di URL-nya. Edit: perubahan terlihat. Tarik publikasinya: 404 lagi. Hapus: resource hilang, termasuk gambar, file, dan catatan unlock-nya.
3. **Proxy.** Di domain yang sebenarnya lewat EasyPanel: login, unlock, dan setiap submit form admin berhasil, tanpa HTTP 403 dari pemeriksaan same-origin.

### 15.3 Kriteria penerimaan

- [ ] AC1: Resource baru diterbitkan dari ponsel dalam waktu di bawah 2 menit (G1).
- [ ] AC2: Pengunjung menyelesaikan unlock dalam waktu di bawah 60 detik (G2).
- [ ] AC3: View-source pada halaman terkunci tidak menampilkan URL tujuan maupun link ke file (FR-R4).
- [ ] AC4: Unlock berfungsi dengan JavaScript dimatikan (FR-R8).
- [ ] AC5: Pengunjung yang kembali tidak menempel link lagi (FR-R7).
- [ ] AC6: Resource draf tidak terlihat di semua halaman publik (FR-G4, FR-R1).
- [ ] AC7: Kunjungan dan unlock sesuai dengan definisi di §10.
- [ ] AC8: Aplikasi berjalan di satu container dengan satu volume dan dimulai ulang tanpa kehilangan data (§12.2).
- [ ] AC9: Push ke repositori men-deploy versi baru, dan pemilik tetap login (§11.1, §12.2).
- [ ] AC10: Halaman resource memenuhi anggaran ukuran (NFR-P1).
- [ ] AC11: Halaman resource memiliki tag Open Graph dan Twitter Card yang benar, dan X menampilkan pratinjaunya dengan benar (FR-R9).
- [ ] AC12: Resource bertipe file hanya bisa diunduh setelah unlock, dan URL storage biasanya ditolak (§8.2).
- [ ] AC13: Gambar dan file disimpan di object storage. Tidak ada yang diunggah dan disimpan di container (§9.5).
- [ ] AC14: Unggah satu gambar dan satu file dari form admin berhasil di browser (FR-A11, FR-A20).

## 16. Risiko dan mitigasinya

| ID | Risiko | Mitigasi |
|---|---|---|
| R1 | Siapa pun bisa menyelesaikan unlock dengan mengetik URL post mana pun milik pemilik. | Diterima (D1). Menyembunyikan target dari halaman tetap mencegah penyebaran lewat view-source. |
| R2 | Untuk resource bertipe link, URL tujuan, setelah dibuka, bisa dibagikan ke orang lain. | Melekat pada link eksternal. Untuk file, opsi upload dengan signed link unduhan (§8.2) menutup celah ini. |
| R3 | Aturan X tidak menyebut "follow to unlock", tetapi melarang kompensasi untuk follow dan repost. Penegakan terhadap halaman ini mungkin terjadi. | Teks halaman yang bersifat mendukung, bukan memaksa (§7.6). Skalanya pribadi. |
| R4 | Di belakang proxy, Astro mungkin menolak submit form dengan HTTP 403. | Diuji di domain yang sebenarnya sebelum diluncurkan (§15.2, skenario 3). |
| R5 | Migrasi yang gagal merusak database. | Salinan sebelum setiap migrasi (§11.4) dan backup volume (§12.2). |
| R6 | Gambar berukuran besar membuat halaman lambat. | Panduan ukuran dan batas 5 MB (NFR-P4). |
| R7 | Replica kedua merusak pembatasan, sesi, atau counter. | Satu replica adalah persyaratan keras yang terdokumentasi (§12.2). |
| R8 | Kompatibilitas S3 di Contabo tidak sepenuhnya, dan dokumentasi yang ditinjau untuk PRD ini tidak menyinggung CORS. Tanpa aturan CORS, browser tidak bisa mengunggah langsung ke storage. | Skenario 0 dijalankan sebelum build (§15.2). Jika gagal, aplikasi menerima unggahan dan meneruskannya ke storage, dengan batas ukuran lebih rendah dari 1 GB. |
| R9 | Contabo mencatat bahwa objek yang diubah menjadi privat bisa tetap ter-cache dan dapat dijangkau sampai satu jam. | Aplikasi tidak pernah mengubah objek menjadi privat. Aplikasi menghapus objeknya, dan tidak ada objek sensitif yang pernah publik. |
| R10 | Bucket yang terhapus atau objek yang hilang menghilangkan file yang tidak ada di tempat lain. | Sinkronisasi bucket sebagai bagian dari backup (§12.2). |
| R11 | Object storage down atau salah konfigurasi: gambar tidak termuat, upload dan unduhan file gagal. | Halaman tetap dirender. Aplikasi memeriksa storage saat mulai (§11.4) dan menampilkan error yang jelas (§13). |

## 17. Kandidat untuk masa mendatang, tidak termasuk v1

- Mengubah ukuran dan konversi ke WebP untuk gambar yang diunggah.
- Upload yang bisa dilanjutkan (multipart) untuk file di atas 1 GB.
- Counter unduhan per resource.
- Custom domain atau CDN di depan bucket images. Contabo membutuhkan proxy yang mengakhiri TLS seperti Cloudflare untuk itu.
- Mode bukti share: pengunjung menempelkan link quote-post miliknya sendiri, dan pemilik melihat siapa saja yang membagikan.
- Tombol intent X, serta verifikasi penuh lewat OAuth dan API X.
- Resource unlisted yang tidak muncul di galeri.
- Statistik harian.
- Antarmuka berbahasa Indonesia.

## 18. Glosarium

| Istilah | Arti |
|---|---|
| Resource | Satu hal yang dibagikan pemilik: file yang diunggah atau link ke halaman eksternal seperti produk digital. |
| Target | Yang diterima pengunjung setelah unlock: URL tujuan atau file yang diunggah. |
| Link tujuan | Link yang diterima pengunjung setelah unlock resource bertipe link. |
| Object storage | Penyimpanan file yang dialamatkan lewat key dan diakses lewat API kompatibel S3. |
| Bucket | Wadah objek di object storage. |
| Object key | Path sebuah objek di dalam bucket. |
| Signed link | URL yang memberi satu operasi pada satu objek selama waktu terbatas. |
| Link post | URL post X pemilik tentang sebuah resource. |
| Unlock | Mengirim link post yang valid dan menerima target. |
| ID pengunjung | Pengenal acak yang disimpan di cookie pengunjung. |
| Volume | Direktori terpasang yang tetap ada saat container dimulai ulang. |

## 19. Referensi

- Halaman referensi: <https://bruce-stickstyle.pages.dev/>
- Design system: `docs/DESIGN.md`
- Dokumentasi EasyPanel, App Service: <https://github.com/easypanel-io/website/blob/main/docs/03-services/01-app.md>
- Dokumentasi EasyPanel, File Management: <https://github.com/easypanel-io/website/blob/main/docs/02-guides/01-file-management/index.md>
- Dokumentasi Contabo, Object Storage: <https://docs.contabo.com/docs/storage/object-storage>
- Bantuan Contabo, kompatibilitas S3 dan pengaturan koneksi: <https://help.contabo.com/en/support/solutions/articles/103000411092-object-storage-s3-compatibility-protocols-and-connection-settings>
- Bantuan Contabo, membagikan file secara publik: <https://help.contabo.com/en/support/solutions/articles/103000282879-can-i-automatically-share-files-from-object-storage-publicly>
- Bantuan Contabo, pre-signed URL: <https://help.contabo.com/en/support/solutions/articles/103000282873-how-do-i-create-a-pre-signed-url>
- Dokumentasi Astro, adapter Node: <https://docs.astro.build/en/guides/integrations-guide/node/>
- Dokumentasi Astro, Actions: <https://docs.astro.build/en/guides/actions/>
- Dokumentasi Astro, Sessions: <https://docs.astro.build/en/guides/sessions/>
- Dokumentasi Astro, Environment variables: <https://docs.astro.build/en/guides/environment-variables/>
- Dokumentasi Astro, Configuration reference (`security.checkOrigin`): <https://docs.astro.build/en/reference/configuration-reference/>
- Dokumentasi Drizzle ORM, SQLite: <https://orm.drizzle.team/docs/get-started-sqlite>
- Harga API X: <https://docs.x.com/x-api/getting-started/pricing>
- Kebijakan manipulasi platform X: <https://help.x.com/en/rules-and-policies/platform-manipulation>

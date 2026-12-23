# weddinvita — Undangan Firsta & Talitha

Undangan satu halaman tanpa navigasi: amplop burgundy, segel pembuka, transisi joglo, hutan berlapis, QS. Ar-Rum 30:21, dan orang tua terkonfirmasi. Tanggal 22 November 2026. Foto dan lagu tetap placeholder sampai diunggah melalui CMS.

## Jalankan

Node.js 22+, Go 1.26+, libvips (8.15+), FFmpeg, npm, dan Neon Postgres. Backend Go + Chi + pgx; CMS React + TypeScript; undangan HTML/CSS/JavaScript dibangun Vite.

```sh
npm ci
npm ci --prefix frontend
npm run build
npm run db:migrate
# Terminal pertama, backend 5174:
npm run dev
# Terminal kedua, frontend Vite 5173:
npm run dev:frontend
```

Atur `PUBLIC_ORIGIN=http://invitation.localhost:5173` dan `CMS_ORIGIN=http://dashboard.localhost:5173` untuk development. Buka http://dashboard.localhost:5173 untuk CMS, `/preview` pada host dashboard dengan sesi admin, atau tautan tamu pada host invitation. Vite meneruskan route aplikasi ke Go; Go tetap memilih halaman akses/undangan dan metadata tenant. Pada development backend membaca source template; produksi memakai hasil build Vite. `npm start` menjalankan backend dengan template hasil build dan membutuhkan frontend/proxy terpisah.

`neon.ts` tetap memakai Postgres. PostgreSQL 18+ diperlukan untuk `uuidv7()` bawaan pada ID internal account dan tenant. Koneksi `DATABASE_URL` pooled dipakai aplikasi; `DATABASE_URL_UNPOOLED` dipakai migrasi. Query menyebut schema `wedding` secara eksplisit, tanpa ORM. PostgreSQL dan media tetap di Neon.

Isi environment mengikuti `.env.example`. Password admin minimal 12 karakter, disimpan sebagai hash scrypt. Untuk membuat hash tanpa menampilkan password di terminal (zsh):

```sh
read -s 'taskAdminPassword?Password admin: '
printf '%s' "$taskAdminPassword" | npm run --silent admin:hash
unset taskAdminPassword
```

Login memakai email akun dan password. Migration pertama mengaitkan data lama ke `firstaadip16@gmail.com` / tenant `firsta-talitha` dengan menyalin `ADMIN_PASSWORD_HASH` yang ada; password tetap sama dan admin perlu masuk kembali. Setelah bootstrap, password hash disimpan per akun di database. Mengganti environment bootstrap tidak mereset password akun. Rotasi password memakai migration khusus yang memperbarui hash akun dan menghapus sesi admin akun tersebut dalam satu transaksi. Jangan kirim password atau secret API ke GitHub.

Pendaftaran publik dinonaktifkan. Akun baru hanya dibuat melalui [migration akun](backend/db/accounts/README.md). [Desain multi-tenant, urutan deployment, arah stack Go, dan batas sebelum dikomersialkan](docs/multi-tenant.md). Pemisahan stack ini mempertahankan schema dan riwayat migrasi yang sudah ada.

## CMS dan akses tamu

CMS pada root `dashboard.domain.id` memakai branding **weddinvita** dengan halaman Tamu Undangan, Pesan & Preview, Foto & Lagu, dan Detail Acara. Sidebar desktop beralih menjadi drawer navigasi di ponsel; daftar tamu tetap tabel dan dapat digeser horizontal pada layar kecil. Formulir tambah/edit memakai drawer desktop dan sheet mobile. [Cakupan implementasi dan bukti pengujian](docs/weddinvita-cms-implementation.md).

CMS mengelola tambah/edit/hapus/aktif/nonaktif tamu, tautan pengganti, reset perangkat, foto pasangan, hingga sembilan foto galeri dengan foto utama, thumbnail dan pembesaran, lagu MP3, nama serta jam acara, tanggal, nama tempat, jam countdown, zona waktu acara (WIB, WITA, atau WIT), dan URL embed resmi Google Maps. Tautan baru berbentuk `https://invitation.domain.id/u/<kode-acak>` dengan kode 27 karakter (160 bit) berbeda untuk setiap tamu, tanpa nama pasangan atau acara. ID publik UUID acara tetap dipakai untuk metadata dan scope API. [Panduan rollout dan cutover seluruh akun](docs/guest-code-links.md) menjelaskan pencabutan link lama serta reset perangkat secara eksplisit. Metadata WhatsApp tetap dapat menampilkan nama dan informasi acara. Tautan rahasia yang baru dibuat/diganti tersimpan di database bersama nomor telepon opsional dan dapat disalin kembali dari daftar tamu. Hash tetap digunakan untuk memverifikasi akses; URL asli kini juga tersimpan dan hanya diberikan kepada admin. Link tamu lama tetap berlaku, tetapi tidak dapat dipulihkan dari hash: jika link asli sudah hilang, gunakan Tautan baru dan kirim ulang. Nomor 08… otomatis diubah ke 62…; format internasional +kode negara juga diterima. Tombol Kirim membuka api.whatsapp.com/send dengan pesan terisi agar emoji tidak rusak oleh redirect wa.me; admin menekan kirim dari WhatsApp. Template global mendukung {nama}, {link} (wajib), {tanggal}, dan {tempat}, dapat diedit di bagian Pesan WhatsApp & preview tautan. Judul dan deskripsi preview di bagian yang sama menghasilkan metadata HTML/Open Graph pada halaman publik; nama domain tetap mengikuti PUBLIC_ORIGIN. Template dan nomor telepon tidak diberikan melalui API undangan tamu. Thumbnail preview dapat diunggah/diganti/dihapus di bagian yang sama, terpisah dari galeri. JPG/PNG/WebP maksimal 12 MiB dikonversi menjadi JPEG 1200 × 630 dengan crop tengah. Thumbnail saja tersedia tanpa login di /preview-image/{id}, sehingga crawler WhatsApp dapat membacanya; galeri, foto pasangan, dan musik tetap memakai sesi. Penggantian atau penghapusan thumbnail mencabut URL gambar lama. Mengganti tautan mencabut tautan lama dan seluruh sesi/perangkat. Menonaktifkan tamu langsung mencabut sesi.

Di daftar tamu, pilih beberapa tamu pada halaman yang sama lalu tekan **Reset akses browser**. Setelah konfirmasi, CMS mencabut sesi aktif dan mengosongkan catatan browser tamu terpilih; tautan, data tamu, dan konfirmasi kehadiran tetap tersimpan. Aksi massal dan import Excel dikirim per 200 tamu lewat `POST /api/admin/guests/bulk` dan `POST /api/admin/guests/batch`; setiap paket disimpan atomik dalam satu transaksi, sehingga 1.000 tamu cukup lima request dan tidak terkena batas 120 request per menit. Jika satu paket gagal, tidak ada tamu dari paket itu yang tersimpan dan proses dapat dilanjutkan tanpa duplikat.

Jika tamu gagal membuka undangan, halaman pembuka menjelaskan penyebabnya (pemblokir iklan atau browser yang tidak didukung, batas browser, tautan tidak berlaku, koneksi) beserta langkah berikutnya. Isi **Nomor WhatsApp pengundang** di Detail Acara → Akses agar halaman itu juga menampilkan tombol untuk menghubungi pengundang; nomor hanya ditampilkan pada tautan tamu yang valid.

Pengunjung `/` tanpa sesi melihat halaman netral tanpa nama, tanggal, atau tempat acara siapa pun. Untuk tautan lama berbentuk `/#token`, isi `LEGACY_ROOT_TENANT` dengan slug tenant yang pratinjaunya perlu tetap tampil.

Fingerprint agent v4 melalui custom subdomain `validator.firsta.my.id`, region `ap`. Public key memang boleh dipublikasikan. Secret key hanya di server. Origin, challenge cookie, umur event, linked ID dan event ID diverifikasi menggunakan Server API v4. Identitas dari browser tidak dipercaya. Transaksi Postgres mengunci baris tamu sehingga request bersamaan tetap mengikuti batas browser. Di Detail Acara, atur batas global per undangan (default 3) dan aktif/nonaktifkan pembatasan untuk semua undangan dalam akun. Di Edit Tamu, pilih Tanpa limit untuk pengecualian per undangan. Pengubahan limit atau toggle mempertahankan seluruh catatan browser dan sesi, termasuk browser baru saat limit nonaktif. Saat limit diaktifkan kembali atau diturunkan, browser yang sudah tercatat tetap dapat masuk; browser baru ditolak jika batas tercapai. Visitor yang sama dapat kembali tanpa memakai slot baru; fingerprint mengenali profil/browser, bukan jaminan jumlah unit hardware fisik.

Ad blocker harus dinonaktifkan untuk tes CDN lokal. Helium terdeteksi sebagai anti-detect/tampering pada pengujian ini dan ditolak oleh kebijakan server yang ketat; uji juga Safari/Chrome biasa. Custom subdomain sudah Active dan environment Render `FINGERPRINT_ENDPOINT=https://validator.firsta.my.id` sudah diisi. Agent memakai `/web/v4/` dan `endpoints` pada subdomain tersebut, tetap dengan region `ap`. Alur tamu Chrome di domain produksi berhasil pada 14 Oktober 2026.

Media disimpan di tiga belas slot Postgres; foto didekode, diputar sesuai EXIF, diperkecil dan dikonversi ke WebP. Ini cukup untuk undangan kecil. Gunakan object storage jika galeri besar; transfer media memakai bandwidth database. Audio MP3, M4A/AAC, WAV, OGG/Opus, FLAC, dan WebM dibatasi 25 MiB. MP3 divalidasi per frame dan disimpan utuh; format lain didekode dan dikonversi menjadi MP3 untuk pemutaran browser. Input, hasil konversi, dan waktu pemrosesan dibatasi; upload gagal mempertahankan lagu sebelumnya. Fixture tes `tests/fixtures/silence.mp3` adalah 40 frame MPEG-1 Layer III hening yang dibuat sendiri, bukan lagu produksi; decoder macOS memeriksanya. Fixture `silence-id3.mp3` memakai audio hening yang sama dengan dua tag ID3v2 untuk menguji upload metadata berlapis. Fixture audio dalam format lain juga dibuat dari audio hening yang sama. Media hanya dilayani kepada sesi admin/tamu aktif, dengan dukungan Range. Setiap URL media tidak pernah berubah isinya (ID baru saat diganti), jadi browser menyimpannya (`Cache-Control: private, max-age=31536000, immutable`, ETag, 304), dan request Range hanya membaca potongan yang diminta dari Postgres. Thumbnail galeri 480 px (`/media/{id}?size=thumb`) dibuat saat pertama diminta. MP3 di atas 6 MiB dikodekan ulang ke 128 kbps, dan lagu baru diunduh saat mulai diputar.

Di Pesan & Preview, **Jenis pratinjau: Privat** membuat tautan tamu hanya menampilkan “Undangan untuk Anda” tanpa nama, tanggal, tempat, atau gambar sebelum tamu lolos pemeriksaan browser. Di Edit Tamu, **Nama yang dilihat tamu** dipakai di sampul, daftar ucapan, dan `{nama}`, sehingga catatan seperti “(kantor)” tetap hanya di CMS. Ucapan dapat disembunyikan dari tamu lain lewat tombol Baca di daftar tamu. **Export tanpa tautan** menghasilkan Excel berisi nama, nomor, dan konfirmasi kehadiran tanpa tautan pribadi. Login admin juga dibatasi 10 kata sandi salah per akun per 15 menit.

Menekan **Buka WhatsApp** menandai tamu sebagai terkirim; filter status **Belum dikirim** dan kartu ringkasan menunjukkan siapa yang belum menerima tautan, dan menu ⋯ dapat membatalkan tanda itu. Membuat tautan baru mengembalikan tamu ke Belum dikirim. Di layar ponsel daftar tamu tampil sebagai kartu dengan tombol Salin dan WhatsApp yang langsung terlihat. Import Excel menandai baris yang nomor WhatsApp atau namanya sudah ada (di daftar tamu atau baris sebelumnya) dan melewatinya secara bawaan.

Di undangan, tiap acara punya tombol **Simpan ke Google Calendar** dan **Kalender lain (.ics)** yang memakai tanggal, jam yang diketik di CMS, dan zona waktu acara (tanpa jam menjadi acara sehari penuh; tanpa jam selesai dianggap dua jam). Bagian lokasi punya tombol petunjuk arah Google Maps dan Waze berdasarkan nama tempat. Setelah tamu menyimpan konfirmasi, formulir diringkas menjadi kartu dengan tombol **Ubah konfirmasi**. Gambar QRIS opsional diunggah di Detail Acara → Hadiah dan tampil di bagian tanda kasih. Ponsel dengan memori 2 GB atau kurang dan mode hemat data tidak memakai efek parallax dan 3D saat menggulir. Halaman akses mengingatkan tamu untuk membuka tautan dari browser yang sama.

Di Detail Acara → Tampilan undangan, pasangan memilih tema (**Joglo Hutan** bawaan, **Malam Biru**, **Marun**, atau **Putih Klasik** yang terang tanpa ilustrasi) dan isi bagian pembuka: QS. Ar-Rum 30:21 bawaan, ayat atau kutipan sendiri (teks asli opsional, teks, sumber, dan makna), atau disembunyikan. Tema dipasang di server pada `<html data-theme>` agar warna tidak berkedip saat halaman dimuat.

Enam **tema adat** (Jawa, Sunda, Minangkabau, Batak, Bali, Bugis) menampilkan adegan 3D three.js di belakang undangan: pendopo joglo dengan gunungan, rumah julang ngapak, rumah gadang bergonjong, rumah bolon di tepi Danau Toba, candi bentar dengan penjor, dan kapal pinisi di laut, masing-masing dengan partikel (melati, daun, kilau emas, bara, kamboja, bintang). Semua model, tekstur, dan motif kain (kawung, anyaman bilik, pucuk rebung, gorga, patra, lipa' sabbe) dibuat lewat kode di `frontend/regional/`, tanpa file gambar. Modul three.js (sekitar 150 KB gzip) hanya diunduh untuk tema adat. Ponsel dengan memori 2 GB atau kurang, mode hemat data, dan browser tanpa WebGL menampilkan motif dan warna yang sama tanpa 3D; pengguna dengan reduced motion mendapat satu gambar diam. Kamera bergerak pelan mengikuti scroll.

Tampilan galeri dapat dipilih di **Foto & Lagu → Galeri undangan**. Mode bawaan **8 foto** menampilkan foto besar, penanda posisi, dan thumbnail 4 × 2 tanpa kolase. Mode **9 foto** memakai tampilan sebelumnya: foto besar, thumbnail geser, dan kolase. Mengganti mode tidak menghapus foto; mode 8 hanya menampilkan slot Foto 1–8 di CMS dan undangan, sementara Foto 9 tetap tersimpan.

## Sumbangan, konfirmasi & ucapan

Logo bank memakai artwork dari situs resmi [blu](https://blubybcadigital.id/) dan [Mandiri](https://www.bankmandiri.co.id/en/brandguideline), disimpan lokal sebagai WebP tanpa mengubah warna atau bentuk logo.

Rekening sumbangan disembunyikan sampai tombol “Kirim Hadiah” ditekan. Satu kartu ringkas memuat dua rekening beserta logo bank, nomor rekening, nama pemilik, dan tombol salin masing-masing. Rekening blu **0033 1600 0000** milik **Firsta Adi Pradana** dan Mandiri **1350018340537** milik **TALITHA SYAHDA ARUND**; nama pemilik ditampilkan di bawah nomor rekening dan tersedia pada label aksesibilitas. Masing-masing memiliki tombol salin (digit saja, termasuk nol di depan) dan pilihan salin manual jika clipboard tidak tersedia. Tamu yang sudah terverifikasi dapat memilih Hadir/Tidak hadir/Belum pasti, mengisi jumlah hadir 1–10 orang termasuk dirinya, dan ucapan opsional maksimal 1000 karakter. Satu jawaban per undangan tersimpan di Postgres dan dapat diperbarui dari perangkat yang terdaftar. Kosongkan ucapan untuk menghapusnya dari daftar. Preview admin/desain tidak dapat mengirim jawaban.

Ucapan tamu aktif terlihat oleh tamu lain, sepuluh per halaman; status kehadiran dan jumlah tamu hanya diberikan kepada tamu pemilik undangan serta admin. Dashboard tamu memuat konfirmasi, ucapan, dan rekap jumlah hadir untuk undangan aktif. Menghapus tamu juga menghapus jawabannya; menonaktifkan tamu menyembunyikan ucapan tanpa menghapus jawaban. Migrasi menambahkan tabel `wedding.responses` tanpa mengubah data tamu lama. Deployment menjalankan migrasi sekali sebelum mengganti backend. Startup service tidak menjalankan migrasi.

API `PUT /api/response` membutuhkan sesi tamu aktif dan Origin situs yang sesuai, membatasi 20 percobaan/menit per IP, dan menolak identitas tamu dari payload. `GET /api/invitation` memuat jawaban sendiri serta `canRespond`; `GET /api/wishes?page=1` hanya memuat nama, ucapan, dan waktu pembaruan. Pengiriman identik tidak mengubah waktu pembaruan. Pagination memakai offset sehingga daftar dapat bergeser jika ucapan diperbarui saat membaca.

## Verifikasi

```sh
npm test
npm run test:integration
```

Tes integrasi memerlukan Postman CLI, `TEST_DATABASE_DISPOSABLE=1`, serta `TEST_DATABASE_URL` dan `TEST_DATABASE_URL_UNPOOLED` pada `.env.test.local` menuju database disposable. Tes menghapus data pengujian. Jangan memakai koneksi produksi. Contoh lokal:

```sh
docker run --name invitation-test-db -e POSTGRES_PASSWORD=invitation-test -e POSTGRES_DB=invitation_test -p 127.0.0.1:55439:5432 -d postgres:18-alpine
cp .env.test.example .env.test.local
npm run test:integration
# Selesai pengujian:
docker stop invitation-test-db
docker rm -v invitation-test-db
```

Tes mempertahankan fixture legacy dan menjalankan backend Go sesungguhnya. Server API Fingerprint memakai Postman simulation melalui HTTP; log diperiksa untuk membuktikan request verifier terjadi. Koleksi Postman yang sama memeriksa RSVP, sesi admin, dan isolasi tenant. Output lengkap dicetak ke terminal. Kontrak API: `postman/specs/invitation.json`; koleksi `postman/collections/Wedding Invitation API`.

Tes deployment memeriksa pemilihan service dan state saat kegagalan. Untuk membuktikan ID container service lain tetap sama dengan Docker nyata:

```sh
docker build -f frontend/Dockerfile -t wedding-split-frontend:test .
docker build -f backend/Dockerfile -t wedding-split-backend:test .
npm run test:deploy
```

## Hosting

Untuk VPS Ubuntu 24.04 dengan repo GitHub private, lihat [setup GitHub Actions dan deployment Docker](docs/vps-deploy.md). Workflow build/tes berjalan pada pull request dan `main`; deploy VPS baru aktif setelah `VPS_DEPLOY_ENABLED=true` dan repository secrets diisi.

Repository: https://github.com/firstaadi-dev/wedding-invitation

Dua image mempunyai Dockerfile masing-masing. Caddy host mengelola HTTPS dan routing; port service hanya tersedia lewat localhost. Go menyuntikkan metadata WhatsApp pada template hasil build. CI membandingkan perubahan dengan commit terakhir yang berhasil dideploy, menyimpan pasangan image di VPS setelah sehat, dan hanya mengganti service yang terpengaruh. Detail cutover hosting lama, secrets, trigger manual, dan rollback ada di [panduan VPS](docs/vps-deploy.md).

## Desain

Scroll berhenti di batas section dengan native scroll snap; section panjang tetap bisa digulir. Konten masuk dengan perspektif 3D ringan, parallax hutan, kartu membulat dan bayangan berlapis. Kartu muncul bergantian dari kiri/kanan dengan fade-in setiap masuk layar, termasuk saat scroll kembali dari arah sebaliknya; animasi direset setelah kartu sepenuhnya keluar layar. Kartu tetap terlihat tanpa JavaScript/IntersectionObserver, saat menerima fokus keyboard, dan saat reduced motion aktif. Reduced motion mematikan snap, parallax dan gerakan konten.

- [Prompt amplop terbaru](docs/stitch-envelope-prompt.md)
- [Brief desain/pengembangan](docs/stitch-prompts.md)
- [Penyelarasan kartu dan map bersama Stitch](docs/stitch-card-notes.md)
- [Redesign CMS dengan branding weddinvita](docs/weddinvita-cms-results.md)
- [Proyek Google Stitch](https://stitch.withgoogle.com/projects/3122156932953261093)
- [Aset visual](docs/asset-prompts.md)
- [Status dan bukti verifikasi](docs/stitch-results.md)

Nama kedua acara, tanggal, nama tempat, dan jam acara bisa diubah melalui CMS. Countdown memakai tanggal, jam tujuan, dan zona waktu acara (WIB/WITA/WIT) yang dapat diatur (bawaan 22 November 2026 pukul 00.00). Template WhatsApp mendukung token tanggal serta tempat agar pesan mengikuti pengaturan acara. Migrasi memperluas slot galeri tanpa menghapus foto lama. Peta embed dapat diisi di CMS; tamu membuka Google Maps melalui tombol di embed peta. Perangkat mobile fisik, performa jaringan seluler dan runtime reduced motion belum diuji. Safari desktop telah melewati verifikasi tamu produksi dan membuka segel. Bukti build/test/runtime serta status custom subdomain tersedia di dokumen verifikasi.

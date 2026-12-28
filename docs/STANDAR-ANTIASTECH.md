# Standar Produk AntiasTech

Acuan bersama untuk semua aplikasi AntiasTech (myfinaa, Rampio, MyVault, Wedding Invitation).
Sumber kebenaran: repo myfinaa (`asepms2023/my-finance`). Bila dokumen ini dan kode myfinaa berbeda, ikuti kode myfinaa lalu perbarui dokumen ini.

## 1. Merek

- Nama merek: **AntiasTech** (tanpa "Studio"). "Antias" warna teks, "Tech" teal `#0d9488` (latar gelap: `#2dd4bf`).
- File logo: `frontend/src/assets/brand/antiastech-logo.svg` (kubus + tulisan) dan `antiastech-mark.svg` (kubus saja). Salin apa adanya, jangan digambar ulang.
- Label di aplikasi: "Managed by AntiasTech" / "Dikelola oleh AntiasTech" (dirawat pengembang) atau "Powered by AntiasTech" (dikelola pemilik), dipilih lewat env `VITE_SERVICE=managed|powered`.
  - Kode acuan: `frontend/src/shared/brand.js` dan `frontend/src/shared/StudioBadge.jsx`.
  - Tampil di: panel kiri halaman login (logo lengkap), bawah menu samping laptop, dan footer halaman di HP (kubus kecil + teks).
- Logo merek aplikasi masing-masing (myfinaa, Rampio, dst.) tetap milik aplikasinya; AntiasTech hanya label pengelola.

## 2. Dua bahasa (EN / ID)

### Frontend
- Mesin: `frontend/src/i18n/index.js`. API: `t(kunci, {nilai})`, `setLang('EN'|'ID')`, `useLang()`, `lazy(() => ...)` untuk teks di tingkat file, `sLOCALE` (`id-ID` / `en-GB`) untuk format tanggal.
- Teks per modul di `frontend/src/i18n/text/<modul>.js`, format `kunci: ['English', 'Bahasa Indonesia']`. Isian `{nama}` diisi saat tampil dan tidak diterjemahkan. Teks yang dipakai lebih dari satu modul ada di `common.js`.
- Bahasa disimpan di `localStorage` (`<app>_lang`) dan di akun (server). Perangkat baru yang belum pernah memilih mengikuti bahasa HP/browser (`id`/`in` → ID).
- Ganti bahasa = simpan pilihan ke akun dulu, lalu **muat ulang halaman** (`shared/langSwitch.js`). Dengan begitu semua teks dijamin ikut berganti, termasuk teks dari server dan data yang tersimpan sementara, sehingga tidak ada bug teks campur.
  - Yang dipertahankan setelah dimuat ulang: halaman, posisi gulir, kartu yang terbuka, filter, dan tab (lihat bagian 5, "ingatan tampilan").
  - Kalau ada form yang sedang diisi di pop-up, tanya konfirmasi dulu (`hasOpenForm`), karena isiannya akan hilang.
  - Tombol `EN | ID` di navbar (`shared/LangToggle.jsx`).
- **Dilarang:** teks Inggris yang ditulis langsung di JSX (`` `To ${nama}` ``), menempelkan nama + potongan kalimat (`{nama}{t('sPassword')}`), dan menampilkan kode mentah server (`ACTIVE`, `PARTNER`, `CLOSED`, `PASS`, `expense`).
  - Kode → teks lewat satu peta, contoh `shared/codeLabel.js`.
  - Kalimat yang memuat nama ditulis utuh dengan isian: `'Reset password {name}'`.
- Nama modul & navigasi boleh tetap bahasa Inggris bila itu keputusan aplikasinya (myfinaa: ya). Field, isi dropdown, dan menu yang diputuskan tetap Inggris (Rampio) tidak diterjemahkan.

### Backend
- Service menulis pesan dalam bahasa Inggris. Teks Inggris itu sekaligus kunci katalog ID di `backend/core/i18n.py` (`vID`), seperti gettext.
- Bahasa dari header `X-<APP>-Lang` yang dikirim frontend. `res()` menerjemahkan `Message`, dan `tr_data()` menerjemahkan teks sistem di dalam `Data`.
- Pesan berisi nilai memakai pola `{0}`, `{1}` (mis. `'{0} only has {1} free'`). Nama kolom di pesan validasi diterjemahkan lewat `_vFIELD`.
- Kolom isian pengguna (`Name`, `Note`, dll.) tidak pernah diterjemahkan (`_sKEEP`, `_sFREE`).
- Nama bulan di label/tanggal dari server ikut ID: May→Mei, Aug→Agu, Oct→Okt, Dec→Des (`id_months`).
- Setiap pesan error baru wajib punya terjemahan ID. Cek otomatis: jalankan semua tes dengan bahasa dipaksa ID, lalu catat pesan yang hasil terjemahannya sama dengan teks Inggris.

### Gaya bahasa ID
- Santai tapi sopan seperti Gojek/GoPay. Pakai "kamu" dan "nggak"; hindari slang kasar seperti "kasih".
- Istilah orang awam: "batas belanja" (bukan Expense Cap), "tanggal mulai pakai" (bukan go-live), "Aktif/Nonaktif" untuk on/off.
- Pesan error menyebut apa yang salah dan apa yang harus dilakukan, dengan angka bila ada. Contoh: "Saldo Cash nggak cukup: tersedia Rp 133.000, kurang Rp 1.000.000."
  - Tanpa format teknis seperti `(YYYY-MM)`.
- Satu benda satu nama di semua tempat (myfinaa: selalu "goal", bukan kadang "target").
- Email: dua bahasa dalam satu email, Indonesia dulu, lalu pemisah, lalu Inggris (miring).

## 3. Format angka & tanggal
- Rupiah tampil tanpa sen: `formatRp()` di `shared/money.js` (hitungan tetap presisi di backend dengan Decimal). Input nominal pakai `MoneyInput` (pemisah ribuan otomatis).
- Tanggal tampil lewat `fmtDate()` di `shared/dates.js` (contoh "24 Nov 2026"), bukan ISO `2026-11-24`. Label periode lewat `periodLabel()`.

## 4. Tabel, daftar, filter, sort
- Kepala kolom: klik untuk urutkan; ikon filter per kolom berisi pilihan nilai unik dan rentang untuk angka/tanggal.
  - Kode acuan: `shared/table/ColHead.jsx`, `colTable.js`, `useColTable.jsx`.
  - Chip filter aktif tampil di atas tabel, dengan tombol hapus.
- Bilah cari + Filter & urutkan untuk daftar kartu (HP): `shared/FilterBar.jsx`. Panel filter muncul sebagai lembar bawah di HP.
- Paging: `usePaged` / `PagedList` di `shared/Collapsible.jsx`.
  - Pilihan baris 3/5/10/50/100.
  - "Tampilkan lebih banyak (+n)", serta tombol sebelumnya/berikutnya dengan teks "1–3 dari 19".
  - myfinaa mulai 3 baris. Aplikasi lain boleh punya angka awal sendiri bila sudah diputuskan (Rampio: 10).
- HP: tabel lebar boleh digeser ke samping di dalam wadahnya sendiri (`tbl-scroll`), dan judul kolom menempel.
  - Halaman tidak boleh meluber keluar layar.
  - Daftar panjang di HP lebih baik berupa kartu.
- Kartu bisa dibuka-tutup (`Collapsible`), dan keadaannya diingat selama aplikasi terbuka (lihat bagian 5, "ingatan tampilan").

## 5. Pola UI lain
- **Ingatan tampilan** (`shared/sticky.js`, `useSticky` = seperti `useState`, disimpan di sessionStorage). Yang diingat: kartu terbuka/tertutup, filter, urutan, jumlah baris, halaman paging, tab, periode, dan posisi gulir per menu.
  - Pindah menu lalu kembali: semuanya masih seperti terakhir dibuka.
  - Ingatan dihapus saat logout, saat sesi habis, atau saat aplikasi/browser ditutup.
  - Isian form pop-up tidak ikut diingat.
- Notifikasi proses (toast) di kanan atas: hijau berhasil, merah gagal (`shared/Toast.jsx`). Konfirmasi aksi berisiko di tengah (`shared/useConfirm.jsx`), dengan tombol merah untuk aksi bahaya.
- Tombol Simpan nonaktif sampai isian wajib lengkap, dengan kalimat petunjuk di bawahnya ("Isi nominal, kategori, dan dompet dulu.").
- Saldo/batas kurang ditampilkan langsung di form sebelum disimpan.
- Penjelasan & rumus: `Note`, `InfoIcon`, `Calc` (`shared/Explain.jsx`), dengan mode Ikon / Teks lengkap / Sembunyikan per akun. Peringatan selalu tampil.
- Tema terang/gelap + warna aksen per user; tombol tema & bahasa di navbar.

## 6. Kode
- Prefix tipe variabel (`s`, `n`, `b`, `a`, `v`, `d`, `fn`), parameter fungsi `p…`. Key JSON API tanpa prefix.
- **Maksimal 350 baris per file kode.** Cek: `git ls-files | grep -E "\.(py|jsx?)$" | xargs wc -l | sort -rn | awk '$1>350'`.
  - Pecah per bagian yang utuh. Python: misalnya `goal_items.py` → `goal_items_tree.py`, `goal_items_terms.py`, `goal_items_link.py`; fungsi yang dipindah diimpor balik di baris paling bawah file asal, supaya pemanggil lama tetap jalan. React: komponen kecil dan lembar (sheet) dipindah ke file `…Parts.jsx` / `…Sheets.jsx`. File baru tidak mengimpor file asal (tanpa impor melingkar).
  - Pengecualian hanya untuk file **data**: teks terjemahan (`i18n/text/*.js`, `core/i18n_id.py`).
  - Setelah memecah: lint, build, semua tes, dan hasil endpoint dibandingkan dengan sebelum dipecah (harus identik).
- React + Tailwind; CSS, gambar, dan ikon di folder khusus, tidak di-hardcode.
- Lint wajib menolak nama yang tidak terdefinisi (`no-undef` di `.oxlintrc.json` dengan `env.browser`), supaya `X is not defined` tertangkap saat build, bukan saat dipakai. Backend: `pyflakes` tanpa "undefined name".
- Bacaan database yang saling lepas boleh paralel (`backend/core/par.py`, maks. 4 thread). Pertahankan hanya bila terbukti lebih cepat di Atlas M0; batas operasi per detik di M0 bisa membuat paralel justru lebih lambat.

## 7. Keamanan (wajib)
- Cookie httpOnly + header klien (`X-<APP>-Client: web`) sebagai penjaga CSRF. Penguncian akun setelah salah login berulang, dengan pesan gagal yang seragam.
- Lupa password: balasan identik untuk email terdaftar, tidak terdaftar, dan email gagal terkirim (cegah tebak email).
- Semua akses data dicek pemiliknya di server (IDOR). Field tambahan di request diabaikan (mass assignment). Nominal dan tanggal divalidasi di server.
- Unggahan: tipe & ukuran dibatasi, zip bomb dan XXE ditolak. Sel ekspor Excel diawali `=` tidak dijadikan rumus.
- Header keamanan: CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy. API mengirim `Cache-Control: no-store`. Tanpa sourcemap dan tanpa `/docs` di produksi.
- `.env` tidak pernah di-commit. Rahasia (connection string, password, App Password, JOB_KEY) tidak pernah diminta lewat chat.

## 8. Cara kirim perubahan
- Lebih dari 5 file berubah: satu script Python (`ROOT = r"D:\M Asep S\<folder-project>"`, isi file base64, langsung menimpa, tanpa backup). Maksimal 5 file: kirim filenya, masing-masing dengan alamat tujuan lengkap.
- Script diuji dulu: terapkan ke salinan kode sebelum perubahan, lalu bandingkan semua file dengan hasil akhir (harus identik).
- Sebutkan dengan jelas bila ada bagian yang tidak boleh langsung di-deploy.
- Sebelum membangun tampilan baru, tunjukkan rancangan/gambarnya dulu; build setelah disetujui.

## 9. Standar pengujian (audit)

Urutan:
1. Uji lokal (database tiruan/dev).
2. Uji di localhost pemilik dengan database dev.
3. Cek pasif produksi.

Aturan keselamatan:
- Uji yang menulis data dan simulasi serangan hanya di lokal/dev. Produksi hanya dibaca (GET), tanpa login oleh Claude.
- Claude tidak pernah mengetik password. Pemilik login sendiri di Chrome.
- Data uji diberi label `[UJI]`, lalu dibatalkan/dihapus setelah selesai. Saldo dibandingkan sebelum dan sesudah.

Sudut pandang yang dipakai:
1. **Orang awam** (tidak paham teknologi & keuangan): istilah, angka, peringatan, dan petunjuk bisa dimengerti tanpa bantuan.
2. **QA/Analyst:** setiap form diuji positif dan negatif lewat layar, bukan hanya lewat API:
   - kosong, nilai 0, minus, huruf, terlalu besar, tanggal mustahil/masa depan/lewat, duplikat, melebihi saldo/batas, karakter berbahaya;
   - pesan muncul di tempat yang benar.
3. **Developer:** regresi otomatis, lint `no-undef`, build, `npm audit`, `pip-audit`, jumlah query per endpoint, ukuran bundle.
4. **Penyerang:**
   - tanpa login, CSRF, JWT palsu (`alg none`, kunci salah), injeksi NoSQL;
   - IDOR ke data user lain, mass assignment;
   - XSS, formula Excel, unggahan berbahaya, path traversal;
   - brute force, enumerasi email, mode demo.

Cakupan tampilan:
- Screenshot halaman penuh semua menu, tab, dan bagian Settings dengan semua kartu dibuka.
- 3 ukuran (HP 390 px, tablet 768 px, laptop 1366 px), dalam ID dan EN.
- Pindai teks: kode mentah, tanggal ISO, bulan Inggris di mode ID, `undefined/NaN`, kalimat Inggris di mode ID.
- Penjelajahan otomatis: 0 error konsol, 0 request gagal, 0 elemen meluber.

Rumus:
- Angka emas (golden test).
- Angka di layar dicocokkan dengan hitungan server (contoh: total = jumlah dompet, sisa = masuk − keluar).

Performa:
- Ukur di localhost dengan Atlas, minimal 3 kali per endpoint. Catat sebelum/sesudah.
- Di React dev, StrictMode memanggil efek dua kali; jangan dihitung sebagai beban produksi.

Laporan:
- Gaya ISO/IEC 27001: ringkasan, cakupan, tabel temuan (ID, tingkat Tinggi/Sedang/Rendah, modul, temuan, perbaikan), hasil uji, pentest, performa, pemetaan kontrol Annex A, risiko tersisa.
- Jujur soal yang belum diuji (produksi setelah login, HP sungguhan, orang awam sungguhan).

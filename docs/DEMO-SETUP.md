# Panduan Demo myfinaa

Demo memakai **kode yang sama** dengan myfinaa asli. Perbedaannya hanya pengaturan (Environment Variables):
`APP_DEMO=true` + database berawalan `DEMO`. Aplikasi menolak jalan kalau keduanya tidak berpasangan,
jadi data pribadi (DBMYFIN / DVMYFIN) tidak mungkin ikut direset.

Isi demo: pasangan dummy **Bima** (`demo-pria`) & **Sari** (`demo-wanita`), password `demo123`,
data 5 periode sampai hari ini (4 periode lalu sudah ditutup), goal bersama "Liburan Keluarga ke Jepang" lengkap dengan pos, agenda & setoran.
Data dibuat ulang setiap hari pukul 00.00 WIB.

Boleh di demo: ekspor Excel, impor Excel dari file sendiri (file tidak disimpan, hilang saat reset).
Dikunci di demo (server menolak, tombol tetap terlihat tapi nonaktif dengan label 🔒 Demo):
template contoh (dipakai maupun diunduh), arsip data lama, profil, ganti password, lupa password, PIN,
perangkat tepercaya, sidik jari, reset password pasangan, pengaturan bersama, start date, bersih-bersih storage, email.
Goal contoh sengaja bukan isi template jualan (pernikahan/rumah/pendidikan).

---

## 1. Kirim kode ke repo demo (sekali, lalu tiap ada update)

Dari folder myfinaa di laptop (CMD):

```
cd /d "D:\M Asep S\my-finance"
git remote add demo https://mohamadasepshayfullah@github.com/mohamadasepshayfullah/keuanganku.git
git push demo main
```

- Baris `git remote add` cukup sekali. Update berikutnya cukup `git push demo main`.
- Saat pertama push, akan muncul jendela login GitHub: masuk dengan akun **mohamadasepshayfullah** (bukan asepms2023).

## 2. Vercel: project API (backend)

Vercel (akun demo) → **Add New → Project** → pilih repo `keuanganku`.

| Isian | Nilai |
|---|---|
| Project Name | `keuanganku-api` |
| Root Directory | `backend` |
| Framework Preset | Other / FastAPI (biarkan terdeteksi otomatis) |

**Environment Variables** (isi sendiri, jangan dikirim ke siapa pun):

| Nama | Nilai |
|---|---|
| `APP_ENV` | `production` |
| `APP_DEMO` | `true` |
| `MONGODB_DB` | `DEMOMYFIN` |
| `MONGODB_URI` | connection string Atlas demo (user `Antias-test`) |
| `JWT_SECRET_KEY` | teks acak minimal 32 karakter (berbeda dari myfinaa asli) |
| `JOB_KEY` | teks acak lain (dipakai cron-job.org) |
| `FRONTEND_ORIGIN` | `https://keuanganku.vercel.app` (alamat project frontend di langkah 3) |

Tidak perlu `GMAIL_SENDER_EMAIL` / `GMAIL_APP_PASSWORD`: demo tidak mengirim email.

Deploy. Catat alamatnya, misalnya `https://keuanganku-api.vercel.app`.

## 3. Vercel: project frontend

Add New → Project → repo `keuanganku` lagi.

| Isian | Nilai |
|---|---|
| Project Name | `keuanganku` |
| Root Directory | `frontend` |
| Framework Preset | Vite |

Tidak ada Environment Variables. Deploy.

Lalu arahkan `/api` ke backend demo (bukan ke myfinaa asli):
project `keuanganku` → **CDN → Routing Rules → Add Rule**

| Isian | Nilai |
|---|---|
| Name | `API demo` |
| Type | Rewrite |
| Source | `/api/:path*` |
| Destination | `https://keuanganku-api.vercel.app/api/:path*` |

Kalau form meminta pola regex, pakai Source `^/api/(.*)$` dan Destination `https://keuanganku-api.vercel.app/api/$1`.

Publish. Aturan ini dijalankan **sebelum** `vercel.json`, jadi demo tidak pernah menyentuh API myfinaa asli.

**Cek wajib:** buka `https://keuanganku.vercel.app/api/auth/demo`. Harus muncul `"Demo":true`.
Kalau `"Demo":false`, aturan Routing Rules belum benar: **jangan** dipakai dulu (masih mengarah ke API asli).

## 4. Isi data pertama + reset harian (cron-job.org)

cron-job.org → **Create cronjob**

| Isian | Nilai |
|---|---|
| Title | `Demo myfinaa reset` |
| URL | `https://keuanganku-api.vercel.app/api/jobs/demo-reset` |
| Schedule | setiap hari 00:00, zona waktu Asia/Jakarta |
| Advanced → Request method | `POST` |
| Advanced → Headers | `X-MYF-JOB-KEY` = nilai `JOB_KEY` dari langkah 2 |
| Advanced → Timeout | 30 detik (paling lama) |

Simpan, lalu klik **Test run / Execute now** sekali supaya data demo langsung terisi
(database masih kosong sebelum ini). Hasil yang benar: `"Message":"Demo data reset"`.

Pembuatan data butuh sekitar 15–30 detik. Kalau cron-job.org melaporkan *timeout*, cek dulu
`https://keuanganku.vercel.app/login`: biasanya data tetap selesai dibuat.

## 5. Coba

Buka `https://keuanganku.vercel.app` → klik kartu **Bima** atau **Sari**.

## Catatan

- Setiap reset, semua pengunjung otomatis keluar (sesi ikut terhapus) dan data kembali seperti semula.
- Reset juga bisa dijalankan dari laptop dengan `.env` khusus demo: `python -m scripts.demo_reset`.
- Satu cluster Atlas dipakai bersama demo aplikasi lain (Rampio, simpanaa, Dagario), tiap aplikasi punya
  database `DEMO…` dan user database sendiri.

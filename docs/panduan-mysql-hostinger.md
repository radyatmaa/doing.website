# Panduan Aktivasi MySQL/MariaDB Gratis di Hostinger (Skala 30+ Input Bersamaan)

Panduan ini disusun untuk paket Hostinger (2 CPU, 3 GB RAM, 60 PHP Workers) agar portal internal **do/ing architecture** mampu melayani **≥ 30 input bersamaan** dan **150–250 pengguna aktif** dengan MySQL/MariaDB bawaan Hostinger (tanpa biaya tambahan).

> [!IMPORTANT]
> **Aman untuk deploy tanpa downtime:** Jika Anda men-deploy kode terbaru sebelum membuat file konfigurasi MySQL, portal akan tetap berjalan normal menggunakan SQLite seperti biasa. Portal otomatis beralih ke MySQL segera setelah file `.doing-secrets/db-config.php` dipasang.

---

## 1. Buat Database MySQL Gratis di hPanel Hostinger

1. Masuk ke **hPanel Hostinger** → menu **Databases** → **Management**.
2. Pada bagian **Create a New MySQL Database and Database User**, isi:
   - **Database Name:** misalnya `doing_portal` (Hostinger akan otomatis memberi awalan seperti `u844020697_doing_portal`).
   - **Username:** misalnya `doing_user` (menjadi `u844020697_doing_user`).
   - **Password:** buat kata sandi kuat (simpan di pengelola kata sandi).
3. Klik **Create**.

---

## 2. Pasang File Konfigurasi di Luar `public_html`

Simpan konfigurasi di folder `.doing-secrets/` (di samping `public_html`, satu folder dengan kunci enkripsi `da.key`) agar **tidak pernah terhapus saat deploy ulang**:

1. Buka **File Manager** di hPanel (atau lewat SSH).
2. Masuk ke folder induk di atas `public_html` (biasanya `/home/u844020697/domains/doing-architecture.com/`).
3. Masuk ke folder `.doing-secrets/` (buat jika belum ada, izin folder `0750`).
4. Buat file baru bernama **`db-config.php`** (salin dari `portal/api/db-config.example.php`), isi dengan kredensial dari langkah 1:

```php
<?php
return [
    'driver'   => 'mysql',
    'host'     => '127.0.0.1',
    'port'     => 3306,
    'database' => 'u844020697_doing_portal',
    'username' => 'u844020697_doing_user',
    'password' => 'ISI_PASSWORD_MYSQL_ANDA',
    'charset'  => 'utf8mb4',
];
```

5. Atur izin file `db-config.php` menjadi **`0600`** (hanya bisa dibaca oleh akun server Anda).

---

## 3. Pindahkan Data Lama dari SQLite ke MySQL (Bila Sudah Ada Data)

Jika portal sudah pernah dipakai dan memiliki data di `doing-data/portal.sqlite`, jalankan migrasi lewat **SSH Access** di hPanel:

```bash
cd ~/domains/doing-architecture.com/public_html

# 1. Cek koneksi MySQL dan hitung baris data lama (tidak mengubah apa pun)
php portal/api/migrate-to-mysql.php --check

# 2. Jalankan migrasi dan verifikasi otomatis
php portal/api/migrate-to-mysql.php
```

- Skrip ini **tidak menghapus** `portal.sqlite` lama, sehingga file lama tetap aman sebagai cadangan.
- Jika portal masih baru (belum ada data), Anda tidak perlu menjalankan migrasi — cukup buka `/portal/` di browser dan tabel MySQL akan dibuat otomatis sekali saja.

---

## 4. Aktifkan Cron Backup Harian (Disarankan)

Agar proses backup harian tidak berjalan di tengah jam sibuk user, pastikan cron job aktif di **hPanel → Advanced → Cron Jobs** (jam `59 16 * * *` bila server UTC = `23:59 WIB`):

```bash
/usr/bin/php /home/u844020697/domains/doing-architecture.com/public_html/portal/api/backup.php --cron
```

Backup terenkripsi `.dab` tetap otomatis mengekspor seluruh isi database MySQL ke arsip terenkripsi harian (tanpa perlu `mysqldump`).

---

## 5. Optimasi Tambahan (Opsional, Gratis)

- **Cloudflare CDN (Free):** Arahkan nameserver domain ke Cloudflare agar trafik situs publik (portofolio, jurnal, company profile) dilayani oleh cache Cloudflare dan tidak memakan jatah 60 PHP Workers milik portal internal.
- **Kembali ke SQLite (Rollback darurat):** Jika suatu saat perlu kembali sementara ke SQLite, cukup ubah nama `.doing-secrets/db-config.php` menjadi `db-config.php.off` — portal langsung kembali membaca `doing-data/portal.sqlite`.

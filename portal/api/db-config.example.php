<?php
/**
 * Contoh konfigurasi MySQL/MariaDB untuk portal do/ing architecture (Hostinger).
 *
 * CARA PAKAI:
 *   1. Salin berkas ini ke LUAR public_html agar aman dari deploy ulang:
 *      /home/<user>/domains/doing-architecture.com/.doing-secrets/db-config.php
 *      (atau ../doing-data/db-config.php di samping public_html)
 *   2. Isi database, username, dan password dari hPanel Hostinger → Databases → Management.
 *   3. JANGAN pernah commit berkas db-config.php asli ke Git.
 *
 * Jika berkas ini belum dibuat, portal otomatis memakai SQLite WAL seperti biasa.
 */
return [
    'driver'   => 'mysql',
    'host'     => '127.0.0.1',
    'port'     => 3306,
    'database' => 'u844020697_doing_portal',
    'username' => 'u844020697_doing_user',
    'password' => 'GANTI_DENGAN_PASSWORD_MYSQL_HOSTINGER',
    'charset'  => 'utf8mb4',
];

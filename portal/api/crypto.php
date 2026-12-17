<?php
/**
 * do/ing architecture — Enkripsi data sensitif (AES-256-GCM, OpenSSL)
 *
 * Kunci 32 byte dicari berurutan:
 *   1. variabel lingkungan DA_SECRET_KEY (base64)
 *   2. file di LUAR folder web:  <induk public_html>/.doing-secrets/da.key   (disarankan)
 *   3. cadangan: portal/api/data/.da.key  (folder data diblokir .htaccess)
 * Bila belum ada, kunci dibuat otomatis di lokasi pertama yang bisa ditulis (2, lalu 3).
 *
 * PENTING: kehilangan kunci = data terenkripsi & cadangan tidak bisa dibuka lagi.
 * Unduh salinan da.key lewat File Manager dan simpan di tempat aman (bukan di server yang sama).
 *
 * Nilai terenkripsi berbentuk "enc:v1:<base64(iv|tag|ciphertext)>". Nilai lama tanpa awalan
 * dianggap teks biasa (dibaca apa adanya) sehingga data lama tetap terbaca dan terenkripsi saat disimpan ulang.
 */
declare(strict_types=1);

const DA_ENC_PREFIX = 'enc:v1:';

require_once __DIR__ . '/paths.php';

/** Lokasi file kunci yang dipakai (konsisten antara HTTP dan CLI/cron lewat da_site_root()). */
function da_key_candidates(): array {
    $out = [];
    $siteRoot = da_site_root();
    if ($siteRoot !== '' && $siteRoot !== '/') {
        $parent = dirname($siteRoot);
        if ($parent !== '' && $parent !== '/') {
            $out[] = $parent . '/.doing-secrets/da.key';
        }
    }
    // Kompatibilitas mundur: bila DOCUMENT_ROOT berbeda (mis. symlink hosting) dan sudah punya kunci di sana.
    $docRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
    if ($docRoot !== '' && $docRoot !== $siteRoot) {
        $docParent = dirname($docRoot);
        if ($docParent !== '' && $docParent !== '/') {
            $alt = $docParent . '/.doing-secrets/da.key';
            if (!in_array($alt, $out, true)) {
                $out[] = $alt;
            }
        }
    }
    $out[] = __DIR__ . '/data/.da.key';
    return $out;
}

/** Tulis file kunci secara atomik dengan izin 0600 + .htaccess penolak akses web. */
function da_write_key_file(string $path, string $keyBytes): bool {
    $dir = dirname($path);
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
        return false;
    }
    if (!is_writable($dir)) {
        return false;
    }
    da_deny_htaccess($dir);
    $tmp = $path . '.tmp' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, base64_encode($keyBytes) . "\n", LOCK_EX) === false) {
        return false;
    }
    @chmod($tmp, 0600);
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        return false;
    }
    @chmod($path, 0600);
    return true;
}

/** Pindahkan kunci lama dari portal/api/data/.da.key ke luar folder web (sekali jalan, aman terhadap redeploy). */
function da_try_migrate_key_outside(string $legacyPath, string $keyBytes, array $cands): string {
    if (!str_starts_with($legacyPath, __DIR__ . '/')) {
        return $legacyPath;
    }
    foreach ($cands as $dest) {
        if ($dest === $legacyPath || str_starts_with($dest, __DIR__ . '/')) {
            continue;
        }
        if (is_file($dest)) {
            continue;
        }
        if (da_write_key_file($dest, $keyBytes)) {
            // Verifikasi salinan identik sebelum menandai berkas lama agar tidak pernah kehilangan kunci.
            $verify = base64_decode(trim((string)@file_get_contents($dest)), true);
            if (is_string($verify) && hash_equals($keyBytes, $verify)) {
                @rename($legacyPath, $legacyPath . '.moved-' . gmdate('Ymd-His'));
                error_log('do/ing portal: kunci enkripsi dipindahkan ke luar folder web: ' . $dest);
                return $dest;
            }
        }
    }
    return $legacyPath;
}

/** Mengembalikan [kunci biner 32 byte, sumber] — membuat kunci baru (dengan flock) hanya bila belum ada di mana pun. */
function da_secret_key_info(): array {
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $env = getenv('DA_SECRET_KEY');
    if (is_string($env) && $env !== '') {
        $k = base64_decode($env, true);
        if (is_string($k) && strlen($k) === 32) {
            return $cache = [$k, 'env'];
        }
    }
    $cands = da_key_candidates();
    foreach ($cands as $path) {
        if (is_file($path) && is_readable($path)) {
            $k = base64_decode(trim((string)@file_get_contents($path)), true);
            if (is_string($k) && strlen($k) === 32) {
                $finalPath = da_try_migrate_key_outside($path, $k, $cands);
                return $cache = [$k, $finalPath];
            }
        }
    }

    // Kunci belum ada: pakai flock agar dua permintaan bersamaan tidak saling menimpa kunci baru.
    $lockFile = da_data_dir() . '/key-init.lock';
    $lock = @fopen($lockFile, 'c');
    if ($lock) {
        @flock($lock, LOCK_EX);
    }
    try {
        // Cek ulang di dalam lock barangkali proses lain baru saja membuat kunci.
        foreach ($cands as $path) {
            if (is_file($path) && is_readable($path)) {
                $k = base64_decode(trim((string)@file_get_contents($path)), true);
                if (is_string($k) && strlen($k) === 32) {
                    return $cache = [$k, $path];
                }
            }
        }
        $new = random_bytes(32);
        foreach ($cands as $path) {
            if (da_write_key_file($path, $new)) {
                return $cache = [$new, $path];
            }
        }
    } finally {
        if ($lock) {
            @flock($lock, LOCK_UN);
            @fclose($lock);
        }
    }
    throw new RuntimeException('Kunci enkripsi tidak bisa dibuat: folder kunci tidak bisa ditulis.');
}

function da_secret_key(): string {
    return da_secret_key_info()[0];
}

/** true bila kunci disimpan di luar folder web (lokasi yang disarankan). */
function da_key_outside_webroot(): bool {
    $src = da_secret_key_info()[1];
    return $src === 'env' || !str_starts_with($src, __DIR__ . '/');
}

/** Sidik jari pendek kunci aktif (HMAC satu arah, bukan rahasia) untuk mendeteksi pergantian kunci tak sengaja. */
function da_key_fingerprint(): string {
    return substr(hash_hmac('sha256', 'da-key-fp-v1', da_secret_key()), 0, 16);
}

/**
 * Verifikasi kecocokan kunci aktif terhadap sidik jari yang tercatat di basis data.
 * Pertama kali: mencatat sidik jari. Selanjutnya: mengembalikan true bila cocok, false bila kunci berubah!
 */
function da_key_check_db(PDO $db): bool {
    try {
        if (!function_exists('da_db_is_mysql') || !da_db_is_mysql($db)) {
            $db->exec("CREATE TABLE IF NOT EXISTS sec_state (k TEXT PRIMARY KEY, v TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '')");
        }
        $fp = da_key_fingerprint();
        $st = $db->prepare("SELECT v FROM sec_state WHERE k = 'key_fp'");
        $st->execute();
        $saved = $st->fetchColumn();
        if ($saved === false || $saved === '') {
            $db->prepare("REPLACE INTO sec_state (k, v, updated_at) VALUES ('key_fp', ?, ?)")
               ->execute([$fp, gmdate('Y-m-d\TH:i:s\Z')]);
            return true;
        }
        if (!hash_equals((string)$saved, $fp)) {
            error_log('do/ing portal: PERINGATAN KRITIS — sidik jari da.key tidak cocok dengan basis data! Data terenkripsi & 2FA bisa gagal dibuka.');
            return false;
        }
        return true;
    } catch (Throwable $e) {
        return true;
    }
}

function da_is_encrypted(mixed $v): bool {
    return is_string($v) && str_starts_with($v, DA_ENC_PREFIX);
}

/** Enkripsi teks. String kosong dibiarkan kosong; nilai yang sudah terenkripsi tidak dienkripsi ulang. */
function da_encrypt(string $plain, string $aad = ''): string {
    if ($plain === '' || da_is_encrypted($plain)) {
        return $plain;
    }
    $iv = random_bytes(12);
    $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', da_secret_key(), OPENSSL_RAW_DATA, $iv, $tag, $aad, 16);
    if ($ct === false) {
        throw new RuntimeException('Enkripsi gagal.');
    }
    return DA_ENC_PREFIX . base64_encode($iv . $tag . $ct);
}

/** Dekripsi. Teks biasa (tanpa awalan) dikembalikan apa adanya. Gagal/rusak → null. */
function da_decrypt(mixed $v, string $aad = ''): ?string {
    if (!is_string($v)) {
        return null;
    }
    if (!da_is_encrypted($v)) {
        return $v;
    }
    $raw = base64_decode(substr($v, strlen(DA_ENC_PREFIX)), true);
    if (!is_string($raw) || strlen($raw) < 29) {
        return null;
    }
    $iv = substr($raw, 0, 12);
    $tag = substr($raw, 12, 16);
    $ct = substr($raw, 28);
    $pt = openssl_decrypt($ct, 'aes-256-gcm', da_secret_key(), OPENSSL_RAW_DATA, $iv, $tag, $aad);
    return $pt === false ? null : $pt;
}

/** Enkripsi/dekripsi biner untuk file cadangan (tanpa base64, dengan header "DAENC1"). */
function da_encrypt_bytes(string $data): string {
    $iv = random_bytes(12);
    $tag = '';
    $ct = openssl_encrypt($data, 'aes-256-gcm', da_secret_key(), OPENSSL_RAW_DATA, $iv, $tag, 'da-backup', 16);
    if ($ct === false) {
        throw new RuntimeException('Enkripsi cadangan gagal.');
    }
    return 'DAENC1' . $iv . $tag . $ct;
}

function da_decrypt_bytes(string $blob): ?string {
    if (strlen($blob) < 34 || substr($blob, 0, 6) !== 'DAENC1') {
        return null;
    }
    $pt = openssl_decrypt(substr($blob, 34), 'aes-256-gcm', da_secret_key(), OPENSSL_RAW_DATA, substr($blob, 6, 12), substr($blob, 18, 16), 'da-backup');
    return $pt === false ? null : $pt;
}

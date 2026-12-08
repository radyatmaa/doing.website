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

/** Lokasi file kunci yang dipakai (untuk ditampilkan di halaman admin/peringatan). */
function da_key_candidates(): array {
    $out = [];
    $docRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
    if ($docRoot === '') {
        $docRoot = realpath(__DIR__ . '/../..') ?: '';   // akar situs saat dijalankan dari CLI/cron
    }
    if ($docRoot !== '') {
        $out[] = dirname($docRoot) . '/.doing-secrets/da.key';
    }
    $out[] = __DIR__ . '/data/.da.key';
    return $out;
}

/** Mengembalikan [kunci biner 32 byte, sumber] — membuat kunci baru bila belum ada. */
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
            $k = base64_decode(trim((string)file_get_contents($path)), true);
            if (is_string($k) && strlen($k) === 32) {
                return $cache = [$k, $path];
            }
        }
    }
    $new = random_bytes(32);
    foreach ($cands as $path) {
        $dir = dirname($path);
        if (!is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        if (is_dir($dir) && is_writable($dir)) {
            $tmp = $path . '.tmp' . bin2hex(random_bytes(4));
            if (@file_put_contents($tmp, base64_encode($new) . "\n", LOCK_EX) !== false) {
                @chmod($tmp, 0600);
                if (@rename($tmp, $path)) {
                    if (str_starts_with($path, __DIR__ . '/data/')) {
                        $ht = $dir . '/.htaccess';
                        if (!is_file($ht)) {
                            @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
                        }
                    }
                    return $cache = [$new, $path];
                }
                @unlink($tmp);
            }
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

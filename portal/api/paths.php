<?php
/**
 * do/ing architecture — Lokasi data permanen (tahan deploy ulang)
 *
 * Masalah: deploy ulang (hPanel Git / unggah ulang zip) mengganti isi public_html, sehingga
 * basis data di portal/api/data/ ikut hilang → akun CEO awal dibuat ulang dengan sandi bawaan,
 * dan semua data portal hilang.
 *
 * Solusi: semua data portal disimpan di LUAR folder web:
 *   1. variabel lingkungan DA_DATA_DIR (bila diisi), atau
 *   2. <induk public_html>/doing-data/        ← bawaan di Hostinger (/home/<user>/domains/<domain>/doing-data)
 *   3. cadangan terakhir: portal/api/data/    (bila folder di luar web tidak bisa ditulis)
 *
 * Isi folder data permanen:
 *   portal.sqlite (+ -wal/-shm)   basis data
 *   uploads/                      lampiran privat portal
 *   form/                         salinan CSV form brief
 *   public/                       cermin berkas publik (assets/uploads, assets/files, site-files.json)
 *                                 → dipulihkan otomatis ke public_html setelah deploy ulang
 *
 * Data lama di portal/api/data/ dipindahkan sekali secara otomatis (berkas lama diberi akhiran .moved).
 */
declare(strict_types=1);

/** Akar situs (public_html). */
function da_site_root(): string {
    static $r = null;
    if ($r === null) {
        $r = realpath(__DIR__ . '/../..') ?: dirname(__DIR__, 2);
    }
    return $r;
}

function da_deny_htaccess(string $dir): void {
    $ht = $dir . '/.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
    }
}

/** Folder lama di dalam web. */
function da_legacy_data_dir(): string {
    return __DIR__ . '/data';
}

/**
 * Folder data permanen: [path, 'env'|'outside'|'inside'].
 * 'inside' berarti data masih di dalam public_html (akan hilang saat deploy ulang).
 */
function da_data_dir_info(): array {
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $env = getenv('DA_DATA_DIR');
    if (is_string($env) && $env !== '' && (is_dir($env) || @mkdir($env, 0750, true)) && is_writable($env)) {
        return $cache = [rtrim($env, '/'), 'env'];
    }
    $parent = dirname(da_site_root());
    $outside = $parent . '/doing-data';
    if ($parent !== '' && $parent !== '/' && (is_dir($outside) || @mkdir($outside, 0750, true)) && is_writable($outside)) {
        return $cache = [$outside, 'outside'];
    }
    $in = da_legacy_data_dir();
    if (!is_dir($in)) {
        @mkdir($in, 0750, true);
    }
    da_deny_htaccess($in);
    return $cache = [$in, 'inside'];
}

function da_data_dir(): string {
    return da_data_dir_info()[0];
}

/** true bila data tersimpan di luar folder web (aman dari deploy ulang). */
function da_data_persistent(): bool {
    return da_data_dir_info()[1] !== 'inside';
}

/** Path fisik lampiran privat dari rel_path yang tersimpan di DB ("data/uploads/<nama>"). */
function da_private_upload_abs(string $rel): string {
    $rel = ltrim(str_replace('\\', '/', $rel), '/');
    if (str_starts_with($rel, 'data/')) {
        $rel = substr($rel, 5);
    }
    return da_data_dir() . '/' . $rel;
}

function da_private_upload_dir(): string {
    return da_data_dir() . '/uploads';
}

/** Salin folder secara rekursif (tanpa menimpa berkas yang sudah ada bila $overwrite = false). */
function da_copy_tree(string $from, string $to, bool $overwrite = false): int {
    if (!is_dir($from)) {
        return 0;
    }
    $n = 0;
    if (!is_dir($to)) {
        @mkdir($to, 0750, true);
    }
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($from, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
    foreach ($it as $f) {
        if ($f->isLink()) {
            continue;
        }
        $dest = $to . '/' . ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($from))), '/');
        if ($f->isDir()) {
            if (!is_dir($dest)) {
                @mkdir($dest, 0750, true);
            }
        } elseif ($overwrite || !is_file($dest)) {
            if (@copy($f->getPathname(), $dest)) {
                $n++;
            }
        }
    }
    return $n;
}

/**
 * Pindahkan data lama (portal/api/data) ke folder permanen sekali saja.
 * Dipanggil sebelum basis data dibuka. Aman bila dijalankan bersamaan (flock).
 */
function da_migrate_legacy_data(): void {
    [$dir, $kind] = da_data_dir_info();
    if ($kind === 'inside') {
        return;
    }
    da_deny_htaccess($dir);
    $old = da_legacy_data_dir();
    $oldDb = $old . '/portal.sqlite';
    $newDb = $dir . '/portal.sqlite';
    $needDb = is_file($oldDb) && !is_file($newDb);
    $needUp = is_dir($old . '/uploads') && !is_file($dir . '/uploads/.migrated');
    $oldForm = da_site_root() . '/form/data';
    $needForm = is_file($oldForm . '/brief.csv') && !is_file($dir . '/form/brief.csv');
    if (!$needDb && !$needUp && !$needForm) {
        return;
    }
    $lock = @fopen($dir . '/migrate.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) {
        return;
    }
    try {
        if ($needDb && !is_file($newDb)) {
            // Salinan konsisten (termasuk isi WAL) lewat VACUUM INTO, lalu tukar atomik.
            $tmp = $dir . '/portal.sqlite.migrating';
            @unlink($tmp);
            $src = new PDO('sqlite:' . $oldDb, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
            $src->exec('PRAGMA busy_timeout=5000');
            $src->exec('VACUUM INTO ' . $src->quote($tmp));
            $src = null;
            if (is_file($tmp) && filesize($tmp) > 0 && @rename($tmp, $newDb)) {
                $stamp = gmdate('Ymd-His');
                foreach (['', '-wal', '-shm'] as $sfx) {
                    if (is_file($oldDb . $sfx)) {
                        @rename($oldDb . $sfx, $oldDb . $sfx . '.moved-' . $stamp);
                    }
                }
                error_log('do/ing portal: basis data dipindahkan ke ' . $newDb);
            }
        }
        if ($needUp) {
            da_copy_tree($old . '/uploads', $dir . '/uploads');
            @file_put_contents($dir . '/uploads/.migrated', gmdate('c'));
        }
        if ($needForm) {
            @mkdir($dir . '/form', 0750, true);
            da_copy_tree($oldForm, $dir . '/form');
        }
    } catch (Throwable $e) {
        error_log('do/ing portal: pemindahan data gagal: ' . $e->getMessage());
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/* ---------------- Cermin berkas publik (tahan deploy ulang) ---------------- */

/** Folder publik yang dicerminkan: path relatif dari akar situs. */
const DA_PUBLIC_MIRROR = [
    'assets/uploads',
    'assets/files',
    'assets/data/site-files.json',
    'assets/data/site-content.js',
    'assets/data/portfolio.js',
    'assets/data/jurnal.js',
    'assets/data/team.js',
];

function da_public_mirror_dir(): ?string {
    return da_data_persistent() ? da_data_dir() . '/public' : null;
}

/** Simpan salinan satu berkas publik (path absolut di public_html) ke cermin permanen. */
function da_mirror_public_file(string $abs): void {
    $mirror = da_public_mirror_dir();
    $root = da_site_root();
    if ($mirror === null || !is_file($abs) || !str_starts_with($abs, $root . '/')) {
        return;
    }
    $rel = substr($abs, strlen($root) + 1);
    $dest = $mirror . '/' . $rel;
    if (!is_dir(dirname($dest))) {
        @mkdir(dirname($dest), 0750, true);
    }
    @copy($abs, $dest);
}

/** Hapus salinan cermin untuk berkas publik yang dihapus. */
function da_mirror_public_delete(string $abs): void {
    $mirror = da_public_mirror_dir();
    $root = da_site_root();
    if ($mirror === null || !str_starts_with($abs, $root . '/')) {
        return;
    }
    $dest = $mirror . '/' . substr($abs, strlen($root) + 1);
    if (is_file($dest)) {
        @unlink($dest);
    }
}

/** Samakan cermin satu path publik (berkas/folder) dengan isi public_html saat ini, termasuk penghapusan. */
function da_mirror_public_sync(string $rel): void {
    $mirror = da_public_mirror_dir();
    if ($mirror === null) {
        return;
    }
    $abs = da_site_root() . '/' . $rel;
    $dst = $mirror . '/' . $rel;
    if (is_file($abs)) {
        da_mirror_public_file($abs);
        return;
    }
    if (!is_dir($abs)) {
        if (is_file($dst)) {
            @unlink($dst);
        }
        return;
    }
    da_copy_tree($abs, $dst, true);
    if (is_dir($dst)) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dst, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $f) {
            $twin = $abs . '/' . ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($dst))), '/');
            if ($f->isDir()) {
                if (!is_dir($twin)) {
                    @rmdir($f->getPathname());
                }
            } elseif (!is_file($twin)) {
                @unlink($f->getPathname());
            }
        }
    }
}

/** Cerminkan ulang seluruh folder publik (dipakai sekali saat pertama kali, dan dari cron cadangan). */
function da_mirror_public_all(): void {
    $mirror = da_public_mirror_dir();
    if ($mirror === null) {
        return;
    }
    $root = da_site_root();
    foreach (DA_PUBLIC_MIRROR as $rel) {
        $abs = $root . '/' . $rel;
        if (is_dir($abs)) {
            da_copy_tree($abs, $mirror . '/' . $rel, true);
        } elseif (is_file($abs)) {
            da_mirror_public_file($abs);
        }
    }
}

/** Cek apakah berkas assets/data/*.js di public_html tertimpa versi kosong repo saat redeploy. */
function da_public_data_needs_rebuild(PDO $db): bool {
    $root = da_site_root();
    $checks = [
        'portofolio' => 'assets/data/portfolio.js',
        'jurnal'     => 'assets/data/jurnal.js',
        'tim'        => 'assets/data/team.js',
    ];
    foreach ($checks as $kind => $rel) {
        $abs = $root . '/' . $rel;
        $isStub = !is_file($abs) || (int)@filesize($abs) < 260;
        if (!$isStub) {
            continue;
        }
        $st = $db->prepare("SELECT COUNT(*) FROM cms_items WHERE kind = ? AND status = 'tayang'");
        $st->execute([$kind]);
        if ((int)$st->fetchColumn() > 0) {
            return true;
        }
    }
    $scAbs = $root . '/assets/data/site-content.js';
    if (!is_file($scAbs) || (int)@filesize($scAbs) < 260) {
        $stSc = $db->query("SELECT data_json FROM cms_settings WHERE kind = 'site_content' LIMIT 1");
        $rawSc = $stSc ? (string)$stSc->fetchColumn() : '';
        if ($rawSc !== '' && $rawSc !== '{}' && $rawSc !== '[]') {
            return true;
        }
    }
    $mirror = da_public_mirror_dir();
    if ($mirror !== null) {
        foreach (['assets/data/site-files.json', 'assets/files/company-profile.pdf'] as $relFile) {
            if (is_file($mirror . '/' . $relFile) && !is_file($root . '/' . $relFile)) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Pulihkan berkas publik dari cermin ke public_html (berkas yang hilang saja),
 * dan bangun ulang assets/data/*.js dari basis data. Dipanggil sekali setiap kali
 * terdeteksi deploy baru atau berkas assets/data/*.js tertimpa kosong.
 */
function da_after_deploy(PDO $db): void {
    $sig = (string)@filemtime(__FILE__) . ':' . (string)@filemtime(da_site_root() . '/index.html') . ':' . (string)@filemtime(__DIR__ . '/db.php');
    $needsData = da_public_data_needs_rebuild($db);
    if (!$needsData && da_setting($db, 'deploy_sig') === $sig) {
        return;
    }
    $lockPath = da_data_dir() . '/deploy.lock';
    $lock = @fopen($lockPath, 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        return;
    }
    try {
        if (!da_public_data_needs_rebuild($db) && da_setting($db, 'deploy_sig') === $sig) {
            return;
        }
        $mirror = da_public_mirror_dir();
        $root = da_site_root();
        $restored = 0;
        if ($mirror !== null) {
            if (!is_dir($mirror)) {
                da_mirror_public_all();          // pertama kali: buat cermin dari isi sekarang
            } else {
                foreach (DA_PUBLIC_MIRROR as $rel) {
                    $src = $mirror . '/' . $rel;
                    if (is_dir($src)) {
                        $restored += da_copy_tree($src, $root . '/' . $rel, false);
                    } elseif (is_file($src) && !is_file($root . '/' . $rel)) {
                        @mkdir(dirname($root . '/' . $rel), 0755, true);
                        $restored += @copy($src, $root . '/' . $rel) ? 1 : 0;
                    }
                }
            }
        }
        // Konten portofolio/jurnal/tim publik selalu mengikuti basis data, bukan versi di repo.
        $hasCms = (int)$db->query('SELECT COUNT(*) FROM cms_items')->fetchColumn() > 0;
        if ($hasCms) {
            foreach (['portofolio', 'jurnal', 'tim'] as $k) {
                try {
                    da_write_cms_js($db, $k, 'deploy');
                } catch (Throwable $e) {
                    error_log('do/ing portal: tulis ulang CMS ' . $k . ' gagal: ' . $e->getMessage());
                }
            }
            // Halaman statis /proyek/<slug>/ & /jurnal/<slug>/, sitemap, llms.txt dari basis data.
            try {
                if (!defined('DA_SYNC_AS_LIB')) {
                    define('DA_SYNC_AS_LIB', true);
                }
                require_once __DIR__ . '/sync.php';
                if (function_exists('da_ssg_rebuild')) {
                    da_ssg_rebuild($db);
                }
            } catch (Throwable $e) {
                error_log('do/ing portal: bangun ulang halaman statis gagal: ' . $e->getMessage());
            }
        }
        // Konten teks & foto halaman publik (CMS) selalu mengikuti basis data.
        try {
            $hasSiteContent = (int)$db->query("SELECT COUNT(*) FROM cms_settings WHERE kind = 'site_content'")->fetchColumn() > 0;
            if ($hasSiteContent) {
                if (!defined('DA_SITE_CONTENT_AS_LIB')) {
                    define('DA_SITE_CONTENT_AS_LIB', true);
                }
                require_once __DIR__ . '/site-content.php';
                if (function_exists('da_write_site_content_js')) {
                    da_write_site_content_js($db, 'deploy');
                }
            }
        } catch (Throwable $e) {
            error_log('do/ing portal: tulis ulang konten web CMS gagal: ' . $e->getMessage());
        }
        da_setting_set($db, 'deploy_sig', $sig, 'sistem');
        if ($restored > 0) {
            da_audit($db, 'sistem', 'Pulihkan berkas publik setelah deploy', '', ['berkas' => $restored]);
        }
    } catch (Throwable $e) {
        error_log('do/ing portal: pemulihan setelah deploy gagal: ' . $e->getMessage());
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

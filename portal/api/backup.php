<?php
/**
 * do/ing architecture — Cadangan harian terenkripsi (basis data + berkas unggahan + data situs)
 *
 * Isi arsip (zip, atau tar bila ZipArchive tidak ada), lalu dienkripsi AES-256-GCM (da_encrypt_bytes) → *.dab:
 *   portal.sqlite       salinan konsisten basis data (SQLite VACUUM INTO)
 *   uploads/…           berkas privat portal (folder data permanen, lihat paths.php)
 *   site-data/…         assets/data/*.js dan site-files.json
 *   site-uploads/…      gambar publik (assets/uploads)
 *   site-files/…        company profile PDF (assets/files)
 *   manifest.json       waktu, sumber, versi
 * Tujuan: <induk public_html>/doing-backups/ bila bisa ditulis (di luar folder web), kalau tidak portal/api/data/backups/.
 * Nama berkas: backup-YYYYMMDD-HHMM.dab (waktu WIB). Cadangan disimpan 7 hari, lalu dihapus otomatis
 * (dijalankan setelah setiap cadangan berhasil: cron, tick, atau manual).
 *
 * Cara menjalankan:
 *   1. Cron (CLI):         php backup.php                      → setiap hari 23:59 WIB
 *   2. Pseudo-cron:        da_backup_tick() dipanggil data.php → bila ada lalu lintas setelah 23:59 WIB dan
 *                          hari itu belum ada cadangan; berjalan setelah respons terkirim, dikunci agar sekali saja
 *   3. Manual (CEO):       POST backup.php {action:run, csrf}  → tombol "Cadangkan sekarang"
 * Pemulihan (hanya CLI, tidak menimpa data aktif):
 *                          php backup.php --restore <file.dab> --to <folder-kosong>
 * Lainnya (CLI):           php backup.php --status | --migrate
 * API CEO: GET ?action=status · GET ?action=download&file=… · POST {action:run}
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/seccrypt.php';

const DA_BACKUP_KEEP_DAYS = 7;
const DA_BACKUP_NAME_RE = '/^backup-(\d{8})-(\d{4})\.dab$/D';

function da_backup_tz(): DateTimeZone {
    return new DateTimeZone('Asia/Jakarta');
}

function da_backup_now(): DateTimeImmutable {
    return new DateTimeImmutable('now', da_backup_tz());
}

/** Akar situs (folder yang berisi portal/ dan assets/). */
function da_backup_site_root(): string {
    return realpath(__DIR__ . '/../..') ?: dirname(__DIR__, 2);
}

/** [folder tujuan, 'outside'|'inside'] — di luar folder web bila bisa ditulis. */
function da_backup_dir(): array {
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $docRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
    if ($docRoot === '') {
        $docRoot = da_backup_site_root();
    }
    $parent = dirname($docRoot);
    $outside = $parent . '/doing-backups';
    if ($parent !== '' && $parent !== '/' && (is_dir($outside) || @mkdir($outside, 0700, true)) && is_writable($outside)) {
        return $cache = [$outside, 'outside'];
    }
    $inside = da_data_dir() . '/backups';
    if (!is_dir($inside)) {
        @mkdir($inside, 0700, true);
    }
    $ht = $inside . '/.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
    }
    return $cache = [$inside, 'inside'];
}

function da_backup_state_path(): string {
    return da_data_dir() . '/backup-state.json';
}

function da_backup_state(): array {
    $raw = @file_get_contents(da_backup_state_path());
    $j = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($j) ? $j : [];
}

function da_backup_state_save(array $patch): array {
    $st = array_merge(da_backup_state(), $patch);
    $tmp = da_backup_state_path() . '.tmp' . bin2hex(random_bytes(3));
    if (@file_put_contents($tmp, json_encode($st), LOCK_EX) !== false) {
        @rename($tmp, da_backup_state_path());
    }
    return $st;
}

/** Waktu (epoch) dari nama berkas backup-YYYYMMDD-HHMM.dab (WIB); null bila bukan berkas cadangan. */
function da_backup_name_ts(string $name): ?int {
    if (!preg_match(DA_BACKUP_NAME_RE, $name, $m)) {
        return null;
    }
    $d = DateTimeImmutable::createFromFormat('YmdHi', $m[1] . $m[2], da_backup_tz());
    return $d ? $d->getTimestamp() : null;
}

/** Daftar cadangan, terbaru dulu: [{file, ts, size}]. */
function da_backup_list(): array {
    [$dir] = da_backup_dir();
    $out = [];
    foreach (@scandir($dir) ?: [] as $f) {
        $ts = da_backup_name_ts($f);
        if ($ts !== null && is_file($dir . '/' . $f)) {
            $out[] = ['file' => $f, 'ts' => $ts, 'size' => (int)@filesize($dir . '/' . $f)];
        }
    }
    usort($out, fn($a, $b) => $b['ts'] <=> $a['ts']);
    return $out;
}

/** Hapus cadangan lebih tua dari 7 hari (tidak pernah menghapus yang terbaru). Mengembalikan jumlah terhapus. */
function da_backup_prune(): int {
    [$dir] = da_backup_dir();
    $list = da_backup_list();
    $cut = da_backup_now()->getTimestamp() - DA_BACKUP_KEEP_DAYS * 86400;
    $n = 0;
    foreach ($list as $i => $b) {
        if ($i > 0 && $b['ts'] < $cut && @unlink($dir . '/' . $b['file'])) {
            $n++;
        }
    }
    foreach (@scandir($dir) ?: [] as $f) {   // sisa berkas sementara
        if (str_starts_with($f, 'tmp-') && (int)@filemtime($dir . '/' . $f) < time() - 3600) {
            @unlink($dir . '/' . $f);
        }
    }
    return $n;
}

/** 23:59 WIB terakhir yang sudah lewat. */
function da_backup_last_slot(?DateTimeImmutable $now = null): DateTimeImmutable {
    $now = $now ?? da_backup_now();
    $slot = $now->setTime(23, 59, 0);
    return $slot > $now ? $slot->modify('-1 day') : $slot;
}

function da_backup_next_slot(?DateTimeImmutable $now = null): DateTimeImmutable {
    $now = $now ?? da_backup_now();
    $slot = $now->setTime(23, 59, 0);
    return $slot > $now ? $slot : $slot->modify('+1 day');
}

function da_backup_rrmdir(string $d): void {
    if (!is_dir($d)) {
        return;
    }
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) {
        $f->isDir() && !$f->isLink() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    }
    @rmdir($d);
}

/** Kumpulkan berkas yang ikut dicadangkan: [nama di arsip => path asli]. */
function da_backup_collect_files(): array {
    $files = [];
    $up = da_private_upload_dir();
    if (is_dir($up)) {
        $root = realpath($up);
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($up, FilesystemIterator::SKIP_DOTS)) as $f) {
            if ($f->isFile() && !$f->isLink()) {
                $files['uploads/' . ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($up))), '/')] = $f->getPathname();
            }
        }
        unset($root);
    }
    $ad = da_backup_site_root() . '/assets/data';
    foreach (glob($ad . '/*.js') ?: [] as $f) {
        $files['site-data/' . basename($f)] = $f;
    }
    if (is_file($ad . '/site-files.json')) {
        $files['site-data/site-files.json'] = $ad . '/site-files.json';
    }
    // Gambar publik (portofolio, jurnal, tim) dan company profile PDF
    foreach (['assets/uploads' => 'site-uploads/', 'assets/files' => 'site-files/'] as $rel => $prefix) {
        $dir = da_backup_site_root() . '/' . $rel;
        if (!is_dir($dir)) {
            continue;
        }
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS)) as $f) {
            if ($f->isFile() && !$f->isLink() && $f->getFilename() !== '.gitkeep') {
                $files[$prefix . ltrim(str_replace('\\', '/', substr($f->getPathname(), strlen($dir))), '/')] = $f->getPathname();
            }
        }
    }
    return $files;
}

/** Salinan konsisten basis data ke $dest (SQLite: VACUUM INTO; MySQL: ekspor portabel ke berkas SQLite via PDO). */
function da_backup_snapshot_db(string $dest): void {
    $db = da_db();
    if (da_db_is_mysql($db)) {
        @unlink($dest);
        $snap = new PDO('sqlite:' . $dest, null, null, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        $snap->exec('PRAGMA synchronous=OFF;');
        $snap->exec('PRAGMA journal_mode=MEMORY;');
        da_ensure_schema($snap);
        $snap->exec("
            CREATE TABLE IF NOT EXISTS sec_state (k TEXT PRIMARY KEY, v TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '');
            CREATE TABLE IF NOT EXISTS clients (
                id TEXT PRIMARY KEY, jenis TEXT NOT NULL DEFAULT 'Orang pribadi', nama TEXT NOT NULL,
                nik TEXT NOT NULL DEFAULT '', npwp TEXT NOT NULL DEFAULT '', perusahaan TEXT NOT NULL DEFAULT '',
                jabatan TEXT NOT NULL DEFAULT '', hp TEXT NOT NULL DEFAULT '', hp2 TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '', alamat TEXT NOT NULL DEFAULT '', alamat_proyek TEXT NOT NULL DEFAULT '',
                catatan TEXT NOT NULL DEFAULT '', projects_json TEXT NOT NULL DEFAULT '[]',
                created_by TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '',
                updated_by TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '',
                lead_id TEXT NOT NULL DEFAULT '', nik_idx TEXT NOT NULL DEFAULT '',
                npwp_idx TEXT NOT NULL DEFAULT '', hp_idx TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS client_links (
                id TEXT PRIMARY KEY, token TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
                project_code TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL,
                created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
                snapshot_json TEXT NOT NULL DEFAULT '', snapshot_at TEXT NOT NULL DEFAULT '',
                allow_json TEXT NOT NULL DEFAULT '{}', views INTEGER NOT NULL DEFAULT 0, last_view_at TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS client_actions (
                id INTEGER PRIMARY KEY AUTOINCREMENT, link_id TEXT NOT NULL, doc_id TEXT NOT NULL,
                decision TEXT NOT NULL, name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
                ip TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
            );
        ");
        $tables = [
            'users', 'projects', 'project_data', 'library_data', 'docs', 'notifications',
            'audit_log', 'files', 'cms_items', 'cms_settings', 'leads', 'rate_limits',
            'ai_memories', 'settings', 'roles', 'master_proposals', 'login_locks',
            'trusted_devices', 'sec_state', 'clients', 'client_links', 'client_actions',
        ];
        $snap->beginTransaction();
        try {
            foreach ($tables as $t) {
                if (!da_table_exists($db, $t)) {
                    continue;
                }
                $rows = $db->query('SELECT * FROM `' . $t . '`')->fetchAll(PDO::FETCH_ASSOC);
                if (!$rows) {
                    continue;
                }
                $cols = array_keys($rows[0]);
                $quotedCols = implode(', ', array_map(static fn(string $c): string => '`' . $c . '`', $cols));
                $ph = implode(', ', array_fill(0, count($cols), '?'));
                $ins = $snap->prepare("REPLACE INTO `{$t}` ({$quotedCols}) VALUES ({$ph})");
                foreach ($rows as $row) {
                    $vals = [];
                    foreach ($cols as $c) {
                        $vals[] = $row[$c] ?? '';
                    }
                    $ins->execute($vals);
                }
            }
            $snap->commit();
        } catch (Throwable $e) {
            if ($snap->inTransaction()) {
                $snap->rollBack();
            }
            @unlink($dest);
            throw $e;
        }
        $snap = null;
        if (!is_file($dest) || filesize($dest) === 0) {
            throw new RuntimeException('Salinan basis data MySQL gagal dibuat.');
        }
        return;
    }

    try {
        $db->exec('VACUUM INTO ' . $db->quote($dest));
        if (is_file($dest) && filesize($dest) > 0) {
            return;
        }
    } catch (Throwable $e) {
        error_log('backup.php: VACUUM INTO gagal, memakai salinan berkas: ' . $e->getMessage());
        @unlink($dest);
    }
    $db->exec('PRAGMA wal_checkpoint(TRUNCATE)');
    if (!@copy(da_data_dir() . '/portal.sqlite', $dest)) {
        throw new RuntimeException('Salinan basis data gagal dibuat.');
    }
}

/** Buat arsip dari daftar berkas. Mengembalikan ['bytes' => string, 'format' => 'zip'|'tar']. */
function da_backup_build_archive(string $work, string $dbSnap, array $files, array $manifest): array {
    $files = ['portal.sqlite' => $dbSnap] + $files;
    $manJson = json_encode($manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    if (class_exists('ZipArchive')) {
        $zipPath = $work . '/arc.zip';
        $z = new ZipArchive();
        if ($z->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Arsip zip tidak bisa dibuat.');
        }
        $z->addFromString('manifest.json', (string)$manJson);
        foreach ($files as $name => $path) {
            $z->addFile($path, $name);
        }
        $z->close();
        $bytes = file_get_contents($zipPath);
        return ['bytes' => (string)$bytes, 'format' => 'zip'];
    }
    $tarPath = $work . '/arc.tar';
    $t = new PharData($tarPath);
    $t->addFromString('manifest.json', (string)$manJson);
    foreach ($files as $name => $path) {
        $t->addFile($path, $name);
    }
    unset($t);
    return ['bytes' => (string)file_get_contents($tarPath), 'format' => 'tar'];
}

/**
 * Jalankan satu cadangan. $source: cli | tick | manual. Dikunci (flock) agar tidak ada dua cadangan bersamaan.
 * Mengembalikan ['ok'=>bool, 'busy'=>bool, 'file','size','pruned','message'].
 */
function da_backup_run(string $source, string $actor = 'sistem'): array {
    @set_time_limit(300);
    @ini_set('memory_limit', '512M');
    $lockPath = da_data_dir() . '/backup.lock';
    $lock = @fopen($lockPath, 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        return ['ok' => false, 'busy' => true, 'message' => 'Cadangan sedang berjalan.'];
    }
    $work = '';
    try {
        // Setelah mendapat kunci: untuk tick, pastikan belum ada cadangan sejak 23:59 terakhir (balapan antar-permintaan).
        if ($source === 'tick') {
            $st = da_backup_state();
            if ((int)($st['last_ok_ts'] ?? 0) >= da_backup_last_slot()->getTimestamp()) {
                return ['ok' => true, 'busy' => false, 'skipped' => true, 'message' => 'Sudah ada cadangan.'];
            }
        }
        da_backup_state_save(['last_try_ts' => time()]);
        $now = da_backup_now();
        [$dir, $loc] = da_backup_dir();
        $work = da_data_dir() . '/backup-work-' . bin2hex(random_bytes(4));
        if (!@mkdir($work, 0700, true)) {
            throw new RuntimeException('Folder kerja cadangan tidak bisa dibuat.');
        }
        $snap = $work . '/portal.sqlite';
        da_backup_snapshot_db($snap);
        da_mirror_public_all();   // segarkan cermin berkas publik (tahan deploy ulang)
        $files = da_backup_collect_files();
        $manifest = ['app' => 'doing-portal', 'created' => $now->format('c'), 'source' => $source, 'files' => count($files) + 1, 'format' => 1];
        $arc = da_backup_build_archive($work, $snap, $files, $manifest);
        $enc = da_encrypt_bytes($arc['bytes']);
        unset($arc);
        $name = 'backup-' . $now->format('Ymd-Hi') . '.dab';
        $tmp = $dir . '/tmp-' . bin2hex(random_bytes(4));
        if (@file_put_contents($tmp, $enc, LOCK_EX) === false) {
            throw new RuntimeException('Berkas cadangan tidak bisa ditulis ke folder tujuan.');
        }
        @chmod($tmp, 0600);
        if (!@rename($tmp, $dir . '/' . $name)) {
            @unlink($tmp);
            throw new RuntimeException('Berkas cadangan tidak bisa dipindahkan ke tujuan.');
        }
        $size = (int)filesize($dir . '/' . $name);
        $pruned = da_backup_prune();
        da_backup_state_save([
            'last_ok_ts' => time(), 'last_file' => $name, 'last_size' => $size, 'last_source' => $source,
            'last_error' => '', 'last_' . $source . '_ts' => time(),
        ]);
        da_audit(da_db(), $actor, 'Cadangan dibuat', $name, ['sumber' => $source, 'ukuran' => $size, 'lokasi' => $loc, 'dihapus' => $pruned]);
        return ['ok' => true, 'busy' => false, 'file' => $name, 'size' => $size, 'pruned' => $pruned, 'message' => 'Cadangan dibuat.'];
    } catch (Throwable $e) {
        error_log('backup.php: ' . $e->getMessage());
        da_backup_state_save(['last_error' => $e->getMessage(), 'last_error_ts' => time()]);
        return ['ok' => false, 'busy' => false, 'message' => 'Cadangan gagal: ' . $e->getMessage()];
    } finally {
        if ($work !== '') {
            da_backup_rrmdir($work);
        }
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/**
 * Pseudo-cron: dipanggil dari data.php untuk permintaan terautentikasi. Murah (baca satu berkas kecil).
 * Bila sudah lewat 23:59 WIB dan belum ada cadangan sejak itu, jalankan SETELAH respons dikirim.
 */
function da_backup_tick(): void {
    static $armed = false;
    if ($armed || PHP_SAPI === 'cli') {
        return;
    }
    $st = da_backup_state();
    if ((int)($st['last_ok_ts'] ?? 0) >= da_backup_last_slot()->getTimestamp()) {
        return;
    }
    if ((int)($st['last_try_ts'] ?? 0) > time() - 900) {
        return;   // baru dicoba (mungkin gagal): jangan ulangi tiap permintaan
    }
    $armed = true;
    register_shutdown_function(static function (): void {
        ignore_user_abort(true);
        if (session_status() === PHP_SESSION_ACTIVE) {
            @session_write_close();   // lepaskan kunci sesi agar permintaan lain tidak menunggu
        }
        if (function_exists('fastcgi_finish_request')) {
            @fastcgi_finish_request();
        } elseif (function_exists('litespeed_finish_request')) {
            @litespeed_finish_request();
        } else {
            while (ob_get_level() > 0) {
                @ob_end_flush();
            }
            @flush();
        }
        try {
            da_backup_run('tick');
        } catch (Throwable $e) {
            error_log('backup.php tick: ' . $e->getMessage());
        }
    });
}

/** Ringkasan status untuk panel CEO. */
function da_backup_status(): array {
    [$dir, $loc] = da_backup_dir();
    $st = da_backup_state();
    $list = da_backup_list();
    $last = $list[0] ?? null;
    $keySrc = da_secret_key_info()[1];
    $keyOk = true;
    try {
        $keyOk = da_key_check_db(da_db());
    } catch (Throwable $e) {
        $keyOk = true;
    }
    return [
        'ok' => true,
        'last' => $last ? ['file' => $last['file'], 'time' => gmdate('c', $last['ts']), 'size' => $last['size']] : null,
        'hoursSince' => $last ? round((time() - $last['ts']) / 3600, 1) : null,
        'location' => $loc,                                   // outside = di luar folder web
        'locationName' => $loc === 'outside' ? 'doing-backups/ (di luar folder web)' : 'portal/api/data/backups/ (dalam folder web, diblokir server)',
        'count' => count($list),
        'keepDays' => DA_BACKUP_KEEP_DAYS,
        'keyOutsideWebroot' => da_key_outside_webroot(),
        'keyMismatch' => !$keyOk,
        'keyFingerprint' => substr(da_key_fingerprint(), 0, 12),
        'dataPersistent' => da_data_persistent(),
        'dataLocation' => da_data_dir_info()[1],
        'keySource' => $keySrc === 'env' ? 'env' : (da_key_outside_webroot() ? 'file-luar' : 'file-dalam'),
        'nextRun' => da_backup_next_slot()->format('c'),
        'lastSource' => (string)($st['last_source'] ?? ''),     // cli | tick | manual
        'cronSeen' => !empty($st['last_cli_ts']),
        'lastCli' => !empty($st['last_cli_ts']) ? gmdate('c', (int)$st['last_cli_ts']) : null,
        'lastError' => (string)($st['last_error'] ?? ''),
        'items' => array_map(fn($b) => ['file' => $b['file'], 'time' => gmdate('c', $b['ts']), 'size' => $b['size']], array_slice($list, 0, 12)),
    ];
}

/** Pulihkan arsip ke folder kosong. Mengembalikan jumlah berkas. Tidak pernah menyentuh data aktif. */
function da_backup_restore(string $file, string $to): int {
    if (!is_file($file)) {
        throw new RuntimeException('Berkas cadangan tidak ditemukan.');
    }
    $blob = (string)file_get_contents($file);
    $arc = da_decrypt_bytes($blob);
    if ($arc === null) {
        throw new RuntimeException('Cadangan tidak bisa dibuka: kunci salah atau berkas rusak.');
    }
    if (!is_dir($to) && !@mkdir($to, 0700, true)) {
        throw new RuntimeException('Folder tujuan tidak bisa dibuat.');
    }
    $toReal = realpath($to);
    $site = da_backup_site_root();
    $dataReal = realpath(da_data_dir()) ?: da_data_dir();
    if ($toReal === false || $toReal === $site || str_starts_with($toReal . '/', $site . '/portal/api/data/') || $toReal === $dataReal || str_starts_with($toReal . '/', $dataReal . '/')) {
        throw new RuntimeException('Tujuan pemulihan tidak boleh folder situs atau folder data aktif. Pilih folder kosong lain.');
    }
    if (count(array_diff(scandir($toReal) ?: [], ['.', '..'])) > 0) {
        throw new RuntimeException('Folder tujuan harus kosong.');
    }
    $tmp = $toReal . '/.restore-' . bin2hex(random_bytes(3));
    file_put_contents($tmp, $arc);
    $n = 0;
    try {
        if (str_starts_with($arc, 'PK')) {
            $z = new ZipArchive();
            if ($z->open($tmp) !== true) {
                throw new RuntimeException('Arsip zip rusak.');
            }
            for ($i = 0; $i < $z->numFiles; $i++) {
                $nm = (string)$z->getNameIndex($i);
                if ($nm === '' || str_contains($nm, '..') || $nm[0] === '/' || str_contains($nm, '\\')) {
                    throw new RuntimeException('Nama berkas tidak aman dalam arsip: ' . $nm);
                }
            }
            $z->extractTo($toReal);
            $n = $z->numFiles;
            $z->close();
        } else {
            $tar = $tmp . '.tar';
            rename($tmp, $tar);
            $tmp = $tar;
            $t = new PharData($tar);
            foreach (new RecursiveIteratorIterator($t) as $f) {
                $rel = str_replace('\\', '/', substr($f->getPathname(), strlen('phar://' . $tar . '/')));
                if (str_contains($rel, '..')) {
                    throw new RuntimeException('Nama berkas tidak aman dalam arsip.');
                }
                $n++;
            }
            $t->extractTo($toReal, null, true);
        }
    } finally {
        @unlink($tmp);
    }
    return $n;
}

/* ---------------- Titik masuk: hanya bila berkas ini dijalankan langsung ---------------- */

$__self = realpath((string)($_SERVER['SCRIPT_FILENAME'] ?? ''));
if ($__self !== __FILE__) {
    return;   // di-include (mis. oleh data.php): hanya definisi fungsi
}

if (PHP_SAPI === 'cli') {
    $args = $_SERVER['argv'] ?? [];
    array_shift($args);
    $opt = static function (string $k) use ($args): ?string {
        $i = array_search($k, $args, true);
        return $i !== false && isset($args[$i + 1]) ? (string)$args[$i + 1] : null;
    };
    try {
        if (in_array('--restore', $args, true)) {
            $f = $opt('--restore');
            $to = $opt('--to');
            if (!$f || !$to) {
                fwrite(STDERR, "Pemakaian: php backup.php --restore <berkas.dab> --to <folder-kosong>\n");
                exit(2);
            }
            $n = da_backup_restore($f, $to);
            echo "Pulih: $n berkas ke " . realpath($to) . "\nData aktif TIDAK diubah. Salin manual sesuai panduan (docs/launch-checklist.md).\n";
            exit(0);
        }
        if (in_array('--migrate', $args, true)) {
            $db = da_db();
            echo 'Dokumen terenkripsi: ' . sec_migrate_docs($db) . "\nKlien terenkripsi: " . sec_migrate_clients($db) . "\n";
            exit(0);
        }
        if (in_array('--status', $args, true)) {
            echo json_encode(da_backup_status(), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
            exit(0);
        }
        $r = da_backup_run('cli');
        echo ($r['ok'] ? 'OK ' : 'GAGAL ') . ($r['file'] ?? '') . ' ' . $r['message'] . "\n";
        exit($r['ok'] ? 0 : 1);
    } catch (Throwable $e) {
        fwrite(STDERR, 'Galat: ' . $e->getMessage() . "\n");
        exit(1);
    }
}

/* HTTP: hanya CEO */
da_api_headers('application/json; charset=utf-8');
header('Referrer-Policy: no-referrer');
$user = da_require_auth();
if (da_tier_level((string)$user['tier']) < 5 && !da_user_custom_authority($user, 'security_backup')) {
    da_json(['ok' => false, 'message' => 'Cadangan hanya untuk CEO atau peran berwewenang Keamanan & Cadangan.'], 403);
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $action = (string)($_GET['action'] ?? 'status');
    if ($action === 'status') {
        da_json(da_backup_status());
    }
    if ($action === 'download') {
        $file = (string)($_GET['file'] ?? '');
        if (!preg_match(DA_BACKUP_NAME_RE, $file)) {
            da_json(['ok' => false, 'message' => 'Nama berkas tidak valid.'], 400);
        }
        [$dir] = da_backup_dir();
        $path = $dir . '/' . $file;
        if (!is_file($path)) {
            da_json(['ok' => false, 'message' => 'Cadangan tidak ditemukan.'], 404);
        }
        da_audit(da_db(), (string)$user['username'], 'Unduh cadangan', $file);
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="' . $file . '"');
        header('Content-Length: ' . (string)filesize($path));
        header('Cache-Control: private, no-store');
        readfile($path);
        exit;
    }
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

if ($method === 'POST') {
    $in = da_read_json(65536);
    da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
    if ((string)($in['action'] ?? '') === 'run') {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        $r = da_backup_run('manual', (string)$user['username']);
        if (!$r['ok']) {
            da_json($r + ['status' => da_backup_status()], !empty($r['busy']) ? 409 : 500);
        }
        da_json($r + ['status' => da_backup_status()]);
    }
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);

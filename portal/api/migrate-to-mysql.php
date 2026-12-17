<?php
/**
 * do/ing architecture — Alat Migrasi SQLite → MySQL/MariaDB (Khusus CLI)
 *
 * Cara pakai di SSH Hostinger / VPS:
 *   php portal/api/migrate-to-mysql.php --check          # cek koneksi MySQL & jumlah data SQLite (tanpa menulis)
 *   php portal/api/migrate-to-mysql.php                  # salin seluruh data dari portal.sqlite ke MySQL + verifikasi
 *   php portal/api/migrate-to-mysql.php --sqlite=/path/to/portal.sqlite
 *
 * Catatan:
 *   - Skrip ini idempoten (memakai REPLACE INTO), sehingga aman dijalankan ulang bila terputus.
 *   - Berkas portal.sqlite lama TIDAK dihapus (tetap aman sebagai cadangan).
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Skrip migrasi ini hanya boleh dijalankan lewat CLI (SSH).\n";
    exit(1);
}

require_once __DIR__ . '/db.php';

$checkOnly = in_array('--check', $argv, true);
$customSqlite = '';
foreach ($argv as $arg) {
    if (str_starts_with($arg, '--sqlite=')) {
        $customSqlite = substr($arg, 9);
    }
}

$cfg = da_db_config();
if (($cfg['driver'] ?? '') !== 'mysql') {
    fwrite(STDERR, "ERROR: Konfigurasi MySQL belum ditemukan.\n");
    fwrite(STDERR, "Salin portal/api/db-config.example.php ke ../.doing-secrets/db-config.php (atau set env DA_MYSQL_*).\n");
    exit(1);
}

$sqlitePath = $customSqlite !== '' ? $customSqlite : (da_data_dir() . '/portal.sqlite');
if (!is_file($sqlitePath)) {
    fwrite(STDERR, "ERROR: Berkas SQLite sumber tidak ditemukan di: {$sqlitePath}\n");
    exit(1);
}

echo "=== do/ing architecture: Migrasi SQLite → MySQL/MariaDB ===\n";
echo "Sumber SQLite : {$sqlitePath}\n";
echo "Target MySQL  : " . ($cfg['host'] ?? '127.0.0.1') . ':' . ($cfg['port'] ?? 3306) . '/' . ($cfg['database'] ?? '(dsn)') . " (sumber config: {$cfg['source']})\n\n";

$src = new PDO('sqlite:' . $sqlitePath, null, null, [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
]);
$src->exec('PRAGMA busy_timeout=15000;');

$dst = da_db_connect_mysql($cfg);
echo "[OK] Koneksi MySQL berhasil.\n";

$tables = [
    'users', 'projects', 'project_data', 'library_data', 'docs', 'notifications',
    'audit_log', 'files', 'cms_items', 'cms_settings', 'leads', 'rate_limits',
    'ai_memories', 'settings', 'roles', 'master_proposals', 'login_locks',
    'trusted_devices', 'sec_state', 'clients', 'client_links', 'client_actions',
];

if ($checkOnly) {
    echo "\nMode --check (tidak menulis ke MySQL):\n";
    foreach ($tables as $t) {
        if (!da_table_exists($src, $t)) {
            continue;
        }
        $cnt = (int)$src->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
        printf("  %-20s : %d baris di SQLite\n", $t, $cnt);
    }
    echo "\nSiap dimigrasi. Jalankan tanpa --check untuk memulai.\n";
    exit(0);
}

echo "[1/3] Menyiapkan skema tabel InnoDB (utf8mb4) di MySQL...\n";
da_ensure_schema_mysql($dst);

echo "[2/3] Menyalin data per tabel...\n";
$summary = [];
foreach ($tables as $t) {
    if (!da_table_exists($src, $t)) {
        continue;
    }
    $dstCols = array_flip(da_table_columns($dst, $t));
    $rows = $src->query("SELECT * FROM `{$t}`")->fetchAll(PDO::FETCH_ASSOC);
    $srcCount = count($rows);
    if ($srcCount === 0) {
        $summary[$t] = [$srcCount, (int)$dst->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn()];
        continue;
    }
    $cols = array_values(array_filter(array_keys($rows[0]), static fn(string $c): bool => isset($dstCols[$c])));
    $quotedCols = implode(', ', array_map(static fn(string $c): string => '`' . $c . '`', $cols));
    $ph = implode(', ', array_fill(0, count($cols), '?'));
    $ins = $dst->prepare("REPLACE INTO `{$t}` ({$quotedCols}) VALUES ({$ph})");

    $dst->beginTransaction();
    try {
        foreach ($rows as $row) {
            $vals = [];
            foreach ($cols as $c) {
                $vals[] = $row[$c];
            }
            $ins->execute($vals);
        }
        $dst->commit();
    } catch (Throwable $e) {
        if ($dst->inTransaction()) {
            $dst->rollBack();
        }
        fwrite(STDERR, "GAGAL menyalin tabel {$t}: " . $e->getMessage() . "\n");
        exit(1);
    }

    $dstCount = (int)$dst->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
    $summary[$t] = [$srcCount, $dstCount];
    printf("  [OK] %-20s : %d → %d baris\n", $t, $srcCount, $dstCount);
}

echo "\n[3/3] Verifikasi akhir...\n";
$ok = true;
foreach ($summary as $t => [$s, $d]) {
    if ($d < $s) {
        echo "  [PERINGATAN] {$t}: sumber {$s}, target {$d}\n";
        $ok = false;
    }
}
if ($ok) {
    echo "SELESAI! Semua data berhasil dipindahkan dan diverifikasi di MySQL.\n";
    echo "Berkas SQLite lama tetap dibiarkan utuh di {$sqlitePath} sebagai cadangan.\n";
    exit(0);
}
exit(1);

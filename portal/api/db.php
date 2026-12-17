<?php
/**
 * do/ing architecture — Shared SQLite WAL, Session, Crypto, RBAC, Rate-Limit & JSON Helpers
 * Dipakai oleh seluruh endpoint portal/api/*.php dan form/brief.php.
 */
declare(strict_types=1);

if (!defined('DA_SITE_URL')) {
    define('DA_SITE_URL', 'https://www.doing-architecture.com');
}

function da_is_https(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    if (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) {
        return true;
    }
    if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') {
        return true;
    }
    return false;
}

function da_api_headers(string $contentType = 'application/json; charset=utf-8'): void {
    if (headers_sent()) {
        return;
    }
    header('Content-Type: ' . $contentType);
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Expires: 0');
    header('X-LiteSpeed-Cache-Control: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('X-Robots-Tag: noindex, nofollow, noarchive');
}

function da_session_start(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $sidName = 'da_portal_sid';
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.gc_maxlifetime', '28800');

    // Validasi ketat ID sesi jika cookie dikirim oleh klien
    if (isset($_COOKIE[$sidName]) && is_string($_COOKIE[$sidName])) {
        if (!preg_match('/^[A-Za-z0-9,-]{22,128}$/', $_COOKIE[$sidName])) {
            unset($_COOKIE[$sidName]);
        }
    }

    session_name($sidName);
    session_set_cookie_params([
        'lifetime' => 28800,
        'path'     => '/',
        'secure'   => da_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/** Lepas kunci file sesi PHP secepat mungkin setelah auth/CSRF selesai agar request paralel tidak saling mengantre. */
function da_session_close(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
}

function da_now(): string {
    return gmdate('Y-m-d\TH:i:s.000\Z');
}

function da_today(): string {
    return gmdate('Y-m-d');
}

function da_client_ip(): string {
    $ip = trim((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'));
    return $ip !== '' ? $ip : '0.0.0.0';
}

function da_json(array $payload, int $code = 200): never {
    if (!headers_sent()) {
        da_api_headers('application/json; charset=utf-8');
        http_response_code($code);
    }
    $json = json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
    );
    echo $json === false ? '{"ok":false,"message":"Gagal menyusun respons JSON."}' : $json;
    exit;
}

function da_read_json(int $maxBytes = 12582912): array {
    $cl = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($cl > $maxBytes) {
        da_json(['ok' => false, 'message' => 'Ukuran permintaan terlalu besar.'], 413);
    }
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false) {
        da_json(['ok' => false, 'message' => 'Gagal membaca data permintaan.'], 400);
    }
    if (strlen($raw) > $maxBytes) {
        da_json(['ok' => false, 'message' => 'Ukuran data terlalu besar (maks. ' . round($maxBytes / 1048576) . ' MB).'], 413);
    }
    if (trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
        da_json(['ok' => false, 'message' => 'Format JSON tidak valid.'], 400);
    }
    return $decoded;
}

function da_password_algo(): string|int {
    return defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
}

function da_hash_password(string $password): string {
    return password_hash($password, da_password_algo());
}

function da_dummy_hash(): string {
    return '$argon2id$v=19$m=65536,t=4,p=1$Q0dSekRKMHFNOTlScTNqRA$E/U7YY3Oa0T39B9ir7JfG38Wvr0u5lyidDwY5QkU9Lc';
}

function da_tier_level(string $tier): int {
    $t = strtolower(trim($tier));
    if ($t === '') {
        return 0;
    }
    $static = match ($t) {
        'ceo', 'direktur', 'director' => 5,
        'head', 'kepala divisi' => 4,
        'team leader', 'pm', 'project manager', 'site manager' => 3,
        'staff', 'staf', 'site engineer', 'site coordinator', 'administrasi', 'finance', 'hr', 'pengadaan', 'jurnalis', 'journalist' => 2,
        'viewer', 'tamu' => 1,
        default => 0,
    };
    if ($static > 0) {
        return $static;
    }
    // Cek peran kustom atau peran bawaan yang telah di-rename di tabel roles
    if (function_exists('da_role_find_level')) {
        return da_role_find_level($tier);
    }
    return 0;
}

function da_csrf_token(): string {
    da_session_start();
    if (empty($_SESSION['da_csrf']) || !is_string($_SESSION['da_csrf'])) {
        $_SESSION['da_csrf'] = bin2hex(random_bytes(24));
    }
    return $_SESSION['da_csrf'];
}

function da_verify_csrf(?string $tok = null): void {
    da_session_start();
    $candidate = $tok;
    if ($candidate === null || $candidate === '') {
        $candidate = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf'] ?? '');
    }
    $expected = (string)($_SESSION['da_csrf'] ?? '');
    if (!is_string($candidate) || $candidate === '' || $expected === '' || !hash_equals($expected, $candidate)) {
        da_json(['ok' => false, 'message' => 'Token keamanan (CSRF) tidak valid. Muat ulang halaman portal.'], 403);
    }
}

function da_user_public(array $row): array {
    $projects = json_decode((string)($row['projects_json'] ?? '["*"]'), true);
    if (!is_array($projects)) {
        $projects = ['*'];
    }
    $approved = (int)($row['approved'] ?? 1);
    $active = (int)($row['active'] ?? 1);
    $status = (string)($row['status'] ?? '');
    if ($status === '') {
        if ($approved === 0) {
            $status = 'pending';
        } elseif ($active === 1) {
            $status = 'active';
        } else {
            $status = 'inactive';
        }
    }
    $navOrder = json_decode((string)($row['nav_order_json'] ?? '{}'), true);
    if (!is_array($navOrder)) {
        $navOrder = [];
    }
    $tierStr = (string)$row['tier'];
    $roleLevel = da_tier_level($tierStr);
    $roleIsSystem = true;
    $roleAuths = [];
    try {
        if (function_exists('da_role_find')) {
            $rMeta = da_role_find(da_db(), $tierStr);
            if ($rMeta) {
                $roleLevel = (int)($rMeta['baseLevel'] ?? $roleLevel);
                $roleIsSystem = !empty($rMeta['isSystem']);
                if (!$roleIsSystem && is_array($rMeta['authorities'] ?? null)) {
                    $roleAuths = array_values($rMeta['authorities']);
                }
            }
        }
    } catch (Throwable $e) {
    }
    $divisions = da_user_divisions($row);
    $primaryDiv = $divisions[0] ?? trim((string)($row['division'] ?? ''));
    return [
        'username'          => (string)$row['username'],
        'name'              => (string)$row['name'],
        'tier'              => $tierStr,
        'roleLevel'         => $roleLevel,
        'roleIsSystem'      => $roleIsSystem,
        'roleAuthorities'   => $roleAuths,
        'division'          => $primaryDiv,
        'divisions'         => $divisions,
        'projects'          => array_values($projects),
        'approved'          => $approved === 1,
        'active'            => $active === 1,
        'status'            => $status,
        'mustChangePass'    => (int)($row['must_change_pass'] ?? 0) === 1,
        'totpEnabled'       => (int)($row['totp_enabled'] ?? 0) === 1,
        'recoveryLeft'      => da_recovery_left($row),
        'divisionMissing'   => $roleLevel < 5 && $roleIsSystem && empty($divisions),
        'needsProfilePhoto' => trim((string)($row['studio_photo'] ?? '')) === '',
        'showOnStudio'      => (int)($row['show_on_studio'] ?? 0) === 1,
        'studioRole'        => (string)($row['studio_role'] ?? ''),
        'studioBio'         => (string)($row['studio_bio'] ?? ''),
        'studioPhoto'       => (string)($row['studio_photo'] ?? ''),
        'phone'             => (string)($row['phone'] ?? ''),
        'email'             => (string)($row['email'] ?? ''),
        'address'           => (string)($row['address'] ?? ''),
        'joinDate'          => (string)($row['join_date'] ?? ''),
        'empStatus'         => (string)($row['emp_status'] ?? 'Tetap'),
        'navOrder'          => $navOrder,
        'createdBy'         => (string)($row['created_by'] ?? 'sistem'),
        'approvedBy'        => (string)($row['approved_by'] ?? ''),
        'createdAt'         => substr((string)($row['created_at'] ?? ''), 0, 10),
        'updatedAt'         => (string)($row['updated_at'] ?? ''),
    ];
}

/* ---------------- Sesi: batas waktu, versi sesi, & mode terbatas ---------------- */

const DA_SESSION_MAX  = 28800;  // 8 jam sejak masuk
const DA_SESSION_IDLE = 7200;   // 2 jam tanpa aktivitas

/**
 * Baca baris akun untuk sesi saat ini, atau null bila sesi tidak sah:
 * kedaluwarsa (8 jam), menganggur > 2 jam, akun nonaktif, atau versi sesi tidak cocok
 * (kata sandi/2FA diubah, akun direset, atau "Keluarkan semua sesi lain").
 * Mengembalikan [row, pesan, kode] — kode: expired | idle | inactive | revoked.
 */
function da_session_row(PDO $db): array {
    $sessUser = $_SESSION['da_user'] ?? null;
    $exp = (int)($_SESSION['da_exp'] ?? 0);
    $now = time();
    if (!is_array($sessUser) || empty($sessUser['username']) || $exp <= $now) {
        return [null, 'Sesi server tidak valid atau berakhir. Silakan masuk ulang.', 'expired'];
    }
    $last = (int)($_SESSION['da_last'] ?? $now);
    if ($now - $last > DA_SESSION_IDLE) {
        return [null, 'Sesi berakhir karena 2 jam tidak aktif. Silakan masuk ulang.', 'idle'];
    }
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([(string)$sessUser['username']]);
    $row = $st->fetch();
    if (!$row || (int)$row['approved'] !== 1 || (int)$row['active'] !== 1) {
        return [null, 'Akun tidak aktif atau belum disetujui.', 'inactive'];
    }
    if (!isset($_SESSION['da_sv']) || (int)$_SESSION['da_sv'] !== (int)($row['session_ver'] ?? 1)) {
        return [null, 'Sesi ini sudah diakhiri karena perubahan keamanan akun. Silakan masuk ulang.', 'revoked'];
    }
    $roleCheck = da_role_validity_for_tier($db, (string)$row['tier']);
    if (!$roleCheck['ok']) {
        return [null, $roleCheck['message'], 'role_expired'];
    }
    $_SESSION['da_last'] = $now;
    return [$row, '', ''];
}

/** Hapus status masuk dari sesi (CAPTCHA & status 2FA tertunda tetap, agar alur masuk tidak terputus). */
function da_session_kill(): void {
    foreach (['da_user', 'da_exp', 'da_last', 'da_sv', 'da_csrf', 'da_totp_setup', 'da_trust_id'] as $k) {
        unset($_SESSION[$k]);
    }
}

/** Keadaan terbatas: wajib ganti kata sandi dan/atau wajib memasang 2FA sebelum memakai portal. */
function da_restriction(PDO $db, array $row): array {
    $mustPass = (int)($row['must_change_pass'] ?? 0) === 1;
    $need2fa = (int)($row['totp_enabled'] ?? 0) !== 1 && da_twofa_required($db, $row);
    return ['mustChangePass' => $mustPass, 'need2faSetup' => $need2fa];
}

/**
 * Wajib sesi sah. Bila akun masih wajib ganti kata sandi atau wajib memasang 2FA,
 * semua endpoint menolak (403) kecuali $allowRestricted = true (hanya dipakai auth.php
 * untuk ganti sandi, pasang 2FA, dan keluar).
 */
function da_require_auth(bool $allowRestricted = false): array {
    da_session_start();
    $db = da_db();
    [$row, $why, $code] = da_session_row($db);
    if (!$row) {
        da_session_kill();
        da_json(['ok' => false, 'authError' => true, 'reason' => $code, 'message' => $why], 401);
    }
    $pub = da_user_public($row);
    $_SESSION['da_user'] = $pub;
    if (!$allowRestricted) {
        $r = da_restriction($db, $row);
        if ($r['mustChangePass'] || $r['need2faSetup']) {
            da_json([
                'ok'             => false,
                'restricted'     => true,
                'mustChangePass' => $r['mustChangePass'],
                'need2faSetup'   => $r['need2faSetup'],
                'message'        => $r['mustChangePass']
                    ? 'Ganti kata sandi Anda dulu sebelum memakai portal.'
                    : 'Pasang verifikasi dua langkah (2FA) dulu sebelum memakai portal.',
            ], 403);
        }
    }
    return $pub;
}

/** Naikkan versi sesi akun: semua sesi lain akun itu otomatis keluar. $keepCurrent = sesi ini tetap sah. */
function da_bump_session(PDO $db, string $username, bool $keepCurrent = false): int {
    $db->prepare('UPDATE users SET session_ver = session_ver + 1 WHERE username = ?')->execute([$username]);
    // Perangkat tepercaya ikut dicabut: perangkat lain wajib 2FA lagi. Perangkat ini tetap diingat bila $keepCurrent.
    $keepId = $keepCurrent ? (string)($_SESSION['da_trust_id'] ?? '') : '';
    da_trust_revoke($db, $username, $keepId);
    $st = $db->prepare('SELECT session_ver FROM users WHERE username = ?');
    $st->execute([$username]);
    $ver = (int)$st->fetchColumn();
    if ($keepCurrent && is_array($_SESSION['da_user'] ?? null) && strcasecmp((string)$_SESSION['da_user']['username'], $username) === 0) {
        $_SESSION['da_sv'] = $ver;
    }
    return $ver;
}

/* ---------------- Driver Basis Data (MySQL/MariaDB + SQLite fallback) ---------------- */

const DA_SCHEMA_VER = 2;

function da_db_driver(?PDO $db = null): string {
    if ($db instanceof PDO) {
        try {
            $d = strtolower((string)$db->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($d !== '') {
                return $d;
            }
        } catch (Throwable $e) {
        }
    }
    return da_db_config()['driver'];
}

function da_db_is_mysql(?PDO $db = null): bool {
    return da_db_driver($db) === 'mysql';
}

function da_sql_insert_ignore(PDO $db): string {
    return da_db_is_mysql($db) ? 'INSERT IGNORE INTO' : 'INSERT OR IGNORE INTO';
}

function da_sql_nocase(PDO $db): string {
    return da_db_is_mysql($db) ? '' : 'COLLATE NOCASE';
}

function da_sql_for_update(PDO $db): string {
    return da_db_is_mysql($db) ? ' FOR UPDATE' : '';
}

function da_table_exists(PDO $db, string $table): bool {
    if (!preg_match('/^[A-Za-z0-9_]+$/', $table)) {
        return false;
    }
    if (da_db_is_mysql($db)) {
        $st = $db->prepare('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1');
        $st->execute([$table]);
        return $st->fetchColumn() !== false;
    }
    $st = $db->prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");
    $st->execute([$table]);
    return $st->fetchColumn() !== false;
}

function da_table_columns(PDO $db, string $table): array {
    if (!preg_match('/^[A-Za-z0-9_]+$/', $table)) {
        return [];
    }
    if (da_db_is_mysql($db)) {
        $rows = $db->query('SHOW COLUMNS FROM `' . $table . '`')->fetchAll(PDO::FETCH_ASSOC);
        return array_map(static fn(array $r): string => (string)($r['Field'] ?? ''), $rows);
    }
    $rows = $db->query('PRAGMA table_info(' . $table . ')')->fetchAll(PDO::FETCH_ASSOC);
    return array_map(static fn(array $r): string => (string)($r['name'] ?? ''), $rows);
}

function da_is_transient_db_lock(Throwable $e): bool {
    $msg = strtolower($e->getMessage());
    if (str_contains($msg, 'database is locked') || str_contains($msg, 'sqlite_busy') || str_contains($msg, 'database table is locked')) {
        return true;
    }
    if (str_contains($msg, 'deadlock found') || str_contains($msg, 'lock wait timeout exceeded')) {
        return true;
    }
    if ($e instanceof PDOException && is_array($e->errorInfo ?? null)) {
        $driverCode = (int)($e->errorInfo[1] ?? 0);
        if (in_array($driverCode, [1205, 1213, 5, 6], true)) {
            return true;
        }
    }
    return false;
}

function da_tx_begin(PDO $db): void {
    if (da_db_is_mysql($db)) {
        if (!$db->inTransaction()) {
            $db->beginTransaction();
        }
        return;
    }
    $lastErr = null;
    for ($i = 0; $i < 6; $i++) {
        try {
            $db->exec('BEGIN IMMEDIATE');
            return;
        } catch (Throwable $e) {
            $lastErr = $e;
            if (!da_is_transient_db_lock($e) || $i === 5) {
                throw $e;
            }
            usleep(random_int(15000, 60000) * ($i + 1));
        }
    }
    if ($lastErr instanceof Throwable) {
        throw $lastErr;
    }
}

function da_tx_commit(PDO $db): void {
    if (da_db_is_mysql($db)) {
        if ($db->inTransaction()) {
            $db->commit();
        }
        return;
    }
    if ($db->inTransaction()) {
        $db->exec('COMMIT');
    }
}

function da_tx_rollback(PDO $db): void {
    if (!$db->inTransaction()) {
        return;
    }
    if (da_db_is_mysql($db)) {
        $db->rollBack();
        return;
    }
    $db->exec('ROLLBACK');
}

/** Jalankan callback dengan retry otomatis saat terjadi deadlock MySQL (1213/1205) atau SQLITE_BUSY. */
function da_db_retry(PDO $db, callable $fn, int $maxAttempts = 5): mixed {
    $attempt = 0;
    while (true) {
        $attempt++;
        try {
            return $fn($db);
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                try {
                    da_tx_rollback($db);
                } catch (Throwable $ignore) {
                }
            }
            if ($attempt >= $maxAttempts || !da_is_transient_db_lock($e)) {
                throw $e;
            }
            usleep(random_int(15000, 50000) * $attempt);
        }
    }
}

/**
 * Baca konfigurasi basis data.
 * Prioritas:
 *   1. Env DA_DB_DRIVER=mysql (+ DA_MYSQL_HOST/PORT/DB/USER/PASS) atau DA_DB_DSN
 *   2. Berkas rahasia di luar public_html: <induk public_html>/.doing-secrets/db-config.php
 *   3. Berkas di folder data permanen: <da_data_dir()>/db-config.php
 *   4. Cadangan lokal (gitignored + terblokir .htaccess): portal/api/data/db-config.php
 *   5. Bawaan: SQLite WAL (aman untuk deploy tanpa konfigurasi MySQL).
 */
function da_db_config(): array {
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }
    require_once __DIR__ . '/paths.php';

    $envDriver = strtolower(trim((string)(getenv('DA_DB_DRIVER') ?: '')));
    $envDsn = trim((string)(getenv('DA_DB_DSN') ?: ''));
    $envDb = trim((string)(getenv('DA_MYSQL_DB') ?: ''));
    if ($envDriver === 'mysql' || ($envDsn !== '' && str_starts_with(strtolower($envDsn), 'mysql:')) || $envDb !== '') {
        return $cfg = [
            'driver'   => 'mysql',
            'source'   => 'env',
            'dsn'      => $envDsn,
            'host'     => trim((string)(getenv('DA_MYSQL_HOST') ?: '127.0.0.1')),
            'port'     => (int)(getenv('DA_MYSQL_PORT') ?: 3306),
            'socket'   => trim((string)(getenv('DA_MYSQL_SOCKET') ?: '')),
            'database' => $envDb,
            'username' => trim((string)(getenv('DA_MYSQL_USER') ?: '')),
            'password' => (string)(getenv('DA_MYSQL_PASS') ?: ''),
            'charset'  => trim((string)(getenv('DA_MYSQL_CHARSET') ?: 'utf8mb4')),
        ];
    }

    $candidates = [];
    $parent = dirname(da_site_root());
    if ($parent !== '' && $parent !== '/') {
        $candidates[] = [$parent . '/.doing-secrets/db-config.php', 'secrets'];
    }
    $candidates[] = [da_data_dir() . '/db-config.php', 'data_dir'];
    $candidates[] = [__DIR__ . '/data/db-config.php', 'inside'];

    foreach ($candidates as [$path, $src]) {
        if (is_file($path) && is_readable($path)) {
            $loaded = include $path;
            if (is_array($loaded) && strtolower((string)($loaded['driver'] ?? '')) === 'mysql'
                && (!empty($loaded['database']) || !empty($loaded['dsn']))) {
                return $cfg = [
                    'driver'   => 'mysql',
                    'source'   => $src,
                    'path'     => $path,
                    'dsn'      => trim((string)($loaded['dsn'] ?? '')),
                    'host'     => trim((string)($loaded['host'] ?? '127.0.0.1')),
                    'port'     => (int)($loaded['port'] ?? 3306),
                    'socket'   => trim((string)($loaded['socket'] ?? '')),
                    'database' => trim((string)($loaded['database'] ?? '')),
                    'username' => trim((string)($loaded['username'] ?? '')),
                    'password' => (string)($loaded['password'] ?? ''),
                    'charset'  => trim((string)($loaded['charset'] ?? 'utf8mb4')),
                ];
            }
        }
    }

    return $cfg = ['driver' => 'sqlite', 'source' => 'default'];
}

function da_db_connect_mysql(array $c): PDO {
    $dsn = (string)($c['dsn'] ?? '');
    if ($dsn === '') {
        $charset = $c['charset'] !== '' ? $c['charset'] : 'utf8mb4';
        if (!empty($c['socket'])) {
            $dsn = sprintf('mysql:unix_socket=%s;dbname=%s;charset=%s', $c['socket'], $c['database'], $charset);
        } else {
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $c['host'], (int)$c['port'], $c['database'], $charset);
        }
    }
    $opts = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_PERSISTENT         => false,
        PDO::ATTR_TIMEOUT            => 5,
    ];
    if (defined('PDO::MYSQL_ATTR_INIT_COMMAND')) {
        $opts[PDO::MYSQL_ATTR_INIT_COMMAND] = "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci";
    }
    $pdo = new PDO($dsn, (string)$c['username'], (string)$c['password'], $opts);
    $pdo->exec("SET SESSION innodb_lock_wait_timeout = 15");
    $pdo->exec("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
    return $pdo;
}

/* ---------------- Pengaturan perusahaan (tabel settings) ---------------- */

function da_setting(PDO $db, string $key, ?string $default = null): ?string {
    $st = $db->prepare('SELECT value FROM settings WHERE `key` = ?');
    $st->execute([$key]);
    $v = $st->fetchColumn();
    return $v === false ? $default : (string)$v;
}

function da_setting_set(PDO $db, string $key, string $value, string $actor = 'sistem'): void {
    $db->prepare('REPLACE INTO settings (`key`, value, updated_by, updated_at) VALUES (?, ?, ?, ?)')
       ->execute([$key, $value, $actor, da_now()]);
}

/** Kebijakan 2FA: 'off' | 'leaders' (CEO & Head, bawaan) | 'all'. */
function da_twofa_policy(PDO $db): string {
    $v = da_setting($db, 'twofa_policy', 'leaders');
    return in_array($v, ['off', 'leaders', 'all'], true) ? $v : 'leaders';
}

function da_twofa_required(PDO $db, array $row): bool {
    $p = da_twofa_policy($db);
    if ($p === 'all') {
        return true;
    }
    if ($p === 'leaders') {
        return da_tier_level((string)($row['tier'] ?? '')) >= 4;
    }
    return false;
}

/* ---------------- Kebijakan kata sandi ---------------- */

/** Daftar masalah kata sandi (kosong = lolos). $currentHash: hash sandi lama, untuk menolak sandi yang sama. */
function da_password_problems(string $pw, string $username = '', ?string $currentHash = null): array {
    $p = [];
    if (strlen($pw) < 8) {
        $p[] = 'minimal 8 karakter';
    }
    if (strlen($pw) > 128) {
        $p[] = 'maksimal 128 karakter';
    }
    if (!preg_match('/[a-z]/', $pw)) {
        $p[] = 'ada huruf kecil';
    }
    if (!preg_match('/[A-Z]/', $pw)) {
        $p[] = 'ada huruf besar';
    }
    if (!preg_match('/[0-9]/', $pw)) {
        $p[] = 'ada angka';
    }
    if (!preg_match('/[^A-Za-z0-9]/', $pw)) {
        $p[] = 'ada simbol';
    }
    $u = trim($username);
    if ($u !== '' && stripos($pw, $u) !== false) {
        $p[] = 'tidak memuat nama pengguna';
    }
    if ($currentHash !== null && $currentHash !== '' && password_verify($pw, $currentHash)) {
        $p[] = 'berbeda dari kata sandi saat ini';
    }
    return $p;
}

function da_password_message(array $problems): string {
    return 'Kata sandi belum memenuhi syarat: ' . implode(', ', $problems) . '.';
}

/* ---------------- Divisi & Role Pekerjaan (Dinamis + Multi-Divisi) ---------------- */

const DA_DIVISIONS = [
    'Desain',
    'Konstruksi',
    'Finance',
    'HR',
    'Administrasi',
    'Pengadaan & Logistik',
    'QS & Estimator',
    'Interior',
    'Struktur',
    'MEP',
    'Marketing & CRM',
    'Legal & Perizinan',
    'IT & Sistem',
    'Operasional',
];

const DA_DIVISION_DECKS_DEFAULT = [
    'Desain'               => ['D0', 'D3', 'D10'],
    'Konstruksi'           => ['D0', 'D3', 'D4', 'D5', 'D7', 'D9', 'D10'],
    'Finance'              => ['D0', 'D5', 'D6', 'D10'],
    'HR'                   => ['D0', 'D7', 'D10'],
    'Administrasi'         => ['D0', 'D1', 'D2', 'D8', 'D10'],
    'Pengadaan & Logistik' => ['D0', 'D1', 'D4', 'D5', 'D10'],
    'QS & Estimator'       => ['D0', 'D1', 'D3', 'D5', 'D6', 'D10'],
    'Interior'             => ['D0', 'D3', 'D4', 'D10'],
    'Struktur'             => ['D0', 'D3', 'D4', 'D10'],
    'MEP'                  => ['D0', 'D3', 'D4', 'D10'],
    'Marketing & CRM'      => ['D0', 'D2', 'D10'],
    'Legal & Perizinan'    => ['D0', 'D3', 'D8', 'D10'],
    'IT & Sistem'          => ['D0', 'D1', 'D10', 'D11'],
    'Operasional'          => ['D0', 'D1', 'D3', 'D4', 'D5', 'D8', 'D9', 'D10'],
];

const DA_JOB_ROLES = [
    'Principal Architect',
    'Project Architect',
    'Arsitek / Designer',
    'Interior Designer',
    'Drafter / BIM Modeler',
    '3D Visualizer',
    'Project Manager',
    'Site Manager',
    'Site Engineer',
    'Pelaksana Lapangan',
    'Quantity Surveyor / Estimator',
    'Struktur Engineer',
    'MEP Engineer',
    'QA / QC & K3 (HSE)',
    'Purchasing / Pengadaan',
    'Logistik Gudang',
    'Finance & Accounting',
    'Admin Proyek',
    'Admin Kantor',
    'HR & GA',
    'Business Development / Marketing',
    'Legal & Perizinan',
    'Content & Media',
    'IT & Sistem',
];

function da_custom_divisions_raw(?PDO $db = null): array {
    try {
        $pdo = $db ?: da_db();
        $raw = da_setting($pdo, 'org_divisions_json');
        if (is_string($raw) && $raw !== '') {
            $dec = json_decode($raw, true);
            if (is_array($dec)) {
                return $dec;
            }
        }
    } catch (Throwable $e) {
    }
    return [];
}

function da_divisions_all(?PDO $db = null): array {
    $out = DA_DIVISIONS;
    $seen = [];
    foreach ($out as $d) {
        $seen[strtolower($d)] = true;
    }
    foreach (da_custom_divisions_raw($db) as $item) {
        $nm = is_array($item) ? trim((string)($item['name'] ?? '')) : trim((string)$item);
        if ($nm !== '' && !isset($seen[strtolower($nm)])) {
            $seen[strtolower($nm)] = true;
            $out[] = $nm;
        }
    }
    return $out;
}

function da_division_decks_map(?PDO $db = null): array {
    $map = DA_DIVISION_DECKS_DEFAULT;
    foreach (da_custom_divisions_raw($db) as $item) {
        if (!is_array($item)) {
            continue;
        }
        $nm = trim((string)($item['name'] ?? ''));
        if ($nm === '') {
            continue;
        }
        $decks = is_array($item['decks'] ?? null) ? array_values(array_unique(array_merge(['D0', 'D10'], array_map('strval', $item['decks'])))) : ['D0', 'D3', 'D10'];
        $map[$nm] = $decks;
    }
    return $map;
}

function da_job_roles_all(?PDO $db = null): array {
    $out = DA_JOB_ROLES;
    $seen = [];
    foreach ($out as $r) {
        $seen[strtolower($r)] = true;
    }
    try {
        $pdo = $db ?: da_db();
        $raw = da_setting($pdo, 'org_job_roles_json');
        if (is_string($raw) && $raw !== '') {
            $dec = json_decode($raw, true);
            if (is_array($dec)) {
                foreach ($dec as $nm) {
                    $s = trim((string)$nm);
                    if ($s !== '' && !isset($seen[strtolower($s)])) {
                        $seen[strtolower($s)] = true;
                        $out[] = $s;
                    }
                }
            }
        }
    } catch (Throwable $e) {
    }
    return $out;
}

/** Nama divisi baku (kapitalisasi dari daftar bawaan + kustom) atau '' bila tidak dikenal. */
function da_division_norm(string $div, ?PDO $db = null): string {
    $t = trim($div);
    if ($t === '') {
        return '';
    }
    foreach (da_divisions_all($db) as $d) {
        if (strcasecmp($d, $t) === 0) {
            return $d;
        }
    }
    return '';
}

/** Semua divisi yang dimiliki pengguna (divisi utama + multi-divisi). */
function da_user_divisions(array $u, ?PDO $db = null): array {
    $list = [];
    $seen = [];
    $add = function (string $raw) use (&$list, &$seen, $db): void {
        $n = da_division_norm($raw, $db);
        if ($n === '') {
            $n = trim($raw);
        }
        if ($n !== '' && !isset($seen[strtolower($n)])) {
            $seen[strtolower($n)] = true;
            $list[] = $n;
        }
    };
    $primary = trim((string)($u['division'] ?? ''));
    if ($primary !== '') {
        $add($primary);
    }
    $extra = $u['divisions'] ?? null;
    if (!is_array($extra) && isset($u['divisions_json']) && is_string($u['divisions_json'])) {
        $dec = json_decode($u['divisions_json'], true);
        if (is_array($dec)) {
            $extra = $dec;
        }
    }
    if (is_array($extra)) {
        foreach ($extra as $d) {
            if (is_string($d)) {
                $add($d);
            }
        }
    }
    return $list;
}

/* ---------------- TOTP (RFC 6238: SHA1, 6 digit, 30 detik) ---------------- */

function da_base32_encode(string $bin): string {
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split($bin) as $c) {
        $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 5) as $chunk) {
        $out .= $alpha[bindec(str_pad($chunk, 5, '0'))];
    }
    return $out;
}

function da_base32_decode(string $b32): string {
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $b32 = strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $b32));
    $bits = '';
    foreach (str_split($b32) as $c) {
        $i = strpos($alpha, $c);
        if ($i === false) {
            continue;
        }
        $bits .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $byte) {
        if (strlen($byte) === 8) {
            $out .= chr(bindec($byte));
        }
    }
    return $out;
}

function da_totp_at(string $secretB32, int $step): string {
    $key = da_base32_decode($secretB32);
    $msg = pack('N2', ($step >> 32) & 0xFFFFFFFF, $step & 0xFFFFFFFF);
    $h = hash_hmac('sha1', $msg, $key, true);
    $o = ord($h[19]) & 0x0F;
    $n = ((ord($h[$o]) & 0x7F) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string)($n % 1000000), 6, '0', STR_PAD_LEFT);
}

/** Langkah waktu yang cocok (±1 langkah) dan lebih baru dari $lastStep, atau null. */
function da_totp_match(string $secretB32, string $code, int $lastStep = 0, ?int $now = null): ?int {
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6 || $secretB32 === '') {
        return null;
    }
    $t = intdiv($now ?? time(), 30);
    foreach ([0, -1, 1] as $d) {
        $s = $t + $d;
        if ($s > $lastStep && hash_equals(da_totp_at($secretB32, $s), $code)) {
            return $s;
        }
    }
    return null;
}

function da_totp_uri(string $secretB32, string $username): string {
    $issuer = 'do/ing architecture';
    return 'otpauth://totp/' . rawurlencode($issuer) . ':' . rawurlencode($username)
        . '?secret=' . $secretB32 . '&issuer=' . rawurlencode($issuer);
}

/** Rahasia TOTP akun (didekripsi), atau '' bila belum ada. */
function da_totp_secret(array $row): string {
    $raw = (string)($row['totp_secret'] ?? '');
    if ($raw === '') {
        return '';
    }
    require_once __DIR__ . '/crypto.php';
    $plain = da_decrypt($raw, 'totp:' . strtolower((string)$row['username']));
    return is_string($plain) ? $plain : '';
}

function da_recovery_hash(string $code): string {
    return hash('sha256', 'da-rc|' . strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code)));
}

/** 10 kode cadangan sekali pakai: [teks untuk ditampilkan sekali, JSON hash untuk disimpan]. */
function da_recovery_generate(): array {
    $alpha = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    $codes = [];
    $hashes = [];
    for ($i = 0; $i < 10; $i++) {
        $c = '';
        for ($j = 0; $j < 10; $j++) {
            $c .= $alpha[random_int(0, 31)];
        }
        $pretty = substr($c, 0, 5) . '-' . substr($c, 5);
        $codes[] = $pretty;
        $hashes[] = da_recovery_hash($pretty);
    }
    return [$codes, json_encode($hashes)];
}

function da_recovery_left(array $row): int {
    $list = json_decode((string)($row['totp_recovery_json'] ?? '[]'), true);
    return is_array($list) ? count($list) : 0;
}

/**
 * Periksa kode 2FA (TOTP 6 digit atau kode cadangan). Kode yang lolos langsung "dipakai":
 * langkah TOTP dicatat (anti-replay) atau kode cadangan dihapus. Mengembalikan 'totp' | 'recovery' | null.
 */
function da_twofa_consume(PDO $db, array $row, string $code): ?string {
    $code = trim($code);
    $digits = preg_replace('/\s/', '', $code);
    if (preg_match('/^\d{6}$/', $digits)) {
        $step = da_totp_match(da_totp_secret($row), $digits, (int)($row['totp_last_step'] ?? 0));
        if ($step === null) {
            return null;
        }
        $up = $db->prepare('UPDATE users SET totp_last_step = ? WHERE username = ? AND totp_last_step < ?');
        $up->execute([$step, $row['username'], $step]);
        return $up->rowCount() === 1 ? 'totp' : null;
    }
    $h = da_recovery_hash($code);
    $list = json_decode((string)($row['totp_recovery_json'] ?? '[]'), true);
    if (!is_array($list) || strlen(preg_replace('/[^A-Za-z0-9]/', '', $code)) !== 10) {
        return null;
    }
    foreach ($list as $i => $stored) {
        if (is_string($stored) && hash_equals($stored, $h)) {
            unset($list[$i]);
            // Atomik: hanya berhasil bila daftar belum berubah sejak dibaca (cegah kode dipakai dua kali bersamaan).
            $up = $db->prepare('UPDATE users SET totp_recovery_json = ? WHERE username = ? AND totp_recovery_json = ?');
            $up->execute([json_encode(array_values($list)), $row['username'], (string)$row['totp_recovery_json']]);
            return $up->rowCount() === 1 ? 'recovery' : null;
        }
    }
    return null;
}

/* ---------------- Perangkat tepercaya (2FA hanya di perangkat baru) ----------------
   Setelah 2FA berhasil, browser menerima cookie acak (HttpOnly) yang diingat 30 hari sejak
   terakhir dipakai. Masuk berikutnya dari browser yang sama cukup kata sandi + CAPTCHA.
   Server hanya menyimpan hash token. Dicabut otomatis saat sandi/2FA/peran berubah atau
   "Keluarkan semua sesi lain". */

const DA_TRUST_DAYS = 30;

function da_trust_cookie_name(string $username): string {
    return 'da_dev_' . substr(hash('sha256', 'dev|' . strtolower(trim($username))), 0, 12);
}

function da_trust_cookie_set(string $username, string $value, int $expires): void {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    setcookie(da_trust_cookie_name($username), $value, [
        'expires'  => $expires,
        'path'     => '/portal/',
        'secure'   => $secure,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

/** Label singkat perangkat dari User-Agent (untuk daftar di Keamanan akun). */
function da_device_label(): string {
    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    $os = 'Perangkat';
    foreach (['iPhone' => 'iPhone', 'iPad' => 'iPad', 'Android' => 'Android', 'Windows' => 'Windows', 'Mac OS X' => 'Mac', 'Macintosh' => 'Mac', 'Linux' => 'Linux'] as $k => $v) {
        if (stripos($ua, $k) !== false) { $os = $v; break; }
    }
    $br = 'browser';
    foreach (['Edg/' => 'Edge', 'OPR/' => 'Opera', 'SamsungBrowser' => 'Samsung Internet', 'Firefox/' => 'Firefox', 'CriOS' => 'Chrome', 'Chrome/' => 'Chrome', 'Safari/' => 'Safari'] as $k => $v) {
        if (stripos($ua, $k) !== false) { $br = $v; break; }
    }
    return $br . ' · ' . $os;
}

/** Ingat perangkat ini untuk $username. Mengembalikan id perangkat. */
function da_trust_remember(PDO $db, string $username): string {
    $id = 'dv-' . bin2hex(random_bytes(6));
    $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $now = time();
    $exp = $now + DA_TRUST_DAYS * 86400;
    $db->prepare('INSERT INTO trusted_devices (id, username, token_hash, label, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
       ->execute([$id, $username, hash('sha256', $token), da_device_label(), $now, $now, $exp]);
    // Batasi 10 perangkat per akun (yang paling lama tidak dipakai dibuang — kompatibel MySQL & SQLite).
    $keepIds = $db->prepare('SELECT id FROM trusted_devices WHERE username = ? ORDER BY last_used DESC LIMIT 10');
    $keepIds->execute([$username]);
    $keep = array_column($keepIds->fetchAll(PDO::FETCH_ASSOC), 'id');
    if (count($keep) === 10) {
        $ph = implode(',', array_fill(0, count($keep), '?'));
        $db->prepare("DELETE FROM trusted_devices WHERE username = ? AND id NOT IN ($ph)")
           ->execute(array_merge([$username], $keep));
    }
    da_trust_cookie_set($username, $id . '.' . $token, $exp);
    $_SESSION['da_trust_id'] = $id;
    return $id;
}

/** Id perangkat tepercaya bila cookie browser ini sah untuk $username, atau ''. Memperpanjang masa ingat (maks. 1 write/jam). */
function da_trust_check(PDO $db, string $username): string {
    $raw = (string)($_COOKIE[da_trust_cookie_name($username)] ?? '');
    if (!preg_match('/^(dv-[a-f0-9]{12})\.([A-Za-z0-9_-]{30,60})$/', $raw, $m)) {
        return '';
    }
    $st = $db->prepare('SELECT * FROM trusted_devices WHERE id = ? LIMIT 1');
    $st->execute([$m[1]]);
    $row = $st->fetch();
    if (!$row || strcasecmp((string)$row['username'], $username) !== 0 || (int)$row['expires_at'] < time()
        || !hash_equals((string)$row['token_hash'], hash('sha256', $m[2]))) {
        return '';
    }
    $now = time();
    if ($now - (int)($row['last_used'] ?? 0) > 3600) {
        $exp = $now + DA_TRUST_DAYS * 86400;
        $db->prepare('UPDATE trusted_devices SET last_used = ?, expires_at = ? WHERE id = ?')->execute([$now, $exp, $row['id']]);
        da_trust_cookie_set($username, $raw, $exp);
    }
    return (string)$row['id'];
}

/** Cabut perangkat tepercaya akun (kecuali $keepId). */
function da_trust_revoke(PDO $db, string $username, string $keepId = ''): void {
    $db->prepare('DELETE FROM trusted_devices WHERE username = ? AND id <> ?')->execute([$username, $keepId]);
}

function da_trust_list(PDO $db, string $username): array {
    $st = $db->prepare('SELECT id, label, created_at, last_used, expires_at FROM trusted_devices WHERE username = ? AND expires_at >= ? ORDER BY last_used DESC');
    $st->execute([$username, time()]);
    $cur = (string)($_SESSION['da_trust_id'] ?? '');
    return array_map(static fn(array $r): array => [
        'id'       => (string)$r['id'],
        'label'    => (string)$r['label'],
        'created'  => gmdate('c', (int)$r['created_at']),
        'lastUsed' => gmdate('c', (int)$r['last_used']),
        'expires'  => gmdate('c', (int)$r['expires_at']),
        'current'  => $cur !== '' && $cur === (string)$r['id'],
    ], $st->fetchAll());
}

/* ---------------- Batas percobaan masuk per akun (lintas IP) ---------------- */

const DA_ACCT_MAX_FAILS = 10;     // gagal dalam jendela
const DA_ACCT_WINDOW    = 900;    // 15 menit
const DA_ACCT_LOCK_BASE = 900;    // kunci pertama 15 menit, lalu 30, 60, … maks 24 jam

function da_acct_key(string $username): string {
    return hash('sha256', 'acct|' . strtolower(trim($username)));
}

/** Sisa detik kunci akun (nama pengguna ada atau tidak, perlakuannya sama), 0 bila tidak terkunci. */
function da_acct_locked(PDO $db, string $username): int {
    if (trim($username) === '') {
        return 0;
    }
    $st = $db->prepare('SELECT locked_until FROM login_locks WHERE ukey = ?');
    $st->execute([da_acct_key($username)]);
    $until = (int)$st->fetchColumn();
    return max(0, $until - time());
}

/** Catat satu kegagalan (sandi atau kode 2FA salah). Mengembalikan lama kunci (detik) bila kunci baru dipasang. */
function da_acct_fail(PDO $db, string $username, string $reason = 'Login gagal'): int {
    if (trim($username) === '') {
        return 0;
    }
    $key = da_acct_key($username);
    $now = time();
    if (random_int(1, 50) === 1) {
        $db->prepare('DELETE FROM login_locks WHERE locked_until < ? AND window_start < ? AND last_lock < ?')
           ->execute([$now, $now - 86400, $now - 86400]);
    }
    $lockFor = 0;
    $lockCount = 0;
    try {
        [$lockFor, $lockCount] = da_db_retry($db, static function (PDO $db) use ($key, $now): array {
            da_tx_begin($db);
            $st = $db->prepare('SELECT * FROM login_locks WHERE ukey = ?' . da_sql_for_update($db));
            $st->execute([$key]);
            $r = $st->fetch() ?: ['fails' => 0, 'window_start' => $now, 'locked_until' => 0, 'lock_count' => 0, 'last_lock' => 0];
            $fails = (int)$r['fails'];
            $winStart = (int)$r['window_start'];
            if ($now - $winStart > DA_ACCT_WINDOW) {
                $fails = 0;
                $winStart = $now;
            }
            $fails++;
            $lf = 0;
            $lc = (int)$r['lock_count'];
            $lastLock = (int)$r['last_lock'];
            $lockedUntil = (int)$r['locked_until'];
            if ($fails >= DA_ACCT_MAX_FAILS) {
                if ($now - $lastLock > 86400) {
                    $lc = 0;   // eskalasi direset setelah 24 jam tanpa kunci
                }
                $lc++;
                $lf = min(86400, DA_ACCT_LOCK_BASE * (2 ** ($lc - 1)));
                $lockedUntil = $now + $lf;
                $lastLock = $now;
                $fails = 0;
                $winStart = $now;
            }
            $db->prepare('REPLACE INTO login_locks (ukey, fails, window_start, locked_until, lock_count, last_lock) VALUES (?, ?, ?, ?, ?, ?)')
               ->execute([$key, $fails, $winStart, $lockedUntil, $lc, $lastLock]);
            da_tx_commit($db);
            return [$lf, $lc];
        });
    } catch (Throwable $e) {
        da_tx_rollback($db);
        return 0;
    }
    if ($lockFor > 0) {
        da_audit($db, 'sistem', 'Akun dikunci sementara', $username, ['menit' => (int)ceil($lockFor / 60), 'kunciKe' => $lockCount, 'sebab' => $reason]);
    }
    return $lockFor;
}

/** Masuk berhasil: hitungan gagal direset (riwayat kunci tetap untuk eskalasi). */
function da_acct_success(PDO $db, string $username): void {
    $db->prepare('UPDATE login_locks SET fails = 0, window_start = ? WHERE ukey = ?')->execute([time(), da_acct_key($username)]);
}

function da_lock_message(int $sec): string {
    return 'Terlalu banyak percobaan gagal. Coba lagi dalam ' . max(1, (int)ceil($sec / 60)) . ' menit.';
}

function da_user_has_project(array $user, string $projectCode): bool {
    if ($projectCode === '' || $projectCode === '_global') {
        return true;
    }
    if (da_tier_level((string)$user['tier']) >= 4) {
        return true;
    }
    $projects = $user['projects'] ?? [];
    if (!is_array($projects) || empty($projects) || in_array('*', $projects, true)) {
        return true;
    }
    return in_array($projectCode, $projects, true);
}

function da_audit(PDO $db, string $actor, string $action, string $target = '', array $detail = []): void {
    try {
        $st = $db->prepare(
            'INSERT INTO audit_log (actor, action, target, detail_json, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        );
        $detailJson = json_encode($detail, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $st->execute([
            $actor !== '' ? $actor : 'sistem',
            $action,
            $target,
            $detailJson === false ? '{}' : $detailJson,
            da_client_ip(),
            da_now(),
        ]);
    } catch (Throwable $e) {
        // Jangan gagalkan operasi utama jika audit log terhambat
    }
}

function da_rate_limit(PDO $db, string $bucket, int $max, int $windowSec): bool {
    $now = time();
    $keyHash = hash('sha256', $bucket);
    if (random_int(1, 20) === 1) {
        $db->prepare('DELETE FROM rate_limits WHERE reset_at < ?')->execute([$now]);
    }
    try {
        return (bool)da_db_retry($db, static function (PDO $db) use ($keyHash, $now, $max, $windowSec): bool {
            da_tx_begin($db);
            $st = $db->prepare('SELECT count, reset_at FROM rate_limits WHERE key_hash = ?' . da_sql_for_update($db));
            $st->execute([$keyHash]);
            $row = $st->fetch();
            if (!$row || (int)$row['reset_at'] <= $now) {
                $up = $db->prepare('REPLACE INTO rate_limits (key_hash, count, reset_at) VALUES (?, 1, ?)');
                $up->execute([$keyHash, $now + $windowSec]);
                da_tx_commit($db);
                return true;
            }
            $count = (int)$row['count'];
            if ($count >= $max) {
                da_tx_commit($db);
                return false;
            }
            $up = $db->prepare('UPDATE rate_limits SET count = count + 1 WHERE key_hash = ?');
            $up->execute([$keyHash]);
            da_tx_commit($db);
            return true;
        });
    } catch (Throwable $e) {
        da_tx_rollback($db);
        return true;
    }
}

function da_login_rate_check(PDO $db, string $bucket): ?int {
    $now = time();
    $keyHash = hash('sha256', $bucket);
    $st = $db->prepare('SELECT count, reset_at FROM rate_limits WHERE key_hash = ?');
    $st->execute([$keyHash]);
    $row = $st->fetch();
    if (!$row) {
        return null;
    }
    $resetAt = (int)$row['reset_at'];
    if ($resetAt <= $now) {
        $db->prepare('DELETE FROM rate_limits WHERE key_hash = ?')->execute([$keyHash]);
        return null;
    }
    $max = str_starts_with($bucket, 'login_ip:') ? 25 : 10;
    if ((int)$row['count'] >= $max) {
        return max(1, $resetAt - $now);
    }
    return null;
}

function da_login_rate_record(PDO $db, string $bucket, bool $success, int $max = 10, int $windowSec = 900): ?int {
    $now = time();
    $keyHash = hash('sha256', $bucket);
    if ($success) {
        $db->prepare('DELETE FROM rate_limits WHERE key_hash = ?')->execute([$keyHash]);
        return null;
    }
    try {
        return da_db_retry($db, static function (PDO $db) use ($keyHash, $now, $max, $windowSec): ?int {
            da_tx_begin($db);
            $st = $db->prepare('SELECT count, reset_at FROM rate_limits WHERE key_hash = ?' . da_sql_for_update($db));
            $st->execute([$keyHash]);
            $row = $st->fetch();
            if (!$row || (int)$row['reset_at'] <= $now) {
                $db->prepare('REPLACE INTO rate_limits (key_hash, count, reset_at) VALUES (?, 1, ?)')->execute([$keyHash, $now + $windowSec]);
                da_tx_commit($db);
                return $max <= 1 ? $windowSec : null;
            }
            $count = (int)$row['count'] + 1;
            $resetAt = (int)$row['reset_at'];
            if ($count >= $max) {
                $resetAt = max($resetAt, $now + $windowSec);
            }
            $db->prepare('UPDATE rate_limits SET count = ?, reset_at = ? WHERE key_hash = ?')->execute([$count, $resetAt, $keyHash]);
            da_tx_commit($db);
            return $count >= $max ? max(1, $resetAt - $now) : null;
        });
    } catch (Throwable $e) {
        da_tx_rollback($db);
        return null;
    }
}

function da_extract_js_json(string $js, string $varName): mixed {
    $pos = strpos($js, 'window.' . $varName);
    if ($pos === false) {
        return null;
    }
    $eq = strpos($js, '=', $pos);
    if ($eq === false) {
        return null;
    }
    $len = strlen($js);
    $i = $eq + 1;
    while ($i < $len && ctype_space($js[$i])) {
        $i++;
    }
    if ($i >= $len || ($js[$i] !== '[' && $js[$i] !== '{')) {
        return null;
    }
    $open = $js[$i];
    $close = $open === '[' ? ']' : '}';
    $depth = 0;
    $inStr = false;
    $esc = false;
    $start = $i;
    for (; $i < $len; $i++) {
        $ch = $js[$i];
        if ($inStr) {
            if ($esc) {
                $esc = false;
            } elseif ($ch === '\\') {
                $esc = true;
            } elseif ($ch === '"') {
                $inStr = false;
            }
            continue;
        }
        if ($ch === '"') {
            $inStr = true;
        } elseif ($ch === $open) {
            $depth++;
        } elseif ($ch === $close) {
            $depth--;
            if ($depth === 0) {
                $slice = substr($js, $start, $i - $start + 1);
                $decoded = json_decode($slice, true);
                return json_last_error() === JSON_ERROR_NONE ? $decoded : null;
            }
        }
    }
    return null;
}

function da_ensure_schema_mysql(PDO $db): void {
    $stmts = [
        "CREATE TABLE IF NOT EXISTS users (
            username VARCHAR(120) PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            pass_hash VARCHAR(255) NOT NULL,
            tier VARCHAR(80) NOT NULL,
            division VARCHAR(120) NOT NULL DEFAULT '',
            projects_json TEXT NULL,
            approved TINYINT NOT NULL DEFAULT 1,
            active TINYINT NOT NULL DEFAULT 1,
            must_change_pass TINYINT NOT NULL DEFAULT 0,
            show_on_studio TINYINT NOT NULL DEFAULT 0,
            studio_role VARCHAR(255) NOT NULL DEFAULT '',
            studio_bio TEXT NULL,
            studio_photo VARCHAR(512) NOT NULL DEFAULT '',
            status VARCHAR(40) NOT NULL DEFAULT 'active',
            created_by VARCHAR(120) NOT NULL DEFAULT 'sistem',
            approved_by VARCHAR(120) NOT NULL DEFAULT '',
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL,
            nav_order_json TEXT NULL,
            totp_secret TEXT NULL,
            totp_enabled TINYINT NOT NULL DEFAULT 0,
            totp_recovery_json TEXT NULL,
            totp_last_step BIGINT NOT NULL DEFAULT 0,
            session_ver INT NOT NULL DEFAULT 1,
            divisions_json TEXT NULL,
            phone VARCHAR(64) NOT NULL DEFAULT '',
            email VARCHAR(191) NOT NULL DEFAULT '',
            address TEXT NULL,
            join_date VARCHAR(32) NOT NULL DEFAULT '',
            emp_status VARCHAR(40) NOT NULL DEFAULT 'Tetap'
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS projects (
            code VARCHAR(64) PRIMARY KEY,
            data_json LONGTEXT NOT NULL,
            updated_by VARCHAR(120) NULL,
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS project_data (
            project_code VARCHAR(64) NOT NULL,
            kind VARCHAR(64) NOT NULL,
            data_json LONGTEXT NOT NULL,
            updated_by VARCHAR(120) NULL,
            updated_at VARCHAR(40) NOT NULL,
            PRIMARY KEY (project_code, kind)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS library_data (
            lib_key VARCHAR(120) PRIMARY KEY,
            data_json LONGTEXT NOT NULL,
            updated_by VARCHAR(120) NULL,
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS docs (
            id VARCHAR(120) PRIMARY KEY,
            code VARCHAR(120) NOT NULL,
            project_code VARCHAR(64) NOT NULL,
            doc_type VARCHAR(32) NOT NULL,
            status VARCHAR(40) NOT NULL,
            data_json LONGTEXT NOT NULL,
            created_by VARCHAR(120) NULL,
            updated_by VARCHAR(120) NULL,
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL,
            INDEX idx_docs_proj_type (project_code, doc_type, status),
            INDEX idx_docs_type_updated (doc_type, updated_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS notifications (
            id VARCHAR(120) PRIMARY KEY,
            target_user VARCHAR(120) NOT NULL DEFAULT '*',
            title VARCHAR(255) NOT NULL,
            body TEXT NULL,
            link VARCHAR(512) NOT NULL DEFAULT '',
            read_by_json TEXT NULL,
            meta_json TEXT NULL,
            created_at VARCHAR(40) NOT NULL,
            INDEX idx_notif_target (target_user, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS audit_log (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            actor VARCHAR(120) NOT NULL,
            action VARCHAR(255) NOT NULL,
            target VARCHAR(191) NOT NULL DEFAULT '',
            detail_json MEDIUMTEXT NULL,
            ip VARCHAR(64) NOT NULL DEFAULT '',
            created_at VARCHAR(40) NOT NULL,
            INDEX idx_audit_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS files (
            id VARCHAR(120) PRIMARY KEY,
            scope VARCHAR(40) NOT NULL,
            project_code VARCHAR(64) NOT NULL DEFAULT '',
            orig_name VARCHAR(255) NOT NULL,
            mime VARCHAR(120) NOT NULL,
            size BIGINT NOT NULL,
            width INT NOT NULL DEFAULT 0,
            height INT NOT NULL DEFAULT 0,
            rel_path VARCHAR(512) NOT NULL,
            uploaded_by VARCHAR(120) NOT NULL,
            created_at VARCHAR(40) NOT NULL,
            doc_type VARCHAR(32) NOT NULL DEFAULT '',
            doc_id VARCHAR(120) NOT NULL DEFAULT '',
            INDEX idx_files_proj (project_code, scope)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS cms_items (
            kind VARCHAR(40) NOT NULL,
            id VARCHAR(120) NOT NULL,
            slug VARCHAR(191) NOT NULL DEFAULT '',
            sort_order INT NOT NULL DEFAULT 0,
            status VARCHAR(40) NOT NULL DEFAULT 'tayang',
            data_json LONGTEXT NOT NULL,
            updated_by VARCHAR(120) NULL,
            updated_at VARCHAR(40) NOT NULL,
            PRIMARY KEY (kind, id),
            INDEX idx_cms_kind_status (kind, status, sort_order)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS cms_settings (
            kind VARCHAR(64) PRIMARY KEY,
            data_json LONGTEXT NOT NULL,
            version INT NOT NULL DEFAULT 1,
            updated_by VARCHAR(120) NULL,
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS leads (
            id VARCHAR(120) PRIMARY KEY,
            created_at VARCHAR(40) NOT NULL,
            lang VARCHAR(16) NOT NULL DEFAULT 'id',
            nama VARCHAR(255) NOT NULL,
            kontak VARCHAR(120) NOT NULL,
            kota VARCHAR(150) NOT NULL DEFAULT '',
            layanan VARCHAR(120) NOT NULL DEFAULT '',
            luas VARCHAR(64) NOT NULL DEFAULT '',
            anggaran VARCHAR(120) NOT NULL DEFAULT '',
            jadwal VARCHAR(120) NOT NULL DEFAULT '',
            deskripsi MEDIUMTEXT NULL,
            utm_source VARCHAR(120) NOT NULL DEFAULT '',
            utm_medium VARCHAR(120) NOT NULL DEFAULT '',
            utm_campaign VARCHAR(120) NOT NULL DEFAULT '',
            referrer VARCHAR(512) NOT NULL DEFAULT '',
            status VARCHAR(64) NOT NULL DEFAULT 'Baru',
            doc_id VARCHAR(120) NOT NULL DEFAULT '',
            email VARCHAR(191) NOT NULL DEFAULT '',
            deleted_at VARCHAR(40) NOT NULL DEFAULT '',
            INDEX idx_leads_created (created_at),
            INDEX idx_leads_doc (doc_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS rate_limits (
            key_hash VARCHAR(64) PRIMARY KEY,
            count INT NOT NULL DEFAULT 0,
            reset_at BIGINT NOT NULL,
            INDEX idx_rate_reset (reset_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS ai_memories (
            id VARCHAR(120) PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            scope VARCHAR(40) NOT NULL DEFAULT 'all',
            source_type VARCHAR(40) NOT NULL DEFAULT 'text',
            filename VARCHAR(255) NOT NULL DEFAULT '',
            content LONGTEXT NOT NULL,
            active TINYINT NOT NULL DEFAULT 1,
            updated_by VARCHAR(120) NOT NULL DEFAULT '',
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS settings (
            `key` VARCHAR(120) PRIMARY KEY,
            value LONGTEXT NOT NULL,
            updated_by VARCHAR(120) NOT NULL DEFAULT 'sistem',
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS roles (
            id VARCHAR(64) PRIMARY KEY,
            name VARCHAR(120) NOT NULL UNIQUE,
            base_level INT NOT NULL DEFAULT 2,
            is_system TINYINT NOT NULL DEFAULT 0,
            description TEXT NULL,
            authorities_json TEXT NULL,
            valid_from VARCHAR(32) NOT NULL DEFAULT '',
            valid_until VARCHAR(32) NOT NULL DEFAULT '',
            updated_by VARCHAR(120) NOT NULL DEFAULT 'sistem',
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS master_proposals (
            id VARCHAR(120) PRIMARY KEY,
            status VARCHAR(40) NOT NULL,
            kind VARCHAR(40) NOT NULL,
            data_json LONGTEXT NOT NULL,
            created_by VARCHAR(120) NOT NULL,
            created_at VARCHAR(40) NOT NULL,
            reviewed_by VARCHAR(120) NULL,
            reviewed_at VARCHAR(40) NULL,
            note TEXT NULL,
            INDEX idx_mprop_status (status, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS login_locks (
            ukey VARCHAR(64) PRIMARY KEY,
            fails INT NOT NULL DEFAULT 0,
            window_start BIGINT NOT NULL DEFAULT 0,
            locked_until BIGINT NOT NULL DEFAULT 0,
            lock_count INT NOT NULL DEFAULT 0,
            last_lock BIGINT NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS trusted_devices (
            id VARCHAR(64) PRIMARY KEY,
            username VARCHAR(120) NOT NULL,
            token_hash VARCHAR(64) NOT NULL,
            label VARCHAR(120) NOT NULL DEFAULT '',
            created_at BIGINT NOT NULL,
            last_used BIGINT NOT NULL,
            expires_at BIGINT NOT NULL,
            INDEX idx_trusted_user (username)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS sec_state (
            k VARCHAR(120) PRIMARY KEY,
            v TEXT NULL,
            updated_at VARCHAR(40) NOT NULL DEFAULT ''
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS clients (
            id VARCHAR(120) PRIMARY KEY,
            jenis VARCHAR(64) NOT NULL DEFAULT 'Orang pribadi',
            nama VARCHAR(191) NOT NULL,
            nik TEXT NULL,
            npwp TEXT NULL,
            perusahaan VARCHAR(191) NOT NULL DEFAULT '',
            jabatan VARCHAR(120) NOT NULL DEFAULT '',
            hp TEXT NULL,
            hp2 TEXT NULL,
            email VARCHAR(191) NOT NULL DEFAULT '',
            alamat TEXT NULL,
            alamat_proyek TEXT NULL,
            catatan TEXT NULL,
            projects_json TEXT NULL,
            created_by VARCHAR(120) NOT NULL DEFAULT '',
            created_at VARCHAR(40) NOT NULL DEFAULT '',
            updated_by VARCHAR(120) NOT NULL DEFAULT '',
            updated_at VARCHAR(40) NOT NULL DEFAULT '',
            lead_id VARCHAR(120) NOT NULL DEFAULT '',
            nik_idx VARCHAR(64) NOT NULL DEFAULT '',
            npwp_idx VARCHAR(64) NOT NULL DEFAULT '',
            hp_idx VARCHAR(64) NOT NULL DEFAULT '',
            INDEX idx_clients_nama (nama),
            INDEX idx_clients_nik_idx (nik_idx),
            INDEX idx_clients_npwp_idx (npwp_idx),
            INDEX idx_clients_hp_idx (hp_idx)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS client_links (
            id VARCHAR(120) PRIMARY KEY,
            token VARCHAR(120) NOT NULL,
            token_hash VARCHAR(64) NOT NULL UNIQUE,
            project_code VARCHAR(64) NOT NULL,
            label VARCHAR(191) NOT NULL DEFAULT '',
            created_by VARCHAR(120) NOT NULL,
            created_at VARCHAR(40) NOT NULL,
            expires_at VARCHAR(40) NOT NULL,
            revoked TINYINT NOT NULL DEFAULT 0,
            snapshot_json LONGTEXT NULL,
            snapshot_at VARCHAR(40) NOT NULL DEFAULT '',
            allow_json MEDIUMTEXT NULL,
            views INT NOT NULL DEFAULT 0,
            last_view_at VARCHAR(40) NOT NULL DEFAULT '',
            INDEX idx_client_links_proj (project_code)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",

        "CREATE TABLE IF NOT EXISTS client_actions (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            link_id VARCHAR(120) NOT NULL,
            doc_id VARCHAR(120) NOT NULL,
            decision VARCHAR(32) NOT NULL,
            name VARCHAR(191) NOT NULL,
            note TEXT NULL,
            ip VARCHAR(64) NOT NULL DEFAULT '',
            created_at VARCHAR(40) NOT NULL,
            INDEX idx_client_actions_link (link_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];
    foreach ($stmts as $sql) {
        $db->exec($sql);
    }
}

function da_ensure_schema(PDO $db): void {
    if (da_db_is_mysql($db)) {
        da_ensure_schema_mysql($db);
        return;
    }
    $db->exec("
        CREATE TABLE IF NOT EXISTS users (
            username TEXT PRIMARY KEY COLLATE NOCASE,
            name TEXT NOT NULL,
            pass_hash TEXT NOT NULL,
            tier TEXT NOT NULL,
            division TEXT NOT NULL DEFAULT '',
            projects_json TEXT NOT NULL DEFAULT '[\"*\"]',
            approved INTEGER NOT NULL DEFAULT 1,
            active INTEGER NOT NULL DEFAULT 1,
            must_change_pass INTEGER NOT NULL DEFAULT 0,
            show_on_studio INTEGER NOT NULL DEFAULT 0,
            studio_role TEXT NOT NULL DEFAULT '',
            studio_bio TEXT NOT NULL DEFAULT '',
            studio_photo TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            created_by TEXT NOT NULL DEFAULT 'sistem',
            approved_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
            code TEXT PRIMARY KEY,
            data_json TEXT NOT NULL,
            updated_by TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS project_data (
            project_code TEXT NOT NULL,
            kind TEXT NOT NULL,
            data_json TEXT NOT NULL,
            updated_by TEXT,
            updated_at TEXT NOT NULL,
            PRIMARY KEY(project_code, kind)
        );

        CREATE TABLE IF NOT EXISTS library_data (
            lib_key TEXT PRIMARY KEY,
            data_json TEXT NOT NULL,
            updated_by TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS docs (
            id TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            project_code TEXT NOT NULL,
            doc_type TEXT NOT NULL,
            status TEXT NOT NULL,
            data_json TEXT NOT NULL,
            created_by TEXT,
            updated_by TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_docs_proj_type ON docs(project_code, doc_type, status);

        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            target_user TEXT NOT NULL DEFAULT '*',
            title TEXT NOT NULL,
            body TEXT NOT NULL DEFAULT '',
            link TEXT NOT NULL DEFAULT '',
            read_by_json TEXT NOT NULL DEFAULT '[]',
            meta_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_notif_target ON notifications(target_user, created_at);

        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            target TEXT NOT NULL DEFAULT '',
            detail_json TEXT NOT NULL DEFAULT '{}',
            ip TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS files (
            id TEXT PRIMARY KEY,
            scope TEXT NOT NULL,
            project_code TEXT NOT NULL DEFAULT '',
            orig_name TEXT NOT NULL,
            mime TEXT NOT NULL,
            size INTEGER NOT NULL,
            width INTEGER NOT NULL DEFAULT 0,
            height INTEGER NOT NULL DEFAULT 0,
            rel_path TEXT NOT NULL,
            uploaded_by TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS cms_items (
            kind TEXT NOT NULL,
            id TEXT NOT NULL,
            slug TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'tayang',
            data_json TEXT NOT NULL,
            updated_by TEXT,
            updated_at TEXT NOT NULL,
            PRIMARY KEY(kind, id)
        );

        CREATE TABLE IF NOT EXISTS cms_settings (
            kind TEXT PRIMARY KEY,
            data_json TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            updated_by TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS leads (
            id TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            lang TEXT NOT NULL DEFAULT 'id',
            nama TEXT NOT NULL,
            kontak TEXT NOT NULL,
            kota TEXT NOT NULL DEFAULT '',
            layanan TEXT NOT NULL DEFAULT '',
            luas TEXT NOT NULL DEFAULT '',
            anggaran TEXT NOT NULL DEFAULT '',
            jadwal TEXT NOT NULL DEFAULT '',
            deskripsi TEXT NOT NULL DEFAULT '',
            utm_source TEXT NOT NULL DEFAULT '',
            utm_medium TEXT NOT NULL DEFAULT '',
            utm_campaign TEXT NOT NULL DEFAULT '',
            referrer TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Baru',
            doc_id TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS rate_limits (
            key_hash TEXT PRIMARY KEY,
            count INTEGER NOT NULL DEFAULT 0,
            reset_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_memories (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            scope TEXT NOT NULL DEFAULT 'all',
            source_type TEXT NOT NULL DEFAULT 'text',
            filename TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            updated_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
    ");
    // Lampiran dokumen global: simpan jenis/ID dokumen agar unduhan bisa dicek per jenis (GAJI, KAR, JU …).
    $fileCols = array_column($db->query('PRAGMA table_info(files)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('doc_type', $fileCols, true)) {
        $db->exec("ALTER TABLE files ADD COLUMN doc_type TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('doc_id', $fileCols, true)) {
        $db->exec("ALTER TABLE files ADD COLUMN doc_id TEXT NOT NULL DEFAULT ''");
    }
    // Preferensi urutan menu sidebar per pengguna (drag & move)
    $userCols = array_column($db->query('PRAGMA table_info(users)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('nav_order_json', $userCols, true)) {
        $db->exec("ALTER TABLE users ADD COLUMN nav_order_json TEXT NOT NULL DEFAULT '{}'");
    }
    // Keamanan akun: 2FA TOTP (rahasia terenkripsi), kode cadangan (hash), anti-replay, versi sesi
    $secCols = [
        'totp_secret'        => "TEXT NOT NULL DEFAULT ''",
        'totp_enabled'       => 'INTEGER NOT NULL DEFAULT 0',
        'totp_recovery_json' => "TEXT NOT NULL DEFAULT '[]'",
        'totp_last_step'     => 'INTEGER NOT NULL DEFAULT 0',
        'session_ver'        => 'INTEGER NOT NULL DEFAULT 1',
        'divisions_json'     => "TEXT NOT NULL DEFAULT '[]'",
        'phone'              => "TEXT NOT NULL DEFAULT ''",
        'email'              => "TEXT NOT NULL DEFAULT ''",
        'address'            => "TEXT NOT NULL DEFAULT ''",
        'join_date'          => "TEXT NOT NULL DEFAULT ''",
        'emp_status'         => "TEXT NOT NULL DEFAULT 'Tetap'",
    ];
    foreach ($secCols as $col => $def) {
        if (!in_array($col, $userCols, true)) {
            $db->exec("ALTER TABLE users ADD COLUMN {$col} {$def}");
        }
    }
    // Kolom email wajib & retensi hapus 7 hari pada leads (migrasi aditif tanpa menghapus data lama)
    $leadCols = array_column($db->query('PRAGMA table_info(leads)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('email', $leadCols, true)) {
        $db->exec("ALTER TABLE leads ADD COLUMN email TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('deleted_at', $leadCols, true)) {
        $db->exec("ALTER TABLE leads ADD COLUMN deleted_at TEXT NOT NULL DEFAULT ''");
    }
    $db->exec("
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_by TEXT NOT NULL DEFAULT 'sistem',
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS roles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            base_level INTEGER NOT NULL DEFAULT 2,
            is_system INTEGER NOT NULL DEFAULT 0,
            description TEXT NOT NULL DEFAULT '',
            authorities_json TEXT NOT NULL DEFAULT '[]',
            valid_from TEXT NOT NULL DEFAULT '',
            valid_until TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT 'sistem',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS master_proposals (
            id TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            kind TEXT NOT NULL,
            data_json TEXT NOT NULL,
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL,
            reviewed_by TEXT,
            reviewed_at TEXT,
            note TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_mprop_status ON master_proposals(status, created_at);
        CREATE TABLE IF NOT EXISTS login_locks (
            ukey TEXT PRIMARY KEY,
            fails INTEGER NOT NULL DEFAULT 0,
            window_start INTEGER NOT NULL DEFAULT 0,
            locked_until INTEGER NOT NULL DEFAULT 0,
            lock_count INTEGER NOT NULL DEFAULT 0,
            last_lock INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS trusted_devices (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            token_hash TEXT NOT NULL,
            label TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            last_used INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_trusted_user ON trusted_devices(username);
    ");
}

/**
 * Migrasi sekali jalan (ditandai di tabel settings): akun yang kata sandinya masih sama dengan
 * nama penggunanya (pola sandi awal/seed) wajib ganti kata sandi saat masuk berikutnya.
 */
function da_migrate_security(PDO $db): void {
    if (da_setting($db, 'mig_weak_pw_v1') !== null) {
        return;
    }
    $rows = $db->query('SELECT username, pass_hash, must_change_pass FROM users')->fetchAll();
    $flag = $db->prepare('UPDATE users SET must_change_pass = 1 WHERE username = ?');
    $n = 0;
    foreach ($rows as $r) {
        if ((int)$r['must_change_pass'] === 1) {
            continue;
        }
        $u = (string)$r['username'];
        $h = (string)$r['pass_hash'];
        if (password_verify($u, $h) || password_verify(strtolower($u), $h)) {
            $flag->execute([$u]);
            $n++;
        }
    }
    da_setting_set($db, 'mig_weak_pw_v1', gmdate('c') . ' · ' . $n . ' akun');
}

function da_seed_defaults(PDO $db): void {
    $now = da_now();

    // 1. Seed akun CEO awal bila tabel users masih kosong
    $userCnt = (int)$db->query('SELECT COUNT(*) FROM users')->fetchColumn();
    if ($userCnt === 0) {
        $ins = $db->prepare('
            INSERT INTO users (
                username, name, pass_hash, tier, division, projects_json,
                approved, active, must_change_pass, show_on_studio,
                studio_role, studio_bio, studio_photo, status, created_by, approved_by,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $seeds = [
            [
                'Bonaventura', 'Bonaventura', da_hash_password('Bonaventura'), 'CEO', '', '["*"]',
                1, 1, 1, 1,
                'Head of Design & Research',
                'Kami memimpin arah desain, riset ruang, dan pengembangan konsep arsitektur dari sketsa awal sampai gambar kerja.',
                '', 'active', 'sistem', 'sistem', $now, $now,
            ],
            [
                'RadyaAdyatma', 'Radya Adyatma', da_hash_password('RadyaAdyatma'), 'CEO', '', '["*"]',
                1, 1, 1, 1,
                'Head of Construction & Business',
                'Kami mengawal perhitungan biaya, jadwal lapangan, pengadaan, dan mutu pelaksanaan sampai serah terima kunci.',
                '', 'active', 'sistem', 'sistem', $now, $now,
            ],
        ];
        foreach ($seeds as $s) {
            $ins->execute($s);
        }
    }

    // 2. Tidak ada proyek bawaan (rilis v1.0 dimulai dengan data kosong).

    // 3. Seed CMS items dari assets/data/*.js jika masih kosong
    $siteRoot = realpath(__DIR__ . '/../..');
    if ($siteRoot === false) {
        return;
    }

    $cmsConfigs = [
        'portofolio' => ['file' => $siteRoot . '/assets/data/portfolio.js', 'var' => 'DA_PORTFOLIO'],
        'tim'        => ['file' => $siteRoot . '/assets/data/team.js',      'var' => 'DA_TEAM'],
        'jurnal'     => ['file' => $siteRoot . '/assets/data/jurnal.js',    'var' => 'DA_JURNAL'],
    ];

    $insIgnore = da_sql_insert_ignore($db);
    $insCms = $db->prepare("
        {$insIgnore} cms_items (kind, id, slug, sort_order, status, data_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $insSet = $db->prepare("
        {$insIgnore} cms_settings (kind, data_json, version, updated_by, updated_at)
        VALUES (?, ?, 1, ?, ?)
    ");

    foreach ($cmsConfigs as $kind => $cfg) {
        $stCnt = $db->prepare('SELECT COUNT(*) FROM cms_items WHERE kind = ?');
        $stCnt->execute([$kind]);
        $existing = (int)$stCnt->fetchColumn();
        $rawJs = is_file($cfg['file']) ? @file_get_contents($cfg['file']) : false;

        if ($existing === 0 && is_string($rawJs)) {
            $items = da_extract_js_json($rawJs, $cfg['var']);
            if (is_array($items)) {
                foreach ($items as $idx => $it) {
                    if (!is_array($it) || empty($it['id'])) {
                        continue;
                    }
                    $id = (string)$it['id'];
                    $slug = (string)($it['slug'] ?? '');
                    $order = isset($it['order']) && is_numeric($it['order']) ? (int)$it['order'] : ($idx + 1);
                    $status = (string)($it['status'] ?? 'draf');
                    $updated = (string)($it['updated'] ?? $now);
                    $insCms->execute([
                        $kind,
                        $id,
                        $slug,
                        $order,
                        $status,
                        json_encode($it, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                        'sistem',
                        $updated,
                    ]);
                }
            }
        }

        $settingsData = [];
        if ($kind === 'jurnal' && is_string($rawJs)) {
            $parsedSet = da_extract_js_json($rawJs, 'DA_JURNAL_SETTINGS');
            if (is_array($parsedSet)) {
                $settingsData = $parsedSet;
            }
        }
        $insSet->execute([
            $kind,
            json_encode($settingsData ?: new stdClass(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'sistem',
            $now,
        ]);
    }
}

/** Jalankan inisialisasi skema, seed bawaan, migrasi keamanan, dan cek kunci (dipakai sekali per versi skema / CLI). */
function da_db_init_schema(PDO $pdo, bool $runAfterDeploy = true): void {
    da_ensure_schema($pdo);
    da_seed_defaults($pdo);
    da_migrate_security($pdo);
    if (function_exists('da_key_check_db')) {
        da_key_check_db($pdo);
    }
    if ($runAfterDeploy) {
        da_after_deploy($pdo);
    }
}

function da_db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    // Data permanen di luar public_html (tahan deploy ulang) — lihat paths.php.
    require_once __DIR__ . '/paths.php';
    $dataDir = da_data_dir();
    $cfg = da_db_config();
    $driver = $cfg['driver'];

    if ($driver === 'mysql') {
        $pdo = da_db_connect_mysql($cfg);
        $dbTag = substr(hash('sha256', ($cfg['host'] ?? '') . '|' . ($cfg['database'] ?? '') . '|' . ($cfg['dsn'] ?? '')), 0, 12);
    } else {
        da_migrate_legacy_data();
        da_deny_htaccess($dataDir);
        $dbPath = $dataDir . '/portal.sqlite';
        $pdo = new PDO('sqlite:' . $dbPath, null, null, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        $pdo->exec('PRAGMA journal_mode=WAL;');
        $pdo->exec('PRAGMA synchronous=NORMAL;');
        $pdo->exec('PRAGMA foreign_keys=ON;');
        $pdo->exec('PRAGMA busy_timeout=15000;');
        $pdo->exec('PRAGMA cache_size=-16000;');
        $dbTag = substr(hash('sha256', $dbPath), 0, 12);
    }

    // Fast-path: hindari menjalankan DDL / PRAGMA / seed pada setiap HTTP request (krusial untuk ≥30 input bersamaan).
    $deploySig = (string)@filemtime(__FILE__) . ':' . (string)@filemtime(da_site_root() . '/index.html') . ':' . (string)DA_SCHEMA_VER;
    $marker = $dataDir . '/.ready_' . $driver . '_' . $dbTag . '.sig';
    $needInit = !is_file($marker) || trim((string)@file_get_contents($marker)) !== $deploySig;

    if ($needInit) {
        $lock = @fopen($dataDir . '/schema_init.lock', 'c');
        if ($lock && flock($lock, LOCK_EX)) {
            try {
                if (!is_file($marker) || trim((string)@file_get_contents($marker)) !== $deploySig) {
                    da_deny_htaccess($dataDir);
                    da_db_init_schema($pdo, true);
                    @file_put_contents($marker, $deploySig, LOCK_EX);
                }
            } finally {
                flock($lock, LOCK_UN);
                fclose($lock);
            }
        } else {
            da_db_init_schema($pdo, true);
        }
    }

    return $pdo;
}

function da_safe_url(?string $u): bool {
    if ($u === null || $u === '') {
        return true;
    }
    return preg_match('/^https?:\/\/[^\s"\'<>]+$/i', $u) === 1;
}

function da_safe_img_url(?string $u): bool {
    if ($u === null || $u === '') {
        return true;
    }
    if (preg_match('/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/', $u) === 1) {
        return true;
    }
    if (preg_match('/^https?:\/\/[^\s"\'<>]+$/i', $u) === 1) {
        return true;
    }
    if (preg_match('/^\/(?!\/)[^\s"\'<>]*$/', $u) === 1) {
        return true;
    }
    return false;
}

function da_all_users(PDO $db, array $actor): array {
    $level = da_tier_level((string)($actor['tier'] ?? ''));
    if ($level >= 4) {
        $rows = $db->query('SELECT * FROM users ORDER BY created_at ASC, username ASC')->fetchAll();
    } else {
        $rows = $db->query('SELECT * FROM users WHERE approved = 1 AND active = 1 ORDER BY created_at ASC, username ASC')->fetchAll();
    }
    $teamPhotoMap = [];
    try {
        foreach ($db->query("SELECT id, data_json FROM cms_items WHERE kind = 'tim'")->fetchAll() as $tr) {
            $d = json_decode((string)$tr['data_json'], true);
            if (!is_array($d)) {
                continue;
            }
            $ph = trim((string)($d['photo'] ?? ''));
            if ($ph === '') {
                continue;
            }
            $acc = strtolower(trim((string)($d['accountUsername'] ?? '')));
            $tid = strtolower((string)$tr['id']);
            if ($acc !== '') {
                $teamPhotoMap[$acc] = $ph;
            }
            if ($tid === 'tim-1') {
                $teamPhotoMap['bonaventura'] = $teamPhotoMap['bonaventura'] ?? $ph;
            } elseif ($tid === 'tim-2') {
                $teamPhotoMap['radyaadyatma'] = $teamPhotoMap['radyaadyatma'] ?? $ph;
            } elseif (str_starts_with($tid, 'emp-')) {
                $k = substr($tid, 4);
                $teamPhotoMap[$k] = $teamPhotoMap[$k] ?? $ph;
            }
        }
    } catch (Throwable $e) {
    }
    return array_map(static function (array $r) use ($teamPhotoMap): array {
        $pub = da_user_public($r);
        $unLow = strtolower((string)($r['username'] ?? ''));
        if ($pub['studioPhoto'] === '' && isset($teamPhotoMap[$unLow])) {
            $pub['studioPhoto'] = $teamPhotoMap[$unLow];
        }
        return $pub;
    }, $rows);
}

function da_cms_order_num(array $it): int {
    $n = isset($it['order']) && is_numeric($it['order']) ? (int)$it['order'] : 0;
    return $n > 0 ? $n : 9999;
}

function da_write_cms_js(PDO $db, string $kind, string $actor = 'sistem'): array {
    $map = [
        'portofolio' => ['assets/data/portfolio.js', 'DA_PORTFOLIO'],
        'jurnal'     => ['assets/data/jurnal.js',    'DA_JURNAL'],
        'tim'        => ['assets/data/team.js',      'DA_TEAM'],
    ];
    if (!isset($map[$kind])) {
        throw new InvalidArgumentException('Jenis CMS tidak dikenal: ' . $kind);
    }
    [$targetRel, $seedVar] = $map[$kind];
    $siteRoot = realpath(__DIR__ . '/../..');
    if ($siteRoot === false) {
        throw new RuntimeException('Folder akar situs tidak ditemukan.');
    }
    $targetPath = $siteRoot . DIRECTORY_SEPARATOR . $targetRel;

    $st = $db->prepare("SELECT data_json FROM cms_items WHERE kind = ? AND status = 'tayang'");
    $st->execute([$kind]);
    $rows = $st->fetchAll();

    $publicItems = [];
    foreach ($rows as $row) {
        $it = json_decode((string)$row['data_json'], true);
        if (!is_array($it) || empty($it['id'])) {
            continue;
        }
        if (($it['status'] ?? '') !== 'tayang') {
            continue;
        }
        unset($it['_seed']);
        $publicItems[] = $it;
    }

    if ($kind === 'portofolio') {
        usort($publicItems, static function (array $a, array $b): int {
            $fa = !empty($a['featured']) ? 0 : 1;
            $fb = !empty($b['featured']) ? 0 : 1;
            if ($fa !== $fb) {
                return $fa <=> $fb;
            }
            $oa = da_cms_order_num($a);
            $ob = da_cms_order_num($b);
            if ($oa !== $ob) {
                return $oa <=> $ob;
            }
            return strcmp((string)($b['publishedAt'] ?? $b['updated'] ?? ''), (string)($a['publishedAt'] ?? $a['updated'] ?? ''));
        });
    } elseif ($kind === 'tim') {
        usort($publicItems, static function (array $a, array $b): int {
            $oa = da_cms_order_num($a);
            $ob = da_cms_order_num($b);
            if ($oa !== $ob) {
                return $oa <=> $ob;
            }
            return strcmp((string)($a['name'] ?? ''), (string)($b['name'] ?? ''));
        });
    } else {
        usort($publicItems, static function (array $a, array $b): int {
            return strcmp((string)($b['publishedAt'] ?? $b['updated'] ?? ''), (string)($a['publishedAt'] ?? $a['updated'] ?? ''));
        });
    }

    $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_PRETTY_PRINT;
    $json = json_encode(array_values($publicItems), $flags);
    if ($json === false) {
        throw new RuntimeException('Gagal menyusun berkas JS untuk ' . $kind);
    }

    $safeActor = preg_replace('/[^A-Za-z0-9._ -]/', '', $actor);
    $date = gmdate('Y-m-d H:i') . ' UTC';
    $headerComment = "/* do/ing architecture — data {$kind}, disinkronkan langsung dari portal oleh {$safeActor} ({$date}). */\n";
    $out = $headerComment . "window.{$seedVar} = " . $json . ";\n";

    if ($kind === 'jurnal') {
        $sSt = $db->prepare('SELECT data_json FROM cms_settings WHERE kind = ?');
        $sSt->execute(['jurnal']);
        $sRaw = $sSt->fetchColumn();
        $settings = is_string($sRaw) ? json_decode($sRaw, true) : null;
        if (!is_array($settings) || empty($settings)) {
            $settings = new stdClass();
        }
        $out .= 'window.DA_JURNAL_SETTINGS = ' . json_encode($settings, $flags) . ";\n";
    }

    $dir = dirname($targetPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $tmp = $targetPath . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $out, LOCK_EX) === false || !@rename($tmp, $targetPath)) {
        @unlink($tmp);
        throw new RuntimeException('Gagal menulis ke ' . $targetRel);
    }
    if (function_exists('da_mirror_public_file')) {
        da_mirror_public_file($targetPath);
    }

    return [
        'file'  => $targetRel,
        'count' => count($publicItems),
        'items' => $publicItems,
    ];
}

function da_bump_cms_version(PDO $db, string $kind, string $actor): int {
    $now = da_now();
    $st = $db->prepare('SELECT version FROM cms_settings WHERE kind = ?');
    $st->execute([$kind]);
    $ver = $st->fetchColumn();
    if ($ver === false) {
        $db->prepare('INSERT INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES (?, ?, 1, ?, ?)')
           ->execute([$kind, '{}', $actor, $now]);
        return 1;
    }
    $next = (int)$ver + 1;
    $db->prepare('UPDATE cms_settings SET version = ?, updated_by = ?, updated_at = ? WHERE kind = ?')
       ->execute([$next, $actor, $now, $kind]);
    return $next;
}

function da_sync_user_to_studio(PDO $db, array $userRow, string $actor, ?bool $forceShow = null): void {
    $username = (string)$userRow['username'];
    $unLower = strtolower($username);
    $show = $forceShow ?? ((int)($userRow['show_on_studio'] ?? 0) === 1 && (int)($userRow['active'] ?? 0) === 1 && (int)($userRow['approved'] ?? 0) === 1);
    $now = da_now();

    $rows = $db->query("SELECT id, sort_order, data_json FROM cms_items WHERE kind = 'tim'")->fetchAll();
    $matchId = null;
    $item = null;
    $maxOrder = 2;

    foreach ($rows as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (!is_array($d)) {
            continue;
        }
        $ord = da_cms_order_num($d);
        if ($ord < 9999 && $ord > $maxOrder) {
            $maxOrder = $ord;
        }
        $acc = strtolower((string)($d['accountUsername'] ?? ''));
        if ($r['id'] === 'emp-' . $unLower || $r['id'] === 'tim-acc-' . $unLower || ($acc !== '' && $acc === $unLower)) {
            $matchId = (string)$r['id'];
            $item = $d;
            break;
        }
    }

    $studioRole = trim((string)($userRow['studio_role'] ?? ''));
    $studioBio = trim((string)($userRow['studio_bio'] ?? ''));
    $studioPhoto = trim((string)($userRow['studio_photo'] ?? ''));
    $defaultRole = (string)$userRow['tier'] . ((string)$userRow['division'] !== '' ? ' · ' . (string)$userRow['division'] : '');

    if ($item === null) {
        if (!$show && $studioPhoto === '') {
            return;
        }
        $matchId = $unLower === 'bonaventura' ? 'tim-1' : ($unLower === 'radyaadyatma' ? 'tim-2' : 'emp-' . $unLower);
        $order = $unLower === 'bonaventura' ? 1 : ($unLower === 'radyaadyatma' ? 2 : $maxOrder + 1);
        $item = [
            'id'              => $matchId,
            'accountUsername' => $username,
            'order'           => $order,
            'status'          => $show ? 'tayang' : 'draf',
            'name'            => (string)$userRow['name'] ?: $username,
            'role'            => $studioRole !== '' ? $studioRole : $defaultRole,
            'roleEn'          => $studioRole !== '' ? $studioRole : $defaultRole,
            'photo'           => da_safe_img_url($studioPhoto) ? $studioPhoto : '',
            'bio'             => $studioBio,
            'bioEn'           => $studioBio,
            'education'       => '',
            'experience'      => '',
            'specialties'     => '',
            'resume'          => '',
            'resumeEn'        => '',
            'updated'         => $now,
        ];
    } else {
        $item['accountUsername'] = $username;
        $item['status'] = $show ? 'tayang' : 'draf';
        $item['name'] = (string)$userRow['name'] ?: ($item['name'] ?? $username);
        if ($studioRole !== '') {
            $item['role'] = $studioRole;
            if (empty($item['roleEn'])) {
                $item['roleEn'] = $studioRole;
            }
        } elseif (empty($item['role'])) {
            $item['role'] = $defaultRole;
            $item['roleEn'] = $defaultRole;
        }
        if ($studioBio !== '') {
            $item['bio'] = $studioBio;
            if (empty($item['bioEn'])) {
                $item['bioEn'] = $studioBio;
            }
        }
        // Sinkron dua arah: jika studio_photo diisi atau dikosongkan dari Daftar Pengguna, perbarui foto di Tim Studio
        if ($studioPhoto === '' || da_safe_img_url($studioPhoto)) {
            $item['photo'] = $studioPhoto;
        }
        $item['updated'] = $now;
    }

    $db->prepare('
        REPLACE INTO cms_items (kind, id, slug, sort_order, status, data_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        'tim',
        $matchId,
        '',
        da_cms_order_num($item),
        (string)$item['status'],
        json_encode($item, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $actor,
        $now,
    ]);

    da_bump_cms_version($db, 'tim', $actor);
    da_write_cms_js($db, 'tim', $actor);
}

/** Sinkron balik dari Tim Studio (D10) ke tabel users (D11 Daftar Pengguna): foto, jabatan, bio, & status tayang. */
function da_sync_studio_to_user(PDO $db, array $item, string $now): void {
    $acc = trim((string)($item['accountUsername'] ?? ''));
    $tid = strtolower(trim((string)($item['id'] ?? '')));
    if ($acc === '') {
        if ($tid === 'tim-1') {
            $acc = 'Bonaventura';
        } elseif ($tid === 'tim-2') {
            $acc = 'RadyaAdyatma';
        } elseif (str_starts_with($tid, 'emp-')) {
            $acc = substr($tid, 4);
        }
    }
    if ($acc === '') {
        return;
    }
    $st = $db->prepare('SELECT username, studio_role, studio_bio, studio_photo FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1');
    $st->execute([$acc]);
    $u = $st->fetch();
    if (!$u) {
        return;
    }
    $show = ((string)($item['status'] ?? '') === 'tayang') ? 1 : 0;
    $photo = trim((string)($item['photo'] ?? ''));
    if ($photo !== '' && !da_safe_img_url($photo)) {
        $photo = (string)($u['studio_photo'] ?? '');
    }
    $role = trim((string)($item['role'] ?? ''));
    $bio = trim((string)($item['bio'] ?? ''));
    $db->prepare('UPDATE users SET show_on_studio = ?, studio_photo = ?, studio_role = ?, studio_bio = ?, updated_at = ? WHERE username = ?')
       ->execute([
           $show,
           $photo,
           $role !== '' ? $role : (string)($u['studio_role'] ?? ''),
           $bio !== '' ? $bio : (string)($u['studio_bio'] ?? ''),
           $now,
           (string)$u['username'],
       ]);
}

function da_remove_user_from_studio(PDO $db, string $username, string $actor): void {
    $unLower = strtolower($username);
    $empId = 'emp-' . $unLower;
    $legacyId = 'tim-acc-' . $unLower;

    $st = $db->prepare("DELETE FROM cms_items WHERE kind = 'tim' AND id IN (?, ?)");
    $st->execute([$empId, $legacyId]);
    if ($st->rowCount() > 0) {
        da_bump_cms_version($db, 'tim', $actor);
        da_write_cms_js($db, 'tim', $actor);
    }
}

/* ---------------- Peta dek per jenis dokumen & divisi ---------------- */

function da_doc_deck(string $docType): string {
    return match ($docType) {
        'VND' => 'D1',
        'LEAD', 'PNW' => 'D2',
        'KTR', 'RAB', 'RAP', 'RPL', 'AHSP', 'DHSP', 'JDW', 'RPB', 'LPB', 'DOK', 'BTL', 'SPK', 'GBR', 'MAR', 'RFI', 'HP', 'EOT' => 'D3',
        'LH', 'ABS', 'LM', 'LB', 'OPN', 'MR', 'LPI', 'K3', 'NCR', 'CCO', 'BA' => 'D4',
        'RFQ', 'PO', 'PNR', 'STK' => 'D5',
        'INV', 'BYR', 'BYT', 'PJK', 'CC', 'BIL', 'KAS', 'JU', 'COA', 'LKSET' => 'D6',
        'KRY', 'UPH', 'MDR', 'KSB', 'LBR', 'KAR', 'ABK', 'CUTI', 'GAJI', 'PKJ' => 'D7',
        'SRT', 'LGL', 'MOM', 'IZN', 'SRP', 'LGP', 'ASET', 'KNP' => 'D8',
        'PL', 'GRS' => 'D9',
        'ART' => 'D10',
        default => 'D0',
    };
}

/* ---------------- Peran & Wewenang Dinamis (RBAC + Rentang Tanggal) ---------------- */

function da_authority_catalog(): array {
    return [
        [
            'group' => 'Proyek & Operasi Lapangan',
            'items' => [
                ['key' => 'proj_view',     'label' => 'Daftar Proyek & Ruang Kerja (D1)',      'desc' => 'Melihat dan mengelola daftar proyek, info klien, serta jadwal induk.'],
                ['key' => 'design_rab',    'label' => 'Desain, RAB, RAP & Kurva S (D3)',       'desc' => 'Mengelola gambar kerja, RAB/RAP, AHSP, DHSP, dan Kurva S.'],
                ['key' => 'field_ops',     'label' => 'Progres, Harian, Opname & Mutu (D4)',   'desc' => 'Mencatat progres harian/mingguan, opname, K3, dan inspeksi mutu.'],
                ['key' => 'procurement',   'label' => 'Pengadaan, PO & Material (D5)',         'desc' => 'Breakdown material, pesanan pembelian (PO), MAR, dan vendor.'],
                ['key' => 'handover_docs', 'label' => 'Legal, Izin PBG & Serah Terima (D8/D9)','desc' => 'Mengelola perizinan PBG, dokumen BAST, retensi, dan garansi.'],
            ],
        ],
        [
            'group' => 'Komersial & Klien',
            'items' => [
                ['key' => 'crm_leads',     'label' => 'CRM, Lead Website & Penawaran (D2)',    'desc' => 'Kelola pipeline calon klien, lead masuk, dan surat penawaran.'],
                ['key' => 'client_portal', 'label' => 'Portal Klien & Tautan Pantau',          'desc' => 'Membuat dan mengatur tautan pantau progres untuk klien.'],
            ],
        ],
        [
            'group' => 'Keuangan & Penggajian',
            'items' => [
                ['key' => 'finance_cash',   'label' => 'Kas Proyek, Termin & Tagihan (D6)',    'desc' => 'Mengelola tagihan termin, pengeluaran proyek, dan arus kas.'],
                ['key' => 'finance_ledger', 'label' => 'Pembukuan & Laporan Keuangan (JU/COA)','desc' => 'Jurnal umum, daftar akun (COA), Neraca, dan Laba Rugi.'],
                ['key' => 'payroll_view',   'label' => 'Penggajian & Data Sensitif HR (D7)',   'desc' => 'Akses slip gaji, tunjangan, NPWP, BPJS, dan rekening tim.'],
            ],
        ],
        [
            'group' => 'Konten Publik & AI',
            'items' => [
                ['key' => 'cms_portfolio',  'label' => 'Portofolio, Jurnal & Tim Publik (D10)','desc' => 'Menambah/sunting portofolio proyek, artikel jurnal, dan profil tim.'],
                ['key' => 'cms_web',        'label' => 'CMS Konten Web, SEO & Company Profile','desc' => 'Ubah teks/foto situs publik, SEO global, dan unggah PDF profil.'],
                ['key' => 'ai_config',      'label' => 'Pengaturan AI Gemini & Memori Bisnis', 'desc' => 'Mengatur model AI, chat publik Tanya Kami, dan memori pengetahuan.'],
            ],
        ],
        [
            'group' => 'Persetujuan (Approval)',
            'items' => [
                ['key' => 'approve_docs',    'label' => 'Periksa & Setujui Dokumen Proyek',    'desc' => 'Wewenang memeriksa, menyetujui, atau mengembalikan dokumen kerja.'],
                ['key' => 'approve_finance', 'label' => 'Otorisasi Pembayaran & Pengeluaran',  'desc' => 'Menyetujui status Dibayar dan pengeluaran keuangan proyek.'],
            ],
        ],
        [
            'group' => 'Tata Kelola & Sistem',
            'items' => [
                ['key' => 'user_manage',     'label' => 'Kelola Akun, Peran & Persetujuan (D11)', 'desc' => 'Tambah/ubah akun, setujui pengajuan, dan atur peran/wewenang.'],
                ['key' => 'brand_config',    'label' => 'Identitas Brand & Kop Laporan PDF',      'desc' => 'Mengganti logo kop laporan dan nama brand pada dokumen PDF.'],
                ['key' => 'security_backup', 'label' => 'Keamanan 2FA, Cadangan & Log Audit',     'desc' => 'Kebijakan 2FA, cadangan/pulihkan data, dan peninjauan log audit.'],
            ],
        ],
    ];
}

function da_authority_keys(): array {
    $keys = [];
    foreach (da_authority_catalog() as $g) {
        foreach ($g['items'] as $it) {
            $keys[] = $it['key'];
        }
    }
    return $keys;
}

function da_default_roles(): array {
    $all = da_authority_keys();
    return [
        [
            'id'          => 'ceo',
            'name'        => 'CEO',
            'base_level'  => 5,
            'is_system'   => 1,
            'description' => 'Wewenang penuh atas seluruh proyek, keuangan, konten publik, akun, dan keamanan sistem.',
            'authorities' => $all,
        ],
        [
            'id'          => 'head',
            'name'        => 'Head',
            'base_level'  => 4,
            'is_system'   => 1,
            'description' => 'Kepala divisi: memimpin proyek divisinya, memeriksa/menyetujui dokumen, dan mengajukan akun tim.',
            'authorities' => [
                'proj_view', 'design_rab', 'field_ops', 'procurement', 'handover_docs',
                'crm_leads', 'client_portal', 'finance_cash', 'payroll_view',
                'cms_portfolio', 'cms_web', 'approve_docs', 'user_manage', 'brand_config',
            ],
        ],
        [
            'id'          => 'team_leader',
            'name'        => 'Team Leader',
            'base_level'  => 3,
            'is_system'   => 1,
            'description' => 'Pemimpin tim / PM / Site Manager: eksekusi desain, RAB, jadwal lapangan, pengadaan, dan portal klien.',
            'authorities' => [
                'proj_view', 'design_rab', 'field_ops', 'procurement', 'handover_docs',
                'crm_leads', 'client_portal', 'cms_portfolio', 'approve_docs',
            ],
        ],
        [
            'id'          => 'staff',
            'name'        => 'Staff',
            'base_level'  => 2,
            'is_system'   => 1,
            'description' => 'Pelaksana divisi: input data proyek, laporan harian, dan konten sesuai penugasan proyek.',
            'authorities' => [
                'proj_view', 'design_rab', 'field_ops', 'procurement', 'cms_portfolio',
            ],
        ],
    ];
}

function da_roles_ensure_seeded(PDO $db): void {
    static $seeded = false;
    if ($seeded) {
        return;
    }
    $seeded = true;
    try {
        $cnt = (int)$db->query('SELECT COUNT(*) FROM roles')->fetchColumn();
        if ($cnt > 0) {
            return;
        }
        $now = da_now();
        $insIgnore = da_sql_insert_ignore($db);
        $st = $db->prepare("
            {$insIgnore} roles (id, name, base_level, is_system, description, authorities_json, valid_from, valid_until, updated_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, '', '', 'sistem', ?, ?)
        ");
        foreach (da_default_roles() as $r) {
            $st->execute([
                $r['id'],
                $r['name'],
                $r['base_level'],
                $r['is_system'],
                $r['description'],
                json_encode($r['authorities'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $now,
                $now,
            ]);
        }
    } catch (Throwable $e) {
        // Jangan gagalkan bootstrap bila tabel belum siap
    }
}

function da_role_status(array $row): array {
    $today = gmdate('Y-m-d', time() + 7 * 3600); // WIB
    $from = trim((string)($row['valid_from'] ?? ''));
    $until = trim((string)($row['valid_until'] ?? ''));
    if (strtolower((string)($row['id'] ?? '')) === 'ceo') {
        return ['code' => 'active', 'ok' => true, 'message' => ''];
    }
    if ($from !== '' && $today < $from) {
        return ['code' => 'scheduled', 'ok' => false, 'message' => 'Peran "' . ($row['name'] ?? '') . '" baru mulai berlaku pada ' . $from . '. Hubungi CEO bila perlu diaktifkan lebih awal.'];
    }
    if ($until !== '' && $today > $until) {
        return ['code' => 'expired', 'ok' => false, 'message' => 'Masa berlaku peran "' . ($row['name'] ?? '') . '" telah berakhir pada ' . $until . '. Hubungi CEO untuk perpanjangan.'];
    }
    return ['code' => 'active', 'ok' => true, 'message' => ''];
}

function da_roles_all(PDO $db, bool $refresh = false): array {
    static $cache = null;
    if ($cache !== null && !$refresh) {
        return $cache;
    }
    da_roles_ensure_seeded($db);
    $counts = [];
    try {
        foreach ($db->query('SELECT LOWER(tier) AS t, COUNT(*) AS c FROM users GROUP BY LOWER(tier)')->fetchAll() as $u) {
            $counts[(string)$u['t']] = (int)$u['c'];
        }
    } catch (Throwable $e) {
    }
    $rows = $db->query('SELECT * FROM roles ORDER BY base_level DESC, is_system DESC, LOWER(name) ASC')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $auths = json_decode((string)($r['authorities_json'] ?? '[]'), true);
        if (!is_array($auths)) {
            $auths = [];
        }
        $st = da_role_status($r);
        $out[] = [
            'id'          => (string)$r['id'],
            'name'        => (string)$r['name'],
            'baseLevel'   => (int)$r['base_level'],
            'isSystem'    => (int)$r['is_system'] === 1,
            'description' => (string)($r['description'] ?? ''),
            'authorities' => array_values($auths),
            'validFrom'   => (string)($r['valid_from'] ?? ''),
            'validUntil'  => (string)($r['valid_until'] ?? ''),
            'status'      => $st['code'],
            'userCount'   => $counts[strtolower((string)$r['name'])] ?? 0,
            'updatedBy'   => (string)($r['updated_by'] ?? 'sistem'),
            'updatedAt'   => (string)($r['updated_at'] ?? ''),
        ];
    }
    $cache = $out;
    return $out;
}

function da_role_find(PDO $db, string $tierOrId): ?array {
    $q = strtolower(trim($tierOrId));
    if ($q === '') {
        return null;
    }
    foreach (da_roles_all($db) as $r) {
        if (strtolower($r['name']) === $q || strtolower($r['id']) === $q) {
            return $r;
        }
    }
    return null;
}

function da_role_find_level(string $tier): int {
    try {
        $r = da_role_find(da_db(), $tier);
        return $r ? (int)$r['baseLevel'] : 0;
    } catch (Throwable $e) {
        return 0;
    }
}

function da_role_validity_for_tier(PDO $db, string $tier): array {
    $r = da_role_find($db, $tier);
    if (!$r) {
        return ['code' => 'active', 'ok' => true, 'message' => ''];
    }
    return da_role_status([
        'id'          => $r['id'],
        'name'        => $r['name'],
        'valid_from'  => $r['validFrom'],
        'valid_until' => $r['validUntil'],
    ]);
}

function da_user_has_authority(array $u, string $authKey): bool {
    if (da_tier_level((string)($u['tier'] ?? '')) >= 5) {
        return true;
    }
    try {
        $r = da_role_find(da_db(), (string)($u['tier'] ?? ''));
        if ($r) {
            return in_array($authKey, $r['authorities'], true);
        }
    } catch (Throwable $e) {
    }
    return false;
}

function da_user_custom_authority(array $u, string $authKey): bool {
    if (da_tier_level((string)($u['tier'] ?? '')) >= 5) {
        return true;
    }
    try {
        $r = da_role_find(da_db(), (string)($u['tier'] ?? ''));
        if ($r && !$r['isSystem']) {
            return in_array($authKey, $r['authorities'], true);
        }
    } catch (Throwable $e) {
    }
    return false;
}

function da_user_can_deck(array $u, string $deck, string $docType = ''): bool {
    $lv = da_tier_level((string)($u['tier'] ?? ''));
    if ($lv >= 5) {
        return true;
    }
    if ($deck === 'D0') {
        return true;
    }
    // Cek checklist authorities hanya untuk peran kustom (non-sistem).
    // Peran bawaan (Head/Team Leader/Staff) wajib tunduk pada isolasi divisi agar Head lintas divisi tidak melampaui batas dek.
    $deckAuthMap = [
        'D1'  => ['proj_view'],
        'D2'  => ['crm_leads'],
        'D3'  => ['design_rab'],
        'D4'  => ['field_ops'],
        'D5'  => ['procurement'],
        'D6'  => ['finance_cash', 'finance_ledger'],
        'D7'  => ['payroll_view', 'field_ops'],
        'D8'  => ['handover_docs'],
        'D9'  => ['handover_docs', 'field_ops'],
        'D10' => ['cms_portfolio', 'cms_web', 'ai_config'],
        'D11' => ['user_manage', 'brand_config', 'security_backup'],
    ];
    try {
        $role = da_role_find(da_db(), (string)($u['tier'] ?? ''));
        if ($role && !$role['isSystem']) {
            $needed = $deckAuthMap[$deck] ?? [];
            foreach ($needed as $k) {
                if (in_array($k, $role['authorities'], true)) {
                    return true;
                }
            }
            return false;
        }
    } catch (Throwable $e) {
    }
    $divs = da_user_divisions($u);
    if (empty($divs)) {
        // Akun non-CEO tanpa divisi hanya melihat Dashboard sampai CEO mengisi divisinya.
        return $deck === 'D0';
    }
    $map = da_division_decks_map();
    $allowed = ['D0'];
    $hasFinance = false;
    foreach ($divs as $d) {
        if (strcasecmp($d, 'Finance') === 0) {
            $hasFinance = true;
        }
        $decksForDiv = $map[$d] ?? null;
        if ($decksForDiv === null) {
            foreach ($map as $mk => $mv) {
                if (strcasecmp($mk, $d) === 0) {
                    $decksForDiv = $mv;
                    break;
                }
            }
        }
        foreach (($decksForDiv ?? ['D0', 'D10']) as $dk) {
            $allowed[] = $dk;
        }
    }
    if ($lv >= 4) {
        $allowed[] = 'D11';
    }
    if (in_array($deck, array_values(array_unique($allowed)), true)) {
        return true;
    }
    // Finance juga terlibat memeriksa KTR / RAP / RAB
    if ($hasFinance && in_array($docType, ['KTR', 'RAB', 'RAP'], true)) {
        return true;
    }
    return false;
}

/* ---------------- Akses dokumen perusahaan (dipakai data.php & upload.php) ---------------- */

/** Field rahasia KAR: hanya untuk pengguna yang lolos da_user_can_payroll. */
const DA_KAR_SENSITIVE = ['gajiPokok', 'tunjangan', 'npwp', 'ptkp', 'bpjsTk', 'bpjsKes', 'bank', 'rekening', 'nik'];

/** Satu aturan penggajian: CEO, peran kustom berwewenang payroll_view, atau memiliki divisi HR / Finance. */
function da_user_can_payroll(array $u): bool {
    $lv = da_tier_level((string)($u['tier'] ?? ''));
    if ($lv >= 5 || da_user_custom_authority($u, 'payroll_view')) {
        return true;
    }
    foreach (da_user_divisions($u) as $d) {
        if (strcasecmp($d, 'HR') === 0 || strcasecmp($d, 'Finance') === 0) {
            return true;
        }
    }
    return false;
}

/** Pembukuan perusahaan (JU, COA, LKSET): CEO, peran kustom berwewenang finance_ledger, atau memiliki divisi Finance. */
function da_user_is_finance(array $u): bool {
    if (da_tier_level((string)($u['tier'] ?? '')) >= 5 || da_user_custom_authority($u, 'finance_ledger')) {
        return true;
    }
    foreach (da_user_divisions($u) as $d) {
        if (strcasecmp($d, 'Finance') === 0) {
            return true;
        }
    }
    return false;
}

/** Hak membuka/mengubah jenis dokumen (tanpa aturan penulis). GAJI dan buku besar memakai aturan khusus. */
function da_user_can_doc_type(array $u, string $type): bool {
    $type = strtoupper($type);
    if ($type === 'GAJI') {
        return da_user_can_payroll($u);
    }
    if (in_array($type, ['JU', 'COA', 'LKSET'], true)) {
        return da_user_is_finance($u);
    }
    return da_user_can_deck($u, da_doc_deck($type), $type);
}

/** Divisi karyawan pemohon cuti: KAR.divisi (cocok nama), atau divisi akun penulis. */
function da_cuti_division(array $doc): string {
    static $kar = null, $users = null;
    $db = da_db();
    if ($kar === null) {
        $kar = [];
        foreach ($db->query("SELECT data_json FROM docs WHERE project_code = '_global' AND doc_type = 'KAR'")->fetchAll() as $r) {
            $k = json_decode((string)$r['data_json'], true);
            $nm = strtolower(trim((string)($k['data']['nama'] ?? '')));
            if ($nm !== '' && !isset($kar[$nm])) {
                $kar[$nm] = trim((string)($k['data']['divisi'] ?? ''));
            }
        }
        $users = [];
        foreach ($db->query('SELECT username, division FROM users')->fetchAll() as $r) {
            $users[strtolower((string)$r['username'])] = trim((string)($r['division'] ?? ''));
        }
    }
    $nm = strtolower(trim((string)($doc['data']['karyawan'] ?? '')));
    if ($nm !== '' && ($kar[$nm] ?? '') !== '') {
        return $kar[$nm];
    }
    return $users[strtolower((string)($doc['author'] ?? ''))] ?? '';
}

/** Boleh memeriksa/menyetujui (dan melihat) cuti: CEO, divisi HR, atau Team Leader/Head sedivisi dengan pemohon. Tingkat minimum tetap dicek di da_doc_perms. */
function da_user_can_review_cuti(array $u, array $doc): bool {
    $lv = da_tier_level((string)($u['tier'] ?? ''));
    if ($lv >= 5) {
        return true;
    }
    $divs = da_user_divisions($u);
    foreach ($divs as $d) {
        if (strcasecmp($d, 'HR') === 0) {
            return true;
        }
    }
    if ($lv < 3 || empty($divs)) {
        return false;
    }
    $empDiv = da_cuti_division($doc);
    if ($empDiv === '') {
        return false;
    }
    foreach ($divs as $d) {
        if (strcasecmp($empDiv, $d) === 0) {
            return true;
        }
    }
    return false;
}

/** Boleh menerima dokumen global (_global)? Dipakai bootstrap dan unduhan lampiran. */
function da_user_can_see_global_doc(array $u, array $doc, string $rowType = '', string $createdBy = ''): bool {
    $type = strtoupper((string)($doc['type'] ?? $rowType));
    if (in_array($type, ['VND', 'LEAD', 'PNW', 'KRY'], true)) {
        return true;
    }
    $author = (string)($doc['author'] ?? $createdBy);
    if ($author !== '' && strcasecmp($author, (string)$u['username']) === 0) {
        return true;
    }
    if ($type === 'GAJI' || in_array($type, ['JU', 'COA', 'LKSET'], true)) {
        return da_user_can_doc_type($u, $type);
    }
    if ($type === 'CUTI') {
        return da_user_can_review_cuti($u, $doc);
    }
    // Laporan keuangan (D6) butuh aset tetap untuk penyusutan.
    if ($type === 'ASET' && da_user_can_deck($u, 'D6', $type)) {
        return true;
    }
    // KAR: semua pemegang dek D7 boleh melihat; field rahasia dibuang lewat da_doc_strip_sensitive.
    return da_user_can_deck($u, da_doc_deck($type), $type);
}

/** Buang field rahasia KAR untuk pengguna yang tidak lolos aturan penggajian. */
function da_doc_strip_sensitive(array $doc, array $u): array {
    if (strtoupper((string)($doc['type'] ?? '')) !== 'KAR' || da_user_can_payroll($u) || !is_array($doc['data'] ?? null)) {
        return $doc;
    }
    foreach (DA_KAR_SENSITIVE as $k) {
        unset($doc['data'][$k]);
    }
    return $doc;
}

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
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Pragma: no-cache');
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
    return match ($t) {
        'ceo', 'direktur', 'director' => 5,
        'head', 'kepala divisi' => 4,
        'team leader', 'pm', 'project manager', 'site manager' => 3,
        'staff', 'staf', 'site engineer', 'site coordinator', 'administrasi', 'finance', 'hr', 'pengadaan', 'jurnalis', 'journalist' => 2,
        'viewer', 'tamu' => 1,
        default => 0,
    };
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
    return [
        'username'       => (string)$row['username'],
        'name'           => (string)$row['name'],
        'tier'           => (string)$row['tier'],
        'division'       => (string)($row['division'] ?? ''),
        'projects'       => array_values($projects),
        'approved'       => $approved === 1,
        'active'         => $active === 1,
        'status'         => $status,
        'mustChangePass' => (int)($row['must_change_pass'] ?? 0) === 1,
        'showOnStudio'   => (int)($row['show_on_studio'] ?? 0) === 1,
        'studioRole'     => (string)($row['studio_role'] ?? ''),
        'studioBio'      => (string)($row['studio_bio'] ?? ''),
        'studioPhoto'    => (string)($row['studio_photo'] ?? ''),
        'navOrder'       => $navOrder,
        'createdBy'      => (string)($row['created_by'] ?? 'sistem'),
        'approvedBy'     => (string)($row['approved_by'] ?? ''),
        'createdAt'      => substr((string)($row['created_at'] ?? ''), 0, 10),
        'updatedAt'      => (string)($row['updated_at'] ?? ''),
    ];
}

function da_require_auth(): array {
    da_session_start();
    $sessUser = $_SESSION['da_user'] ?? null;
    $exp = (int)($_SESSION['da_exp'] ?? 0);
    if (!is_array($sessUser) || empty($sessUser['username']) || $exp <= time()) {
        $_SESSION = [];
        da_json(['ok' => false, 'authError' => true, 'message' => 'Sesi server tidak valid atau berakhir. Silakan masuk ulang.'], 401);
    }
    $db = da_db();
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([(string)$sessUser['username']]);
    $row = $st->fetch();
    if (!$row || (int)$row['approved'] !== 1 || (int)$row['active'] !== 1) {
        $_SESSION = [];
        da_json(['ok' => false, 'authError' => true, 'message' => 'Akun tidak aktif atau belum disetujui.'], 401);
    }
    $pub = da_user_public($row);
    $_SESSION['da_user'] = $pub;
    return $pub;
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
    $db->exec('BEGIN IMMEDIATE');
    try {
        $st = $db->prepare('SELECT count, reset_at FROM rate_limits WHERE key_hash = ?');
        $st->execute([$keyHash]);
        $row = $st->fetch();
        if (!$row || (int)$row['reset_at'] <= $now) {
            $up = $db->prepare('REPLACE INTO rate_limits (key_hash, count, reset_at) VALUES (?, 1, ?)');
            $up->execute([$keyHash, $now + $windowSec]);
            $db->exec('COMMIT');
            return true;
        }
        $count = (int)$row['count'];
        if ($count >= $max) {
            $db->exec('COMMIT');
            return false;
        }
        $up = $db->prepare('UPDATE rate_limits SET count = count + 1 WHERE key_hash = ?');
        $up->execute([$keyHash]);
        $db->exec('COMMIT');
        return true;
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->exec('ROLLBACK');
        }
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
    $db->exec('BEGIN IMMEDIATE');
    try {
        $st = $db->prepare('SELECT count, reset_at FROM rate_limits WHERE key_hash = ?');
        $st->execute([$keyHash]);
        $row = $st->fetch();
        if (!$row || (int)$row['reset_at'] <= $now) {
            $db->prepare('REPLACE INTO rate_limits (key_hash, count, reset_at) VALUES (?, 1, ?)')->execute([$keyHash, $now + $windowSec]);
            $db->exec('COMMIT');
            return $max <= 1 ? $windowSec : null;
        }
        $count = (int)$row['count'] + 1;
        $resetAt = (int)$row['reset_at'];
        if ($count >= $max) {
            $resetAt = max($resetAt, $now + $windowSec);
        }
        $db->prepare('UPDATE rate_limits SET count = ?, reset_at = ? WHERE key_hash = ?')->execute([$count, $resetAt, $keyHash]);
        $db->exec('COMMIT');
        return $count >= $max ? max(1, $resetAt - $now) : null;
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->exec('ROLLBACK');
        }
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

function da_ensure_schema(PDO $db): void {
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
                1, 1, 0, 1,
                'Head of Design & Research',
                'Kami memimpin arah desain, riset ruang, dan pengembangan konsep arsitektur dari sketsa awal sampai gambar kerja.',
                '', 'active', 'sistem', 'sistem', $now, $now,
            ],
            [
                'RadyaAdyatma', 'Radya Adyatma', da_hash_password('RadyaAdyatma'), 'CEO', '', '["*"]',
                1, 1, 0, 1,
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

    $insCms = $db->prepare('
        INSERT OR IGNORE INTO cms_items (kind, id, slug, sort_order, status, data_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $insSet = $db->prepare('
        INSERT OR IGNORE INTO cms_settings (kind, data_json, version, updated_by, updated_at)
        VALUES (?, ?, 1, ?, ?)
    ');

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

function da_db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dataDir = __DIR__ . '/data';
    if (!is_dir($dataDir)) {
        @mkdir($dataDir, 0750, true);
    }
    $htPath = $dataDir . '/.htaccess';
    if (!file_exists($htPath)) {
        @file_put_contents($htPath, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
    }

    $dbPath = $dataDir . '/portal.sqlite';
    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
    $pdo->exec('PRAGMA journal_mode=WAL;');
    $pdo->exec('PRAGMA synchronous=NORMAL;');
    $pdo->exec('PRAGMA foreign_keys=ON;');
    $pdo->exec('PRAGMA busy_timeout=5000;');

    da_ensure_schema($pdo);
    da_seed_defaults($pdo);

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
    return array_map('da_user_public', $rows);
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
        if (!$show) {
            return;
        }
        $matchId = $unLower === 'bonaventura' ? 'tim-1' : ($unLower === 'radyaadyatma' ? 'tim-2' : 'emp-' . $unLower);
        $order = $unLower === 'bonaventura' ? 1 : ($unLower === 'radyaadyatma' ? 2 : $maxOrder + 1);
        $item = [
            'id'              => $matchId,
            'accountUsername' => $username,
            'order'           => $order,
            'status'          => 'tayang',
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
        if ($studioPhoto !== '' && da_safe_img_url($studioPhoto)) {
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
        'KTR', 'RAB', 'RAP', 'RPL', 'AHSP', 'DHSP', 'JDW', 'RPB', 'LPB', 'DOK', 'BTL', 'GBR', 'MAR', 'RFI', 'HP', 'EOT' => 'D3',
        'LH', 'ABS', 'LM', 'LB', 'OPN', 'MR', 'LPI', 'NCR', 'CCO', 'BA' => 'D4',
        'PO', 'PNR', 'STK' => 'D5',
        'INV', 'BYR', 'CC', 'BIL', 'KAS', 'JU', 'COA', 'LKSET' => 'D6',
        'KRY', 'UPH', 'MDR', 'KSB', 'LBR', 'KAR', 'ABK', 'CUTI', 'GAJI', 'PKJ' => 'D7',
        'SRT', 'LGL', 'IZN', 'SRP', 'LGP', 'ASET', 'KNP' => 'D8',
        'PL', 'GRS' => 'D9',
        'ART' => 'D10',
        default => 'D0',
    };
}

function da_user_can_deck(array $u, string $deck, string $docType = ''): bool {
    if (da_tier_level((string)$u['tier']) >= 5) {
        return true;
    }
    $div = trim((string)($u['division'] ?? ''));
    if ($div === '') {
        return true;
    }
    $map = [
        'Desain'       => ['D0', 'D3', 'D10'],
        'Konstruksi'   => ['D0', 'D3', 'D4', 'D5', 'D7', 'D9', 'D10'],
        'Finance'      => ['D0', 'D5', 'D6', 'D10'],
        'HR'           => ['D0', 'D7', 'D10'],
        'Administrasi' => ['D0', 'D1', 'D2', 'D8', 'D10'],
    ];
    $allowed = $map[$div] ?? ['D0', 'D10'];
    if (in_array($deck, $allowed, true)) {
        return true;
    }
    // Finance juga terlibat memeriksa KTR / RAP / RAB
    if (strcasecmp($div, 'Finance') === 0 && in_array($docType, ['KTR', 'RAB', 'RAP'], true)) {
        return true;
    }
    return false;
}

/* ---------------- Akses dokumen perusahaan (dipakai data.php & upload.php) ---------------- */

/** Field rahasia KAR: hanya untuk pengguna yang lolos da_user_can_payroll. */
const DA_KAR_SENSITIVE = ['gajiPokok', 'tunjangan', 'npwp', 'ptkp', 'bpjsTk', 'bpjsKes', 'bank', 'rekening'];

/** Satu aturan penggajian: CEO, tingkat Head ke atas (divisi apa pun), atau divisi HR / Finance. */
function da_user_can_payroll(array $u): bool {
    if (da_tier_level((string)($u['tier'] ?? '')) >= 4) {
        return true;
    }
    $div = trim((string)($u['division'] ?? ''));
    return strcasecmp($div, 'HR') === 0 || strcasecmp($div, 'Finance') === 0;
}

/** Pembukuan perusahaan (JU, COA, LKSET): CEO atau divisi Finance. Divisi kosong TIDAK otomatis lolos. */
function da_user_is_finance(array $u): bool {
    if (da_tier_level((string)($u['tier'] ?? '')) >= 5) {
        return true;
    }
    return strcasecmp(trim((string)($u['division'] ?? '')), 'Finance') === 0;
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
    $div = trim((string)($u['division'] ?? ''));
    if (strcasecmp($div, 'HR') === 0) {
        return true;
    }
    if ($lv < 3 || $div === '') {
        return false;
    }
    $empDiv = da_cuti_division($doc);
    return $empDiv !== '' && strcasecmp($empDiv, $div) === 0;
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

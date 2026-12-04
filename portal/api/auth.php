<?php
/**
 * doing architecture — Server-side Portal Auth API (Hostinger PHP)
 * Verifikasi PBKDF2-SHA256, sesi HttpOnly/Secure/SameSite=Strict, CSRF token,
 * dan rate-limiting brute-force per IP.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443)
    || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

session_name('da_portal_sid');
session_set_cookie_params([
    'lifetime' => 28800, // 8 jam
    'path'     => '/',
    'secure'   => $isHttps,
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

define('DATA_DIR', __DIR__ . '/data');
define('USERS_FILE', DATA_DIR . '/users.json');
define('RATE_FILE', DATA_DIR . '/rate.json');

function respond(int $code, array $payload): void {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function seed_users(): array {
    return [
        [
            'username'       => 'Bonaventura',
            'name'           => 'Bonaventura',
            'tier'           => 'CEO',
            'division'       => '',
            'status'         => 'active',
            'passSalt'       => 'c70ee7340dc9ee011f5faf4bc8ed681c',
            'passHash'       => '63c63eb606d727618ccab651e32a3777bd8312b5fade7801566aadb8c87edd3f',
            'passIter'       => 100000,
            'mustChangePass' => true,
        ],
        [
            'username'       => 'RadyaAdyatma',
            'name'           => 'Radya Adyatma',
            'tier'           => 'CEO',
            'division'       => '',
            'status'         => 'active',
            'passSalt'       => '4d263c6d17c5c2c896f0685dc9eb2b99',
            'passHash'       => '3acc46a794a1e37e5f8a70fddc464f6d90fd022c3bc3b0dd2d29759cbecdddb1',
            'passIter'       => 100000,
            'mustChangePass' => true,
        ],
    ];
}

function load_users(): array {
    if (!is_dir(DATA_DIR)) {
        @mkdir(DATA_DIR, 0750, true);
    }
    if (!file_exists(USERS_FILE)) {
        $seed = seed_users();
        @file_put_contents(USERS_FILE, json_encode($seed, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $seed;
    }
    $raw = @file_get_contents(USERS_FILE);
    $data = $raw ? json_decode($raw, true) : null;
    return is_array($data) && count($data) ? $data : seed_users();
}

function save_users(array $users): bool {
    if (!is_dir(DATA_DIR)) {
        @mkdir(DATA_DIR, 0750, true);
    }
    $tmp = USERS_FILE . '.tmp';
    if (@file_put_contents($tmp, json_encode($users, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) {
        return false;
    }
    return @rename($tmp, USERS_FILE);
}

function verify_pw(array $user, string $password): bool {
    $saltHex = (string)($user['passSalt'] ?? '');
    $hashHex = (string)($user['passHash'] ?? '');
    $iter    = (int)($user['passIter'] ?? 100000);
    if ($saltHex === '' || $hashHex === '' || !ctype_xdigit($saltHex)) {
        return false;
    }
    $calc = hash_pbkdf2('sha256', $password, hex2bin($saltHex), $iter, 64, false);
    return hash_equals($hashHex, $calc);
}

function rate_key(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    return hash('sha256', $ip);
}

function rate_check(): ?int {
    if (!file_exists(RATE_FILE)) return null;
    $data = json_decode((string)@file_get_contents(RATE_FILE), true);
    if (!is_array($data)) return null;
    $rec = $data[rate_key()] ?? null;
    if (!$rec) return null;
    $now = time();
    if (($rec['until'] ?? 0) > $now) {
        return (int)$rec['until'] - $now;
    }
    return null;
}

function rate_record(bool $success): ?int {
    if (!is_dir(DATA_DIR)) @mkdir(DATA_DIR, 0750, true);
    $data = file_exists(RATE_FILE) ? (json_decode((string)@file_get_contents(RATE_FILE), true) ?: []) : [];
    $now = time();
    // Bersihkan entri kadaluarsa
    foreach ($data as $k => $v) {
        if (($v['updated'] ?? 0) < $now - 3600) unset($data[$k]);
    }
    $k = rate_key();
    if ($success) {
        unset($data[$k]);
        @file_put_contents(RATE_FILE, json_encode($data), LOCK_EX);
        return null;
    }
    $rec = $data[$k] ?? ['fails' => 0, 'until' => 0, 'updated' => $now];
    $rec['fails'] = (int)$rec['fails'] + 1;
    $rec['updated'] = $now;
    $lock = 0;
    if ($rec['fails'] >= 10) $lock = 900;      // 15 menit
    elseif ($rec['fails'] >= 5) $lock = 300;   // 5 menit
    if ($lock > 0) $rec['until'] = $now + $lock;
    $data[$k] = $rec;
    @file_put_contents(RATE_FILE, json_encode($data), LOCK_EX);
    return $lock > 0 ? $lock : null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    if (!empty($_SESSION['da_user']) && ($_SESSION['da_exp'] ?? 0) > time()) {
        respond(200, [
            'ok'   => true,
            'user' => $_SESSION['da_user'],
            'csrf' => $_SESSION['da_csrf'] ?? '',
        ]);
    }
    respond(200, ['ok' => false]);
}

if ($method !== 'POST') {
    respond(405, ['ok' => false, 'message' => 'Metode tidak diizinkan.']);
}

$rawBody = file_get_contents('php://input');
$in = json_decode($rawBody ?: '{}', true);
if (!is_array($in)) {
    respond(400, ['ok' => false, 'message' => 'Format permintaan tidak valid.']);
}

$action = (string)($in['action'] ?? 'login');

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    respond(200, ['ok' => true]);
}

if ($action === 'change_password') {
    if (empty($_SESSION['da_user']) || ($_SESSION['da_exp'] ?? 0) <= time()) {
        respond(401, ['ok' => false, 'message' => 'Sesi tidak valid. Silakan masuk ulang.']);
    }
    $csrf = (string)($in['csrf'] ?? '');
    if ($csrf === '' || !hash_equals((string)($_SESSION['da_csrf'] ?? ''), $csrf)) {
        respond(403, ['ok' => false, 'message' => 'Token keamanan tidak valid.']);
    }
    $curPw = (string)($in['currentPassword'] ?? '');
    $newPw = (string)($in['newPassword'] ?? '');
    if (strlen($newPw) < 8) {
        respond(400, ['ok' => false, 'message' => 'Kata sandi baru minimal 8 karakter.']);
    }
    $users = load_users();
    $uname = $_SESSION['da_user']['username'];
    $found = false;
    foreach ($users as &$u) {
        if (strcasecmp($u['username'], $uname) === 0) {
            if (!verify_pw($u, $curPw)) {
                respond(403, ['ok' => false, 'message' => 'Kata sandi saat ini salah.']);
            }
            $salt = bin2hex(random_bytes(16));
            $u['passSalt'] = $salt;
            $u['passHash'] = hash_pbkdf2('sha256', $newPw, hex2bin($salt), 100000, 64, false);
            $u['passIter'] = 100000;
            $u['mustChangePass'] = false;
            $found = true;
            break;
        }
    }
    unset($u);
    if (!$found || !save_users($users)) {
        respond(500, ['ok' => false, 'message' => 'Gagal menyimpan kata sandi di server.']);
    }
    respond(200, ['ok' => true, 'message' => 'Kata sandi berhasil diperbarui.']);
}

if ($action === 'login') {
    $wait = rate_check();
    if ($wait !== null) {
        respond(429, ['ok' => false, 'locked' => true, 'retryAfter' => $wait,
            'message' => 'Terlalu banyak percobaan gagal. Coba lagi dalam ' . ceil($wait / 60) . ' menit.']);
    }
    // Honeypot anti-bot
    if (trim((string)($in['website'] ?? '')) !== '') {
        respond(400, ['ok' => false, 'message' => 'Permintaan ditolak.']);
    }
    // Verifikasi CAPTCHA server-side (sekali pakai, berlaku 5 menit)
    $capAns   = trim((string)($in['captcha'] ?? ''));
    $capTok   = (string)($in['captchaToken'] ?? '');
    $capStore = $_SESSION['da_captcha'] ?? null;
    unset($_SESSION['da_captcha']);
    if (!$capStore || ($capStore['exp'] ?? 0) < time() || !hash_equals((string)($capStore['token'] ?? ''), $capTok)) {
        respond(400, ['ok' => false, 'captchaError' => true, 'message' => 'Kode verifikasi kedaluwarsa. Muat ulang kode lalu coba lagi.']);
    }
    if ($capAns === '' || !hash_equals((string)($capStore['ans'] ?? ''), $capAns)) {
        respond(400, ['ok' => false, 'captchaError' => true, 'message' => 'Jawaban verifikasi (CAPTCHA) salah. Silakan coba lagi.']);
    }
    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');
    if ($username === '' || $password === '') {
        respond(400, ['ok' => false, 'message' => 'Nama pengguna dan kata sandi wajib diisi.']);
    }
    $users = load_users();
    $match = null;
    foreach ($users as $u) {
        if (strcasecmp((string)$u['username'], $username) === 0) {
            $match = $u;
            break;
        }
    }
    if (!$match || !verify_pw($match, $password)) {
        $lock = rate_record(false);
        if ($lock) {
            respond(429, ['ok' => false, 'locked' => true, 'retryAfter' => $lock,
                'message' => 'Terlalu banyak percobaan gagal. Akun dikunci sementara selama ' . ceil($lock / 60) . ' menit.']);
        }
        respond(401, ['ok' => false, 'message' => 'Nama pengguna atau kata sandi salah.']);
    }
    if (($match['status'] ?? 'active') !== 'active') {
        respond(403, ['ok' => false, 'message' => 'Akun ini tidak aktif.']);
    }
    rate_record(true);
    session_regenerate_id(true);
    $csrf = bin2hex(random_bytes(24));
    $publicUser = [
        'username'       => $match['username'],
        'name'           => $match['name'],
        'tier'           => $match['tier'],
        'division'       => $match['division'] ?? '',
        'mustChangePass' => !empty($match['mustChangePass']),
    ];
    $_SESSION['da_user'] = $publicUser;
    $_SESSION['da_csrf'] = $csrf;
    $_SESSION['da_exp']  = time() + 28800; // 8 jam
    respond(200, ['ok' => true, 'user' => $publicUser, 'csrf' => $csrf]);
}

respond(400, ['ok' => false, 'message' => 'Aksi tidak dikenal.']);

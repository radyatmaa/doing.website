<?php
/**
 * doing architecture — Server-side Portfolio & Journal Sync API (Hostinger PHP)
 * Memungkinkan CEO/Head memperbarui assets/data/portfolio.js dan assets/data/jurnal.js
 * langsung dari Portal D10 tanpa unggah manual ke File Manager.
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
    'lifetime' => 28800,
    'path'     => '/',
    'secure'   => $isHttps,
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

function respond(int $code, array $payload): void {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    respond(405, ['ok' => false, 'message' => 'Metode tidak diizinkan.']);
}

// Verifikasi sesi & peran (hanya CEO atau Head)
if (empty($_SESSION['da_user']) || ($_SESSION['da_exp'] ?? 0) <= time()) {
    respond(401, ['ok' => false, 'message' => 'Sesi server berakhir. Silakan masuk ulang ke portal.']);
}
$tier = (string)($_SESSION['da_user']['tier'] ?? '');
if ($tier !== 'CEO' && $tier !== 'Head') {
    respond(403, ['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh menyinkronkan ke situs publik.']);
}

$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) > 12 * 1024 * 1024) {
    respond(413, ['ok' => false, 'message' => 'Ukuran data terlalu besar (maks. 12 MB). Kompres atau kurangi foto.']);
}

$in = json_decode($raw, true);
if (!is_array($in)) {
    respond(400, ['ok' => false, 'message' => 'Format JSON tidak valid.']);
}

// Verifikasi CSRF token
$csrf = (string)($in['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
if ($csrf === '' || !hash_equals((string)($_SESSION['da_csrf'] ?? ''), $csrf)) {
    respond(403, ['ok' => false, 'message' => 'Token keamanan tidak cocok. Muat ulang halaman portal.']);
}

$kind = (string)($in['kind'] ?? '');
$items = $in['items'] ?? null;
if (!in_array($kind, ['portofolio', 'jurnal', 'tim'], true) || !is_array($items)) {
    respond(400, ['ok' => false, 'message' => 'Jenis data atau daftar item tidak valid.']);
}

// Sanitasi sederhana: pastikan setiap gambar hanya URL aman atau data:image/ valid
function check_img(?string $u): bool {
    if ($u === null || $u === '') return true;
    if (preg_match('/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/', $u)) return true;
    if (preg_match('/^https?:\/\/[^\s"\'<>]+$/i', $u)) return true;
    if (preg_match('/^\/(?!\/)[^\s"\'<>]*$/', $u)) return true;
    return false;
}

foreach ($items as $it) {
    if (!is_array($it) || empty($it['id'])) {
        respond(400, ['ok' => false, 'message' => 'Struktur entri tidak valid.']);
    }
    if ($kind === 'tim') {
        if (!check_img(isset($it['photo']) ? (string)$it['photo'] : '')) {
            respond(400, ['ok' => false, 'message' => 'Format foto tim tidak diizinkan.']);
        }
        continue;
    }
    if (!is_array($it['t'] ?? null)) {
        respond(400, ['ok' => false, 'message' => 'Struktur konten tidak valid.']);
    }
    if (!check_img(isset($it['cover']) ? (string)$it['cover'] : '')) {
        respond(400, ['ok' => false, 'message' => 'Format gambar sampul tidak diizinkan.']);
    }
    foreach (['id', 'en'] as $lg) {
        $blocks = $it['t'][$lg]['blocks'] ?? [];
        if (is_array($blocks)) {
            foreach ($blocks as $b) {
                if (is_array($b) && ($b['k'] ?? '') === 'img' && !check_img(isset($b['src']) ? (string)$b['src'] : '')) {
                    respond(400, ['ok' => false, 'message' => 'Format gambar isi tidak diizinkan.']);
                }
            }
        }
    }
}

$siteRoot = realpath(__DIR__ . '/../..');
if ($siteRoot === false) {
    respond(500, ['ok' => false, 'message' => 'Folder situs tidak ditemukan.']);
}

$map = [
    'portofolio' => ['assets/data/portfolio.js', 'DA_PORTFOLIO'],
    'jurnal'     => ['assets/data/jurnal.js',    'DA_JURNAL'],
    'tim'        => ['assets/data/team.js',      'DA_TEAM'],
];
[$targetRel, $seedVar] = $map[$kind];
$targetPath = $siteRoot . DIRECTORY_SEPARATOR . $targetRel;
$actor = preg_replace('/[^A-Za-z0-9._ -]/', '', (string)$_SESSION['da_user']['username']);
$date = gmdate('Y-m-d H:i') . ' UTC';

$headerComment = "/* doing architecture — data {$kind}, disinkronkan langsung dari portal oleh {$actor} ({$date}). */\n";
$json = json_encode(array_values($items), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
if ($json === false) {
    respond(500, ['ok' => false, 'message' => 'Gagal menyusun berkas data.']);
}

$out = $headerComment . "window.{$seedVar} = " . $json . ";\n";
if ($kind === 'jurnal') {
    $settings = is_array($in['settings'] ?? null) ? $in['settings'] : new stdClass();
    $out .= "window.DA_JURNAL_SETTINGS = " . json_encode($settings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . ";\n";
}

$tmp = $targetPath . '.tmp.' . bin2hex(random_bytes(4));
if (@file_put_contents($tmp, $out, LOCK_EX) === false || !@rename($tmp, $targetPath)) {
    @unlink($tmp);
    respond(500, ['ok' => false, 'message' => 'Gagal menulis ke ' . $targetRel . '. Periksa izin folder di Hostinger.']);
}

respond(200, [
    'ok'      => true,
    'count'   => count($items),
    'file'    => $targetRel,
    'message' => 'Berhasil disinkronkan ke situs publik (' . count($items) . ' item tayang).',
]);

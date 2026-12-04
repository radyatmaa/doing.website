<?php
/**
 * doing architecture — Self-hosted SVG Math CAPTCHA (Hostinger PHP)
 * Tanpa layanan pihak ketiga / CDN. Jawaban disimpan di $_SESSION['da_captcha']
 * dengan masa berlaku 5 menit dan sekali pakai.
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

$ops = ['+', '-'];
$op = $ops[random_int(0, 1)];
if ($op === '+') {
    $a = random_int(4, 19);
    $b = random_int(2, 15);
    $ans = $a + $b;
    $expr = "{$a} + {$b} = ?";
} else {
    $a = random_int(12, 28);
    $b = random_int(2, $a - 2);
    $ans = $a - $b;
    $expr = "{$a} - {$b} = ?";
}

$token = bin2hex(random_bytes(16));
$_SESSION['da_captcha'] = [
    'ans'   => (string)$ans,
    'token' => $token,
    'exp'   => time() + 300, // 5 menit
];

// Buat SVG dengan sedikit rotasi & garis acak (mudah dibaca manusia, sulit untuk bot polos)
$lines = '';
for ($i = 0; $i < 5; $i++) {
    $x1 = random_int(0, 180); $y1 = random_int(0, 48);
    $x2 = random_int(0, 180); $y2 = random_int(0, 48);
    $lines .= "<line x1=\"{$x1}\" y1=\"{$y1}\" x2=\"{$x2}\" y2=\"{$y2}\" stroke=\"#c8c8c8\" stroke-width=\"1.2\"/>";
}
$chars = str_split($expr);
$text = '';
$x = 14;
foreach ($chars as $ch) {
    $y = random_int(28, 35);
    $rot = random_int(-8, 8);
    $esc = htmlspecialchars($ch, ENT_QUOTES, 'UTF-8');
    $text .= "<text x=\"{$x}\" y=\"{$y}\" transform=\"rotate({$rot} {$x} {$y})\" font-family=\"monospace\" font-size=\"22\" font-weight=\"700\" fill=\"#1a1a1a\">{$esc}</text>";
    $x += ($ch === ' ') ? 9 : 14;
}

$svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48" role="img" aria-label="Kode verifikasi hitungan">'
     . '<rect width="180" height="48" fill="#f4f4f4" rx="4"/>'
     . $lines . $text . '</svg>';

echo json_encode([
    'ok'    => true,
    'token' => $token,
    'svg'   => $svg,
], JSON_UNESCAPED_UNICODE);

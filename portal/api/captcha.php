<?php
/**
 * do/ing architecture — Self-hosted GD PNG CAPTCHA
 * Menghasilkan gambar PNG 176x52 monochrome (tanpa SVG, tanpa CDN).
 * Menyimpan hash HMAC + nonce sekali pakai + masa berlaku 5 menit di $_SESSION['da_captchas'].
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

da_api_headers('application/json; charset=utf-8');
da_session_start();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$db = da_db();
if (!da_rate_limit($db, 'captcha:' . da_client_ip(), 60, 300)) {
    da_json(['ok' => false, 'message' => 'Terlalu banyak permintaan kode verifikasi. Coba lagi sebentar lagi.'], 429);
}

if (!function_exists('imagecreatetruecolor') || !function_exists('imagepng')) {
    da_json(['ok' => false, 'message' => 'Ekstensi GD PHP tidak tersedia di server.'], 500);
}

// 5 karakter mudah dibaca (tanpa 0/O/1/I/l yang ambigu)
$alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
$maxIdx = strlen($alphabet) - 1;
$code = '';
for ($i = 0; $i < 5; $i++) {
    $code .= $alphabet[random_int(0, $maxIdx)];
}

if (empty($_SESSION['da_cap_secret']) || !is_string($_SESSION['da_cap_secret'])) {
    $_SESSION['da_cap_secret'] = bin2hex(random_bytes(32));
}

$token = bin2hex(random_bytes(16));
$nonce = bin2hex(random_bytes(16));
$hash = hash_hmac('sha256', strtoupper($code) . '|' . $nonce . '|' . $token, $_SESSION['da_cap_secret']);

if (!isset($_SESSION['da_captchas']) || !is_array($_SESSION['da_captchas'])) {
    $_SESSION['da_captchas'] = [];
}

// Bersihkan token kedaluwarsa & batasi maksimal 10 token aktif di sesi
$now = time();
foreach ($_SESSION['da_captchas'] as $k => $v) {
    if (!is_array($v) || ($v['exp'] ?? 0) < $now) {
        unset($_SESSION['da_captchas'][$k]);
    }
}
if (count($_SESSION['da_captchas']) >= 10) {
    $_SESSION['da_captchas'] = array_slice($_SESSION['da_captchas'], -9, 9, true);
}

$_SESSION['da_captchas'][$token] = [
    'hash'  => $hash,
    'nonce' => $nonce,
    'exp'   => $now + 300, // 5 menit
];

// Render PNG bitmap 176x52 via GD
$w = 176;
$h = 52;
$im = imagecreatetruecolor($w, $h);
$bg = imagecolorallocate($im, 250, 250, 250); // #fafafa
imagefilledrectangle($im, 0, 0, $w - 1, $h - 1, $bg);

// Garis kisi tipis & lengkungan gangguan abu-abu halus
$gridColor = imagecolorallocate($im, 232, 232, 232);
for ($gx = random_int(10, 18); $gx < $w; $gx += random_int(16, 22)) {
    imageline($im, $gx, 0, $gx + random_int(-3, 3), $h - 1, $gridColor);
}
for ($gy = random_int(10, 16); $gy < $h; $gy += random_int(13, 18)) {
    imageline($im, 0, $gy, $w - 1, $gy + random_int(-2, 2), $gridColor);
}

for ($i = 0; $i < 5; $i++) {
    $shade = random_int(190, 218);
    $lineColor = imagecolorallocate($im, $shade, $shade, $shade);
    imageline($im, random_int(0, $w - 1), random_int(0, $h - 1), random_int(0, $w - 1), random_int(0, $h - 1), $lineColor);
}
for ($i = 0; $i < 3; $i++) {
    $shade = random_int(195, 222);
    $arcColor = imagecolorallocate($im, $shade, $shade, $shade);
    imagearc(
        $im,
        random_int(20, $w - 20),
        random_int(10, $h - 10),
        random_int(40, 110),
        random_int(20, 48),
        random_int(0, 180),
        random_int(180, 360),
        $arcColor
    );
}

// Titik noise halus
for ($i = 0; $i < 80; $i++) {
    $shade = random_int(195, 230);
    imagesetpixel($im, random_int(0, $w - 1), random_int(0, $h - 1), imagecolorallocate($im, $shade, $shade, $shade));
}

// Gambar tiap karakter dengan skala + rotasi acak agar tajam (#1a1a1a)
$startX = 14;
$stepX = 30;
for ($i = 0; $i < 5; $i++) {
    $ch = $code[$i];

    // Kanvas kecil untuk font bawaan GD (9x15) lalu diperbesar ke 22x34
    $srcW = 12;
    $srcH = 18;
    $tmp = imagecreatetruecolor($srcW, $srcH);
    $tmpBg = imagecolorallocate($tmp, 250, 250, 250);
    imagefilledrectangle($tmp, 0, 0, $srcW - 1, $srcH - 1, $tmpBg);
    $inkVal = random_int(18, 34); // kontras tinggi ~#1a1a1a
    $ink = imagecolorallocate($tmp, $inkVal, $inkVal, $inkVal);
    imagestring($tmp, 5, 2, 1, $ch, $ink);

    $scaledW = 24;
    $scaledH = 34;
    $scaled = imagecreatetruecolor($scaledW, $scaledH);
    $sBg = imagecolorallocate($scaled, 250, 250, 250);
    imagefilledrectangle($scaled, 0, 0, $scaledW - 1, $scaledH - 1, $sBg);
    imagecopyresampled($scaled, $tmp, 0, 0, 0, 0, $scaledW, $scaledH, $srcW, $srcH);
    imagedestroy($tmp);

    $angle = (float)random_int(-16, 16);
    $rot = imagerotate($scaled, $angle, $sBg);
    imagedestroy($scaled);

    if ($rot !== false) {
        $rw = imagesx($rot);
        $rh = imagesy($rot);
        $rotBg = imagecolorclosest($rot, 250, 250, 250);
        imagecolortransparent($rot, $rotBg);

        $dx = $startX + $i * $stepX + random_int(-2, 3);
        $dy = (int)round(($h - $rh) / 2) + random_int(-5, 5);
        imagecopy($im, $rot, $dx, $dy, 0, 0, $rw, $rh);
        imagedestroy($rot);
    }
}

// Garis gangguan ringan di atas karakter
for ($i = 0; $i < 2; $i++) {
    $shade = random_int(165, 195);
    imageline($im, random_int(6, 30), random_int(10, $h - 10), random_int($w - 30, $w - 6), random_int(10, $h - 10), imagecolorallocate($im, $shade, $shade, $shade));
}

ob_start();
imagepng($im, null, 6);
$png = ob_get_clean();
imagedestroy($im);

if (!is_string($png) || $png === '') {
    da_json(['ok' => false, 'message' => 'Gagal merender gambar verifikasi.'], 500);
}

da_json([
    'ok'    => true,
    'token' => $token,
    'image' => 'data:image/png;base64,' . base64_encode($png),
], 200);

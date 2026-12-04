<?php
/* =========================================================
   doing architecture — penerima form brief proyek
   Berjalan di hosting Hostinger (PHP). Tidak butuh database.

   Yang dilakukan:
   1. Memeriksa isian & menyaring spam (honeypot, waktu isi, batas per IP)
   2. Mengirim email ke alamat studio
   3. Menyimpan salinan ke form/data/brief.csv (folder ini terkunci dari publik)

   Ubah pengaturan di bawah sesuai kebutuhan.
   ========================================================= */

$CONFIG = [
    'to'        => 'halo@doing-architecture.com',     // email penerima brief
    'from'      => 'noreply@doing-architecture.com',  // harus email di domain sendiri (buat di hPanel → Email)
    'save_csv'  => true,                            // simpan salinan ke form/data/brief.csv
    'max_per_hour_per_ip' => 5,
];

header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

$wantsJson = isset($_SERVER['HTTP_ACCEPT']) && strpos($_SERVER['HTTP_ACCEPT'], 'application/json') !== false;
$lang = (isset($_POST['lang']) && $_POST['lang'] === 'en') ? 'en' : 'id';

function respond($ok, $message, $lang, $wantsJson, $code = 200) {
    if ($wantsJson) {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $ok, 'message' => $message], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($ok) {
        header('Location: ' . ($lang === 'en' ? '/en/thank-you/' : '/terima-kasih/'), true, 303);
        exit;
    }
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    $back = $lang === 'en' ? 'Back' : 'Kembali';
    echo '<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Form</title>'
       . '<p>' . htmlspecialchars($message, ENT_QUOTES, 'UTF-8') . '</p><p><a href="javascript:history.back()">' . $back . '</a></p>';
    exit;
}

$T = [
    'id' => [
        'method'  => 'Metode tidak diizinkan.',
        'missing' => 'Mohon isi nama dan nomor WhatsApp yang valid.',
        'rate'    => 'Terlalu banyak kiriman dari jaringan ini. Silakan coba lagi nanti atau hubungi kami lewat WhatsApp.',
        'fail'    => 'Maaf, brief gagal terkirim. Silakan hubungi kami lewat WhatsApp.',
        'ok'      => 'Terima kasih! Brief Anda sudah kami terima. Kami akan menghubungi Anda lewat WhatsApp di hari kerja.',
    ],
    'en' => [
        'method'  => 'Method not allowed.',
        'missing' => 'Please enter your name and a valid WhatsApp number.',
        'rate'    => 'Too many submissions from this network. Please try again later or contact us on WhatsApp.',
        'fail'    => 'Sorry, your brief could not be sent. Please contact us on WhatsApp.',
        'ok'      => 'Thank you! We have received your brief and will contact you on WhatsApp within working hours.',
    ],
][$lang];

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, $T['method'], $lang, $wantsJson, 405);
}

/* --- Saring spam --- */
// Honeypot: kolom tersembunyi yang hanya diisi bot. Pura-pura sukses.
if (!empty($_POST['website'])) {
    respond(true, $T['ok'], $lang, $wantsJson);
}
// Terlalu cepat (di bawah 3 detik sejak halaman dibuka) = bot. Hanya dicek kalau JS mengisi waktu.
$ts = isset($_POST['ts']) ? (int) $_POST['ts'] : 0;
if ($ts > 0 && (time() * 1000 - $ts) < 3000) {
    respond(true, $T['ok'], $lang, $wantsJson);
}

/* --- Ambil & bersihkan isian --- */
function field($name, $max = 200) {
    $v = isset($_POST[$name]) ? (string) $_POST[$name] : '';
    $v = trim(strip_tags($v));
    $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v);
    return mb_substr($v, 0, $max, 'UTF-8');
}
$data = [
    'waktu'    => date('Y-m-d H:i:s'),
    'bahasa'   => $lang,
    'sumber'   => field('sumber', 40),
    'nama'     => field('nama', 100),
    'whatsapp' => field('whatsapp', 30),
    'lokasi'   => field('lokasi', 150),
    'tipe'     => field('tipe', 60),
    'luas'     => field('luas', 20),
    'budget'   => field('budget', 60),
    'mulai'    => field('mulai', 60),
    'pesan'    => field('pesan', 3000),
    'halaman'  => field('halaman', 200),
];
$digits = preg_replace('/\D/', '', $data['whatsapp']);
if ($data['nama'] === '' || strlen($digits) < 8 || strlen($digits) > 16) {
    respond(false, $T['missing'], $lang, $wantsJson, 422);
}

/* --- Folder data terkunci --- */
$dir = __DIR__ . '/data';
if (!is_dir($dir)) { @mkdir($dir, 0750, true); }
if (!file_exists($dir . '/.htaccess')) {
    @file_put_contents($dir . '/.htaccess', "Require all denied\n");
}

/* --- Batas kiriman per IP --- */
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : 'unknown';
$rateFile = $dir . '/rate-' . md5($ip . 'doing') . '.txt';
$now = time();
$hits = [];
if (is_file($rateFile)) {
    $hits = array_filter(array_map('intval', explode(',', (string) @file_get_contents($rateFile))), function ($t) use ($now) {
        return $t > $now - 3600;
    });
}
if (count($hits) >= $CONFIG['max_per_hour_per_ip']) {
    respond(false, $T['rate'], $lang, $wantsJson, 429);
}
$hits[] = $now;
@file_put_contents($rateFile, implode(',', $hits), LOCK_EX);

/* --- Simpan ke CSV --- */
$saved = false;
if ($CONFIG['save_csv']) {
    $csv = $dir . '/brief.csv';
    $isNew = !file_exists($csv);
    $fh = @fopen($csv, 'a');
    if ($fh) {
        flock($fh, LOCK_EX);
        if ($isNew) { fputcsv($fh, array_keys($data)); }
        // Cegah "formula injection" saat dibuka di Excel
        $row = array_map(function ($v) { return preg_match('/^[=+\-@]/', $v) ? "'" . $v : $v; }, array_values($data));
        $saved = fputcsv($fh, $row) !== false;
        flock($fh, LOCK_UN);
        fclose($fh);
    }
}

/* --- Kirim email --- */
$subject = 'Brief proyek baru: ' . $data['nama'] . ($data['lokasi'] ? ' (' . $data['lokasi'] . ')' : '');
$lines = [];
foreach ($data as $k => $v) {
    if ($v !== '') { $lines[] = str_pad(ucfirst($k), 10) . ': ' . $v; }
}
$lines[] = '';
$lines[] = 'Balas lewat WhatsApp: https://wa.me/' . (substr($digits, 0, 1) === '0' ? '62' . substr($digits, 1) : $digits);
$body = implode("\n", $lines);
$headers = [
    'From: doing architecture <' . $CONFIG['from'] . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    'X-Mailer: doing-architecture-form',
];
$mailed = @mail($CONFIG['to'], '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), '-f' . $CONFIG['from']);

if ($mailed || $saved) {
    respond(true, $T['ok'], $lang, $wantsJson);
}
respond(false, $T['fail'], $lang, $wantsJson, 500);

<?php
/* =========================================================
   do/ing architecture — penerima form brief proyek
   Berjalan di hosting PHP 8 + SQLite WAL (portal/api/db.php).

   Yang dilakukan:
   1. Memeriksa asal permintaan, honeypot, time-trap, & rate-limit IP (SQLite)
   2. Membersihkan input (kontrol ASCII & sanitasi formula CSV)
   3. Menyimpan ke SQLite (tabel leads + dokumen LEAD-YYYY-NNN + notifikasi)
   4. Menyimpan salinan cadangan ke form/data/brief.csv (folder terkunci)
   5. Mengirim email ke studio dan mencatat kegagalan mail ke form/data/mail-errors.log
   ========================================================= */
declare(strict_types=1);

require_once __DIR__ . '/../portal/api/db.php';

$CONFIG = [
    'to'                  => 'halo@doing-architecture.com',
    'from'                => 'noreply@doing-architecture.com',
    'save_csv'            => true,
    'max_per_hour_per_ip' => 5,
];

header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Cache-Control: no-store, no-cache, must-revalidate');

$wantsJson = isset($_SERVER['HTTP_ACCEPT']) && strpos((string)$_SERVER['HTTP_ACCEPT'], 'application/json') !== false;
$lang = (isset($_POST['lang']) && $_POST['lang'] === 'en') ? 'en' : 'id';

function brief_respond(bool $ok, string $message, string $lang, bool $wantsJson, int $code = 200): never {
    if ($wantsJson) {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $ok, 'message' => $message], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
    if ($ok) {
        header('Location: ' . ($lang === 'en' ? '/en/thank-you/' : '/terima-kasih/'), true, 303);
        exit;
    }
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    $backUrl = $lang === 'en' ? '/en/contact/' : '/kontak/';
    $backLabel = $lang === 'en' ? 'Back to contact form' : 'Kembali ke form kontak';
    echo '<!DOCTYPE html><html lang="' . $lang . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
       . '<meta name="robots" content="noindex, nofollow"><title>Brief — do/ing architecture</title></head><body>'
       . '<main style="max-width:560px;margin:48px auto;padding:0 16px;font-family:sans-serif">'
       . '<p>' . htmlspecialchars($message, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</p>'
       . '<p><a href="' . htmlspecialchars($backUrl, ENT_QUOTES, 'UTF-8') . '">' . htmlspecialchars($backLabel, ENT_QUOTES, 'UTF-8') . '</a></p>'
       . '</main></body></html>';
    exit;
}

$T = [
    'id' => [
        'method'  => 'Metode tidak diizinkan.',
        'origin'  => 'Permintaan dari sumber yang tidak sah.',
        'missing' => 'Mohon isi nama dan nomor WhatsApp yang valid.',
        'rate'    => 'Terlalu banyak kiriman dari jaringan ini. Silakan coba lagi nanti atau hubungi kami lewat WhatsApp.',
        'fail'    => 'Maaf, brief gagal terkirim. Silakan hubungi kami lewat WhatsApp.',
        'ok'      => 'Terima kasih! Brief Anda sudah kami terima. Kami akan menghubungi Anda lewat WhatsApp di hari kerja.',
    ],
    'en' => [
        'method'  => 'Method not allowed.',
        'origin'  => 'Request from unauthorized origin.',
        'missing' => 'Please enter your name and a valid WhatsApp number.',
        'rate'    => 'Too many submissions from this network. Please try again later or contact us on WhatsApp.',
        'fail'    => 'Sorry, your brief could not be sent. Please contact us on WhatsApp.',
        'ok'      => 'Thank you! We have received your brief and will contact you on WhatsApp within working hours.',
    ],
][$lang];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    brief_respond(false, $T['method'], $lang, $wantsJson, 405);
}

/* --- Validasi Origin / CSRF opsional --- */
$origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
if ($origin !== '' && $origin !== 'null') {
    $origHost = strtolower((string)parse_url($origin, PHP_URL_HOST));
    $srvHost = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    $srvHostNoPort = explode(':', $srvHost)[0];
    $allowedHosts = array_filter(['doing-architecture.com', 'www.doing-architecture.com', 'localhost', '127.0.0.1', $srvHostNoPort]);
    if ($origHost === '' || !in_array($origHost, $allowedHosts, true)) {
        brief_respond(false, $T['origin'], $lang, $wantsJson, 403);
    }
}
if (isset($_POST['csrf']) && (string)$_POST['csrf'] !== '') {
    da_session_start();
    $sessCsrf = (string)($_SESSION['da_csrf'] ?? '');
    if ($sessCsrf === '' || !hash_equals($sessCsrf, (string)$_POST['csrf'])) {
        brief_respond(false, $T['origin'], $lang, $wantsJson, 403);
    }
}

/* --- Saring spam --- */
if (!empty($_POST['website'])) {
    brief_respond(true, $T['ok'], $lang, $wantsJson);
}
$ts = isset($_POST['ts']) ? (int)$_POST['ts'] : 0;
if ($ts > 0 && ((int)(microtime(true) * 1000) - $ts) < 3000) {
    brief_respond(true, $T['ok'], $lang, $wantsJson);
}

/* --- Ambil & bersihkan isian --- */
function brief_field(string $name, int $max = 200): string {
    $s = isset($_POST[$name]) ? (string)$_POST[$name] : '';
    // Hapus seluruh karakter kontrol ASCII sebelum trim()
    $s = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $s) ?? '';
    $s = trim(strip_tags($s));
    if (mb_strlen($s, 'UTF-8') > $max) {
        $s = mb_substr($s, 0, $max, 'UTF-8');
    }
    return $s;
}

function brief_csv_safe(string $v): string {
    if (preg_match('/^[\x00-\x20]*[=+\-@|\t]/', $v)) {
        return "'" . $v;
    }
    return $v;
}

$data = [
    'waktu'        => gmdate('Y-m-d H:i:s') . ' UTC',
    'bahasa'       => $lang,
    'sumber'       => brief_field('sumber', 40),
    'nama'         => brief_field('nama', 100),
    'whatsapp'     => brief_field('whatsapp', 30),
    'email'        => brief_field('email', 160),
    'lokasi'       => brief_field('lokasi', 150),
    'tipe'         => brief_field('tipe', 60),
    'luas'         => brief_field('luas', 20),
    'budget'       => brief_field('budget', 60),
    'mulai'        => brief_field('mulai', 60),
    'pesan'        => brief_field('pesan', 3000),
    'halaman'      => brief_field('halaman', 200),
    'utm_source'   => brief_field('utm_source', 100),
    'utm_medium'   => brief_field('utm_medium', 100),
    'utm_campaign' => brief_field('utm_campaign', 120),
    'utm_content'  => brief_field('utm_content', 120),
    'utm_term'     => brief_field('utm_term', 120),
    'referrer'     => brief_field('referrer', 300),
];
if ($data['referrer'] === '' && !empty($_SERVER['HTTP_REFERER'])) {
    $refClean = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string)$_SERVER['HTTP_REFERER']) ?? '';
    $data['referrer'] = mb_substr(trim(strip_tags($refClean)), 0, 300, 'UTF-8');
}

$digits = preg_replace('/\D/', '', $data['whatsapp']) ?? '';
$emailValid = $data['email'] !== '' && filter_var($data['email'], FILTER_VALIDATE_EMAIL) !== false;
$missingBasic = $data['nama'] === '' || strlen($digits) < 9 || strlen($digits) > 16 || !$emailValid || $data['pesan'] === '';
$isFullBrief = $data['sumber'] === 'brief';
$missingFull = $isFullBrief && (
    $data['lokasi'] === '' || $data['tipe'] === '' || $data['luas'] === '' || !is_numeric($data['luas']) || (float)$data['luas'] <= 0
    || $data['budget'] === '' || $data['mulai'] === ''
);
if ($missingBasic || $missingFull) {
    $msgReq = $lang === 'en'
        ? 'All fields are required (including a valid WhatsApp number and email address).'
        : 'Seluruh kolom wajib diisi (termasuk nomor WhatsApp 9–16 digit dan alamat email yang valid).';
    brief_respond(false, $msgReq, $lang, $wantsJson, 422);
}

/* --- Folder data terkunci --- */
da_db();   // memastikan folder data permanen & pemindahan data lama
$dir = da_data_dir() . '/form';
if (!is_dir($dir)) {
    @mkdir($dir, 0750, true);
}
if (!file_exists($dir . '/.htaccess')) {
    @file_put_contents($dir . '/.htaccess', "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
}

/* --- Batas kiriman per IP (SQLite rate_limits) --- */
$db = null;
$savedDb = false;
$leadId = 'lead-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3));
$docId = '';

try {
    $db = da_db();
    if (!da_rate_limit($db, 'brief:' . da_client_ip(), (int)$CONFIG['max_per_hour_per_ip'], 3600)) {
        brief_respond(false, $T['rate'], $lang, $wantsJson, 429);
    }

    $nowIso = da_now();
    $year = gmdate('Y');
    $db->exec('BEGIN IMMEDIATE');
    try {
        $stSeq = $db->query("SELECT data_json FROM docs WHERE doc_type = 'LEAD'");
        $maxSeq = 0;
        foreach ($stSeq->fetchAll() as $r) {
            $jd = json_decode((string)$r['data_json'], true);
            $sq = (int)($jd['seq'] ?? 0);
            if ($sq > $maxSeq) {
                $maxSeq = $sq;
            }
        }
        $seq = $maxSeq + 1;
        $docNo = sprintf('LEAD-%s-%03d', $year, $seq);
        $docId = 'lead-' . base_convert((string)(int)(microtime(true) * 1000), 10, 36) . '-' . bin2hex(random_bytes(3));

        $kebParts = array_filter([
            $data['tipe'],
            $data['luas'] !== '' ? $data['luas'] . ' m²' : '',
            $data['mulai'] !== '' ? 'mulai ' . $data['mulai'] : '',
        ]);
        $catLines = array_filter([
            $data['pesan'],
            $data['email'] !== '' ? 'Email: ' . $data['email'] : '',
            $data['budget'] !== '' ? 'Kisaran anggaran: ' . $data['budget'] : '',
            $data['mulai'] !== '' ? 'Rencana mulai: ' . $data['mulai'] : '',
            $data['utm_source'] !== '' ? 'UTM: ' . $data['utm_source'] . '/' . $data['utm_medium'] . '/' . $data['utm_campaign'] : '',
            $data['utm_content'] !== '' || $data['utm_term'] !== '' ? 'UTM detail: ' . $data['utm_content'] . ' ' . $data['utm_term'] : '',
            $data['referrer'] !== '' ? 'Referrer: ' . $data['referrer'] : '',
        ]);

        $docObj = [
            'id'         => $docId,
            'type'       => 'LEAD',
            'project'    => '_global',
            'no'         => $docNo,
            'seq'        => $seq,
            'rev'        => 0,
            'title'      => '',
            'status'     => 'aktif',
            'author'     => 'web-form',
            'authorName' => 'Form Situs Web',
            'created'    => $nowIso,
            'updated'    => $nowIso,
            'data'       => [
                'nama'         => $data['nama'],
                'kontak'       => $data['whatsapp'] . ($data['email'] !== '' ? ' · ' . $data['email'] : ''),
                'email'        => $data['email'],
                'sumber'       => 'Situs web (form brief)',
                'tahap'        => 'Prospek',
                'kebutuhan'    => implode(' · ', $kebParts),
                'lokasi'       => $data['lokasi'],
                'anggaran'     => $data['budget'],
                'luas'         => $data['luas'],
                'jadwal'       => $data['mulai'],
                'catatan'      => implode("\n", $catLines),
                'leadId'       => $leadId,
                'lang'         => $lang,
                'utm_source'   => $data['utm_source'],
                'utm_medium'   => $data['utm_medium'],
                'utm_campaign' => $data['utm_campaign'],
                'utm_content'  => $data['utm_content'],
                'utm_term'     => $data['utm_term'],
                'referrer'     => $data['referrer'],
            ],
            'history'    => [
                ['t' => $nowIso, 'by' => 'web-form', 'action' => 'Dibuat dari form situs', 'note' => $data['halaman']],
            ],
            'links'      => [],
        ];

        $db->prepare('
            INSERT INTO docs (id, code, project_code, doc_type, status, data_json, created_by, updated_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ')->execute([
            $docId,
            $docNo,
            '_global',
            'LEAD',
            'aktif',
            json_encode($docObj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'web-form',
            'web-form',
            $nowIso,
            $nowIso,
        ]);

        $db->prepare('
            INSERT INTO leads (
                id, created_at, lang, nama, kontak, email, kota, layanan, luas, anggaran, jadwal,
                deskripsi, utm_source, utm_medium, utm_campaign, referrer, status, doc_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ')->execute([
            $leadId,
            $nowIso,
            $lang,
            $data['nama'],
            $data['whatsapp'],
            $data['email'],
            $data['lokasi'],
            $data['tipe'],
            $data['luas'],
            $data['budget'],
            $data['mulai'],
            $data['pesan'],
            $data['utm_source'],
            $data['utm_medium'],
            $data['utm_campaign'],
            $data['referrer'],
            'Baru',
            $docId,
        ]);

        // Notifikasi untuk CEO, Head, dan tim Administrasi
        $stUsers = $db->query("SELECT username FROM users WHERE approved = 1 AND active = 1 AND (LOWER(tier) IN ('ceo', 'head') OR LOWER(division) = 'administrasi')");
        $insNotif = $db->prepare('
            INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $notifTitle = 'Brief proyek baru: ' . $data['nama'] . ($data['lokasi'] !== '' ? ' (' . $data['lokasi'] . ')' : '');
        $notifMeta = json_encode([
            'from'     => 'web-form',
            'fromName' => 'Form Situs Web',
            'type'     => 'lead',
            'docId'    => $docId,
            'docType'  => 'LEAD',
            'project'  => '_global',
        ], JSON_UNESCAPED_UNICODE);
        foreach ($stUsers->fetchAll() as $uRow) {
            $insNotif->execute([
                'n-' . bin2hex(random_bytes(8)),
                (string)$uRow['username'],
                $notifTitle,
                $data['tipe'],
                'crm/#LEAD:' . $docId,
                '[]',
                $notifMeta ?: '{}',
                $nowIso,
            ]);
        }

        $db->exec('COMMIT');
        $savedDb = true;
        da_audit($db, 'web-form', 'Brief baru', $docNo, ['leadId' => $leadId, 'nama' => $data['nama']]);
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->exec('ROLLBACK');
        }
        throw $e;
    }
} catch (Throwable $e) {
    @file_put_contents(
        $dir . '/mail-errors.log',
        '[' . gmdate('c') . '] SQLite brief error (' . $leadId . '): ' . $e->getMessage() . "\n",
        FILE_APPEND | LOCK_EX
    );
}

/* --- Simpan salinan cadangan ke CSV --- */
$savedCsv = false;
if ($CONFIG['save_csv']) {
    $csv = $dir . '/brief.csv';
    $isNew = !file_exists($csv);
    $fh = @fopen($csv, 'a');
    if ($fh) {
        flock($fh, LOCK_EX);
        if ($isNew) {
            fputcsv($fh, array_keys($data));
        }
        $row = array_map('brief_csv_safe', array_values($data));
        $savedCsv = fputcsv($fh, $row) !== false;
        flock($fh, LOCK_UN);
        fclose($fh);
    }
}

/* --- Kirim email notifikasi --- */
$subject = 'Brief proyek baru: ' . $data['nama'] . ($data['lokasi'] ? ' (' . $data['lokasi'] . ')' : '');
$lines = [];
foreach ($data as $k => $v) {
    if ($v !== '') {
        $lines[] = str_pad(ucfirst($k), 13) . ': ' . $v;
    }
}
$lines[] = '';
$lines[] = 'ID Lead      : ' . $leadId . ($docId !== '' ? ' (' . $docId . ')' : '');
$lines[] = 'Balas lewat WhatsApp: https://wa.me/' . (substr($digits, 0, 1) === '0' ? '62' . substr($digits, 1) : $digits);
$body = implode("\n", $lines);
$headers = [
    'From: do/ing architecture <' . $CONFIG['from'] . '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    'X-Mailer: doing-architecture-form',
];

error_clear_last();
$mailed = @mail($CONFIG['to'], '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), '-f' . $CONFIG['from']);
if (!$mailed) {
    $lastErr = error_get_last();
    $errMsg = is_array($lastErr) ? ($lastErr['message'] ?? 'mail() returned false') : 'mail() returned false';
    @file_put_contents(
        $dir . '/mail-errors.log',
        '[' . gmdate('c') . '] mail() failed for ' . $leadId . ': ' . $errMsg . "\n",
        FILE_APPEND | LOCK_EX
    );
}

if ($savedDb || $savedCsv || $mailed) {
    brief_respond(true, $T['ok'], $lang, $wantsJson);
}
brief_respond(false, $T['fail'], $lang, $wantsJson, 500);

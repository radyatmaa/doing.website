<?php
/**
 * do/ing architecture — Public AI Architectural Consultant Chatbox → Auto-Lead to CRM (D2)
 * - GET  ?action=status      → cek apakah chatbox aktif & salam pembuka (tanpa membocorkan API key).
 * - POST action=message      → kirim pesan percakapan ke Gemini dengan konteks studio & guardrail ketat.
 * - POST action=submit_lead  → simpan brief hasil obrolan langsung ke tabel leads + dokumen LEAD-YYYY-NNN + notifikasi portal.
 */
declare(strict_types=1);

define('DA_AI_AS_LIB', true);
require_once __DIR__ . '/ai.php';

set_exception_handler(function (Throwable $e): void {
    error_log('chat.php: ' . $e->getMessage());
    if (!headers_sent()) {
        da_api_headers('application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode(['ok' => false, 'message' => 'Asisten sedang sibuk. Silakan hubungi kami lewat WhatsApp atau form brief.'], JSON_UNESCAPED_UNICODE);
});

da_api_headers('application/json; charset=utf-8');
$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

$keyReady = da_gemini_api_key($db) !== '';
$enabled = $keyReady && da_setting($db, 'ai_chat_enabled') === '1';

if ($method === 'GET') {
    da_json([
        'ok'         => true,
        'enabled'    => $enabled,
        'greetingId' => (string)(da_setting($db, 'ai_chat_greeting_id') ?? 'Halo! Saya asisten konsultasi do/ing architecture. Ceritakan rencana bangun, renovasi, atau interior Anda — saya siap bantu hingga menyiapkan brief untuk tim kami.'),
        'greetingEn' => (string)(da_setting($db, 'ai_chat_greeting_en') ?? 'Hello! I am the consultation assistant for do/ing architecture. Tell us about your build, renovation, or interior plans — I can help prepare a brief for our team.'),
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

// Validasi Origin agar endpoint publik tidak disalahgunakan dari situs lain
$origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
if ($origin !== '' && $origin !== 'null') {
    $origHost = strtolower((string)parse_url($origin, PHP_URL_HOST));
    $srvHost = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    $srvHostNoPort = explode(':', $srvHost)[0];
    $allowed = array_filter(['doing-architecture.com', 'www.doing-architecture.com', 'localhost', '127.0.0.1', $srvHostNoPort]);
    if ($origHost === '' || !in_array($origHost, $allowed, true)) {
        da_json(['ok' => false, 'message' => 'Asal permintaan tidak diizinkan.'], 403);
    }
}

$in = da_read_json(524288);
$action = strtolower(trim((string)($in['action'] ?? 'message')));
$lang = strtolower(trim((string)($in['lang'] ?? 'id'))) === 'en' ? 'en' : 'id';

function da_chat_push_lead(PDO $db, array $data, string $lang, string $page): array {
    $clean = static function (string $v, int $max = 200): string {
        $v = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? '';
        return mb_substr(trim(strip_tags($v)), 0, $max, 'UTF-8');
    };
    $cleanMultiline = static function (string $v, int $max = 3500): string {
        $v = str_replace(["\r\n", "\r"], "\n", $v);
        $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/u', ' ', $v) ?? '';
        return mb_substr(trim(strip_tags($v)), 0, $max, 'UTF-8');
    };
    $nama   = $clean((string)($data['nama'] ?? ''), 100);
    $wa     = $clean((string)($data['whatsapp'] ?? ''), 30);
    $email  = $clean((string)($data['email'] ?? ''), 160);
    $lokasi = $clean((string)($data['lokasi'] ?? ''), 150);
    $tipe   = $clean((string)($data['tipe'] ?? ''), 80);
    $luas   = $clean((string)($data['luas'] ?? ''), 30);
    $budget = $clean((string)($data['budget'] ?? ''), 80);
    $mulai  = $clean((string)($data['mulai'] ?? ''), 80);
    $pesan  = $cleanMultiline((string)($data['briefSummary'] ?? $data['pesan'] ?? ''), 3500);
    $page   = $clean($page, 200);

    $digits = preg_replace('/\D/', '', $wa) ?? '';
    $emailOk = $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    if ($nama === '' || strlen($digits) < 9 || strlen($digits) > 16 || !$emailOk || $pesan === '') {
        return ['ok' => false, 'reason' => 'incomplete'];
    }

    $nowIso = da_now();
    $year = gmdate('Y');
    $leadId = 'lead-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3));
    $docId = 'lead-' . base_convert((string)(int)(microtime(true) * 1000), 10, 36) . '-' . bin2hex(random_bytes(3));

    $db->exec('BEGIN IMMEDIATE');
    try {
        $maxSeq = 0;
        foreach ($db->query("SELECT data_json FROM docs WHERE doc_type = 'LEAD'")->fetchAll() as $r) {
            $jd = json_decode((string)$r['data_json'], true);
            $sq = (int)($jd['seq'] ?? 0);
            if ($sq > $maxSeq) {
                $maxSeq = $sq;
            }
        }
        $seq = $maxSeq + 1;
        $docNo = sprintf('LEAD-%s-%03d', $year, $seq);
        $keb = implode(' · ', array_filter([$tipe, $luas !== '' ? $luas . ' m²' : '', $mulai !== '' ? 'mulai ' . $mulai : '']));
        $cat = implode("\n", array_filter([
            $pesan,
            'Email: ' . $email,
            $budget !== '' ? 'Kisaran anggaran: ' . $budget : '',
            $mulai !== '' ? 'Rencana mulai: ' . $mulai : '',
            'Sumber: Tanya Kami (AI Situs Web — Auto Brief)',
        ]));

        $docObj = [
            'id'         => $docId,
            'type'       => 'LEAD',
            'project'    => '_global',
            'no'         => $docNo,
            'seq'        => $seq,
            'rev'        => 0,
            'title'      => '',
            'status'     => 'aktif',
            'author'     => 'ai-chatbox',
            'authorName' => 'Tanya Kami (AI Situs Web)',
            'created'    => $nowIso,
            'updated'    => $nowIso,
            'data'       => [
                'nama'      => $nama,
                'kontak'    => $wa . ' · ' . $email,
                'email'     => $email,
                'sumber'    => 'Tanya Kami (AI Situs Web)',
                'tahap'     => 'Prospek',
                'kebutuhan' => $keb,
                'lokasi'    => $lokasi,
                'anggaran'  => $budget,
                'luas'      => $luas,
                'jadwal'    => $mulai,
                'catatan'   => $cat,
                'leadId'    => $leadId,
                'lang'      => $lang,
            ],
            'history'    => [
                ['t' => $nowIso, 'by' => 'ai-chatbox', 'action' => 'Brief dirangkum & dikirim otomatis oleh AI', 'note' => $page],
            ],
            'links'      => [],
        ];

        $db->prepare('
            INSERT INTO docs (id, code, project_code, doc_type, status, data_json, created_by, updated_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ')->execute([$docId, $docNo, '_global', 'LEAD', 'aktif', json_encode($docObj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 'ai-chatbox', 'ai-chatbox', $nowIso, $nowIso]);

        $db->prepare('
            INSERT INTO leads (id, created_at, lang, nama, kontak, email, kota, layanan, luas, anggaran, jadwal, deskripsi, utm_source, utm_medium, utm_campaign, referrer, status, doc_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ')->execute([$leadId, $nowIso, $lang, $nama, $wa, $email, $lokasi, $tipe, $luas, $budget, $mulai, $pesan, 'ai-chatbox', 'website', 'consultant', $page, 'Baru', $docId]);

        $stUsers = $db->query("SELECT username FROM users WHERE approved = 1 AND active = 1 AND (LOWER(tier) IN ('ceo', 'head') OR LOWER(division) = 'administrasi')");
        $insNotif = $db->prepare('INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $notifTitle = 'Lead baru dari Tanya Kami: ' . $nama . ($lokasi !== '' ? ' (' . $lokasi . ')' : '');
        $notifMeta = json_encode(['from' => 'ai-chatbox', 'fromName' => 'Tanya Kami (AI)', 'type' => 'lead', 'docId' => $docId, 'docType' => 'LEAD', 'project' => '_global'], JSON_UNESCAPED_UNICODE);
        foreach ($stUsers->fetchAll() as $uRow) {
            $insNotif->execute(['n-' . bin2hex(random_bytes(8)), (string)$uRow['username'], $notifTitle, $tipe ?: 'Konsultasi AI', 'crm/#LEAD:' . $docId, '[]', $notifMeta ?: '{}', $nowIso]);
        }

        $db->exec('COMMIT');
        da_audit($db, 'ai-chatbox', 'Lead otomatis dari Tanya Kami AI', $docNo, ['leadId' => $leadId, 'nama' => $nama]);
        return ['ok' => true, 'leadNo' => $docNo, 'summary' => $pesan];
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->exec('ROLLBACK');
        }
        throw $e;
    }
}

/* ---------------- 1. Kirim Brief Chat → Lead CRM (kompatibilitas) ---------------- */
if ($action === 'submit_lead') {
    if (!da_rate_limit($db, 'ai_chat_lead:' . da_client_ip(), 8, 3600)) {
        da_json(['ok' => false, 'message' => $lang === 'en' ? 'Too many submissions. Please contact us via WhatsApp.' : 'Terlalu banyak kiriman dari jaringan ini. Silakan hubungi kami lewat WhatsApp.'], 429);
    }
    $resLead = da_chat_push_lead($db, $in, $lang, trim((string)($in['halaman'] ?? '')));
    if (empty($resLead['ok'])) {
        da_json([
            'ok'      => false,
            'message' => $lang === 'en'
                ? 'Please fill in your name, valid WhatsApp number, valid email, and project summary.'
                : 'Mohon lengkapi nama, nomor WhatsApp (9–16 digit), email yang valid, dan ringkasan proyek.',
        ], 422);
    }
    da_json([
        'ok'      => true,
        'leadNo'  => $resLead['leadNo'],
        'message' => $lang === 'en'
            ? 'Thank you! Your brief (' . $resLead['leadNo'] . ') has been sent to our studio CRM. Our team will reach out via WhatsApp shortly.'
            : 'Terima kasih! Brief Anda (' . $resLead['leadNo'] . ') sudah masuk ke tim do/ing architecture. Tim kami akan segera menghubungi Anda via WhatsApp.',
    ]);
}

/* ---------------- 2. Pesan Percakapan AI + Auto-Push Brief ke CRM ---------------- */
if (!$enabled) {
    da_json(['ok' => false, 'message' => $lang === 'en' ? 'Assistant is currently paused.' : 'Layanan chat sedang nonaktif. Silakan gunakan tombol WhatsApp atau form brief.'], 503);
}
if (!da_rate_limit($db, 'ai_chat_msg:' . da_client_ip(), 25, 3600)) {
    da_json(['ok' => false, 'message' => $lang === 'en' ? 'Message limit reached. Please continue via WhatsApp or our brief form.' : 'Batas percakapan per jam tercapai. Silakan lanjutkan lewat WhatsApp atau form brief.'], 429);
}

$history = is_array($in['history'] ?? null) ? array_slice($in['history'], -14) : [];
$msg = trim((string)($in['message'] ?? ''));
$alreadySubmitted = !empty($in['leadAlreadySubmitted']);
$page = trim((string)($in['halaman'] ?? ''));
if ($msg === '' || mb_strlen($msg, 'UTF-8') > 1200) {
    da_json(['ok' => false, 'message' => $lang === 'en' ? 'Please enter a short message (max 1200 chars).' : 'Tuliskan pertanyaan singkat Anda (maks. 1200 karakter).'], 400);
}

// Kumpulkan konteks studio nyata dari SQLite (hanya data publik tayang)
$portfolioSnippets = [];
try {
    foreach ($db->query("SELECT data_json FROM cms_items WHERE kind = 'portofolio' AND status = 'tayang' ORDER BY sort_order ASC LIMIT 8")->fetchAll() as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (!is_array($d)) {
            continue;
        }
        $t = trim((string)($d['t']['id']['title'] ?? ''));
        if ($t !== '') {
            $portfolioSnippets[] = $t . ' (' . trim((string)($d['location'] ?? 'Jakarta')) . ', ' . trim((string)($d['scope'] ?? 'Design & Build')) . ')';
        }
    }
} catch (Throwable $e) {
}

$scGlobal = [];
try {
    $rawSc = $db->query("SELECT data_json FROM cms_settings WHERE kind = 'site_content' LIMIT 1")->fetchColumn();
    if (is_string($rawSc)) {
        $dec = json_decode($rawSc, true);
        if (is_array($dec['global'] ?? null)) {
            $scGlobal = $dec['global'];
        }
    }
} catch (Throwable $e) {
}
$area = trim((string)($scGlobal['seo_service_area'] ?? '')) ?: 'Jakarta, Bogor, Depok, Tangerang, Bekasi';

$sysPrompt = "Anda adalah konsultan arsitektur & konstruksi senior untuk studio Design & Build \"do/ing architecture\" (Jakarta Selatan). "
    . "Layanan studio: Design & Build satu pintu (desain, RAB terbuka per item, izin PBG, konstruksi), Jasa Arsitek, Kontraktor Rumah, Renovasi Rumah, dan Desain & Build Interior. Area layanan: {$area}. "
    . (count($portfolioSnippets) > 0 ? 'Contoh portofolio tayang: ' . implode('; ', $portfolioSnippets) . '. ' : '')
    . "ATURAN KETAT:\n"
    . "1. Jawab HANYA seputar arsitektur, desain interior, konstruksi, renovasi, RAB/jadwal, dan layanan do/ing architecture. Jika pengguna bertanya topik di luar itu (coding, politik, PR sekolah, dll.), tolak sopan dan arahkan kembali ke konsultasi proyek.\n"
    . "2. Jangan menjanjikan harga fix per m²; jelaskan bahwa do/ing architecture menyusun RAB terbuka per item setelah memahami kebutuhan & survei lokasi.\n"
    . "3. Jawab ringkas, tenang, elegan, dan hangat (maksimal 3-4 kalimat per balasan) sesuai bahasa pengguna (Indonesia atau Inggris).\n"
    . "4. Secara natural gali kebutuhan proyek (tipe/lingkup, lokasi, perkiraan luas m², kisaran anggaran, rencana mulai, dan kebutuhan ruang/gaya) serta minta Nama lengkap, nomor WhatsApp, dan alamat Email agar Anda bisa langsung merangkum dan meneruskan brief ke tim studio.\n"
    . "5. PENTING (AUTO-PUSH BRIEF): Begitu percakapan sudah memiliki cukup gambaran kebutuhan proyek + Nama + nomor WhatsApp (9–16 digit) + Email yang valid, set \"readyForBrief\": true, susun \"briefSummary\" berupa rangkuman & interpretasi arsitektural yang rapi, terstruktur, dan mudah dibaca tim studio (mencakup tipe proyek, lokasi, perkiraan luas, anggaran, jadwal mulai, serta interpretasi kebutuhan ruang/desain klien), dan sampaikan pada \"reply\" bahwa Anda telah merangkum dan meneruskan brief tersebut langsung ke tim do/ing architecture.\n"
    . ($alreadySubmitted ? "6. Brief untuk percakapan ini SUDAH terkirim ke tim; set \"readyForBrief\": false dan lanjutkan menjawab pertanyaan tambahan dengan ramah.\n" : "")
    . "WAJIB balas HANYA dalam JSON valid berformat: "
    . '{"reply": string, "extracted": {"nama": string, "whatsapp": string, "email": string, "lokasi": string, "tipe": string, "luas": string, "budget": string, "mulai": string, "pesan": string}, "briefSummary": string, "readyForBrief": boolean}'
    . da_ai_memories_prompt($db, 'chat');

$contents = [];
foreach ($history as $turn) {
    if (!is_array($turn)) {
        continue;
    }
    $role = ($turn['role'] ?? '') === 'model' ? 'model' : 'user';
    $txt = mb_substr(trim((string)($turn['text'] ?? '')), 0, 1200);
    if ($txt !== '') {
        $contents[] = ['role' => $role, 'parts' => [['text' => $txt]]];
    }
}
$contents[] = ['role' => 'user', 'parts' => [['text' => $msg]]];

$res = da_gemini_call($db, $sysPrompt, $contents, ['json' => true, 'temperature' => 0.45, 'maxOutputTokens' => 900]);
if (!$res['ok']) {
    da_json(['ok' => false, 'message' => $lang === 'en' ? 'Unable to reach our assistant right now. Please try WhatsApp.' : 'Layanan chat sedang tidak terjangkau. Silakan hubungi via WhatsApp.'], 502);
}

$j = is_array($res['json']) ? $res['json'] : ['reply' => $res['text'], 'extracted' => [], 'briefSummary' => '', 'readyForBrief' => false];
$reply = trim((string)($j['reply'] ?? $res['text']));
$ext = is_array($j['extracted'] ?? null) ? $j['extracted'] : [];
$briefSummary = trim((string)($j['briefSummary'] ?? ($ext['pesan'] ?? '')));

$extractedClean = [
    'nama'         => trim((string)($ext['nama'] ?? '')),
    'whatsapp'     => trim((string)($ext['whatsapp'] ?? '')),
    'email'        => trim((string)($ext['email'] ?? '')),
    'lokasi'       => trim((string)($ext['lokasi'] ?? '')),
    'tipe'         => trim((string)($ext['tipe'] ?? '')),
    'luas'         => trim((string)($ext['luas'] ?? '')),
    'budget'       => trim((string)($ext['budget'] ?? '')),
    'mulai'        => trim((string)($ext['mulai'] ?? '')),
    'pesan'        => trim((string)($ext['pesan'] ?? '')),
    'briefSummary' => $briefSummary,
];

$leadSubmitted = false;
$leadNo = '';
if (!$alreadySubmitted && !empty($j['readyForBrief'])) {
    if (da_rate_limit($db, 'ai_chat_lead:' . da_client_ip(), 8, 3600)) {
        $pushed = da_chat_push_lead($db, $extractedClean, $lang, $page);
        if (!empty($pushed['ok'])) {
            $leadSubmitted = true;
            $leadNo = (string)$pushed['leadNo'];
            $briefSummary = (string)$pushed['summary'];
        }
    }
}

da_json([
    'ok'            => true,
    'reply'         => $reply,
    'extracted'     => $extractedClean,
    'briefSummary'  => $briefSummary,
    'leadSubmitted' => $leadSubmitted,
    'leadNo'        => $leadNo,
]);

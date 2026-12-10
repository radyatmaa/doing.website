<?php
/**
 * do/ing architecture — Gemini AI Backend (Editorial Portofolio/Jurnal/Tim + SEO + Pengaturan CEO)
 * - API Key Gemini disimpan terenkripsi AES-256-GCM (crypto.php) di tabel settings SQLite (tahan redeploy).
 * - Tidak pernah mengekspos API Key ke browser.
 * - Mendukung:
 *   1. CEO Config: get_config, save_config, test_key
 *   2. Portofolio & Jurnal AI: translate_en, grammar, suggest, seo
 *   3. Tim Studio AI: translate_en, polish
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/crypto.php';

const DA_GEMINI_MODELS = [
    'gemini-2.5-flash',
    'gemini-3.8-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-pro',
];

function da_gemini_norm_model(string $m): string {
    $m = trim($m);
    $m = preg_replace('/^models\//i', '', $m) ?? $m;
    if ($m === '' || !preg_match('/^[a-z0-9][a-z0-9._-]{2,64}$/i', $m)) {
        return '';
    }
    return $m;
}

function da_gemini_api_key(PDO $db): string {
    $envKey = trim((string)(getenv('GEMINI_API_KEY') ?: ''));
    if ($envKey !== '') {
        return $envKey;
    }
    $enc = da_setting($db, 'gemini_api_key_enc');
    if (!is_string($enc) || trim($enc) === '') {
        return '';
    }
    $dec = da_decrypt($enc, 'gemini_api_key');
    return is_string($dec) ? trim($dec) : '';
}

function da_gemini_model(PDO $db): string {
    $m = da_gemini_norm_model((string)(da_setting($db, 'gemini_model') ?? ''));
    if ($m === '' || strcasecmp($m, 'gemini-2.0-flash') === 0) {
        return 'gemini-2.5-flash';
    }
    return $m;
}

function da_gemini_mask(string $key): string {
    $len = strlen($key);
    if ($len <= 8) {
        return $len > 0 ? str_repeat('•', $len) : '';
    }
    return substr($key, 0, 6) . '••••••••' . substr($key, -4);
}

/**
 * Ambil daftar memori aktif untuk disisipkan ke system prompt Gemini.
 * $target: 'chat' (all + chat) | 'editorial' (all + editorial)
 */
function da_ai_memories_prompt(PDO $db, string $target = 'chat', int $maxChars = 24000): string {
    $scopes = $target === 'editorial' ? ['all', 'editorial'] : ['all', 'chat'];
    try {
        $st = $db->prepare('SELECT title, content FROM ai_memories WHERE active = 1 AND scope IN (?, ?) ORDER BY updated_at DESC');
        $st->execute([$scopes[0], $scopes[1]]);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return '';
    }
    if (!$rows) {
        return '';
    }
    $chunks = [];
    $used = 0;
    foreach ($rows as $r) {
        $title = trim((string)($r['title'] ?? 'Aturan Studio'));
        $body = trim((string)($r['content'] ?? ''));
        if ($body === '') {
            continue;
        }
        $block = "### {$title}\n{$body}";
        $len = mb_strlen($block, 'UTF-8');
        if ($used + $len > $maxChars) {
            $rem = $maxChars - $used;
            if ($rem > 200) {
                $chunks[] = mb_substr($block, 0, $rem, 'UTF-8') . '…';
            }
            break;
        }
        $chunks[] = $block;
        $used += $len;
    }
    if (!$chunks) {
        return '';
    }
    return "\n\nMEMORI & ATURAN RESMI STUDIO (PRIORITAS TINGGI — WAJIB DIIKUTI):\n" . implode("\n\n", $chunks);
}

/**
 * HTTP GET/POST ringan ke Google Gemini API.
 */
function da_gemini_http(string $url, ?string $postBody = null, int $timeout = 35): array {
    $respRaw = '';
    $httpCode = 0;
    $errMsg = '';

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'Accept: application/json'],
        ];
        if ($postBody !== null) {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = $postBody;
        }
        curl_setopt_array($ch, $opts);
        $res = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $errMsg = curl_error($ch);
        curl_close($ch);
        if (is_string($res)) {
            $respRaw = $res;
        }
    } else {
        $httpOpts = [
            'method'        => $postBody !== null ? 'POST' : 'GET',
            'header'        => "Content-Type: application/json\r\nAccept: application/json\r\n",
            'timeout'       => $timeout,
            'ignore_errors' => true,
        ];
        if ($postBody !== null) {
            $httpOpts['content'] = $postBody;
        }
        $ctx = stream_context_create(['http' => $httpOpts]);
        $res = @file_get_contents($url, false, $ctx);
        if (is_string($res)) {
            $respRaw = $res;
        }
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $httpCode = (int)$m[1];
        }
    }
    return ['raw' => $respRaw, 'code' => $httpCode, 'err' => $errMsg];
}

/**
 * Ambil daftar model Gemini aktif (yang mendukung generateContent) langsung dari Google.
 */
function da_gemini_list_models(string $apiKey): array {
    if ($apiKey === '') {
        return ['ok' => false, 'models' => [], 'error' => 'Gemini API Key belum diatur.'];
    }
    $url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=' . rawurlencode($apiKey);
    $r = da_gemini_http($url, null, 20);
    if ($r['raw'] === '') {
        return ['ok' => false, 'models' => [], 'error' => 'Gagal menghubungi Google AI API' . ($r['err'] !== '' ? ': ' . $r['err'] : '.')];
    }
    $dec = json_decode($r['raw'], true);
    if (!is_array($dec) || $r['code'] >= 400 || isset($dec['error'])) {
        $msg = (string)($dec['error']['message'] ?? ('HTTP ' . $r['code']));
        return ['ok' => false, 'models' => [], 'error' => 'Gemini API error: ' . $msg];
    }
    $out = [];
    foreach (($dec['models'] ?? []) as $m) {
        if (!is_array($m)) {
            continue;
        }
        $methods = is_array($m['supportedGenerationMethods'] ?? null) ? $m['supportedGenerationMethods'] : [];
        if (!in_array('generateContent', $methods, true)) {
            continue;
        }
        $id = da_gemini_norm_model((string)($m['name'] ?? ''));
        if ($id === '' || stripos($id, 'gemini') !== 0) {
            continue;
        }
        if (preg_match('/(embedding|aqa|imagen|veo|tts|audio|robotics|computer-use|image-generation)/i', $id)) {
            continue;
        }
        $out[] = [
            'id'          => $id,
            'displayName' => trim((string)($m['displayName'] ?? $id)),
        ];
    }
    usort($out, function (array $a, array $b): int {
        return strnatcasecmp($b['id'], $a['id']);
    });
    return ['ok' => true, 'models' => $out, 'error' => ''];
}

/**
 * Ekstrak teks dari file PDF secara ringan (pdftotext jika ada, fallback parser PHP).
 */
function da_extract_pdf_text(string $bin): string {
    $tmp = @tempnam(sys_get_temp_dir(), 'dapdf_');
    if (is_string($tmp)) {
        @file_put_contents($tmp, $bin);
        if (function_exists('shell_exec')) {
            $hasBin = trim((string)@shell_exec('command -v pdftotext 2>/dev/null'));
            if ($hasBin !== '') {
                $txt = (string)@shell_exec('pdftotext ' . escapeshellarg($tmp) . ' - 2>/dev/null');
                @unlink($tmp);
                $txt = trim(preg_replace('/[ \t]+/', ' ', $txt) ?? $txt);
                if ($txt !== '') {
                    return $txt;
                }
            }
        }
        @unlink($tmp);
    }
    // Pure-PHP fallback: decompress FlateDecode streams & extract PDF literal strings
    $chunks = [];
    if (preg_match_all('/stream\r?\n(.*?)\r?\nendstream/s', $bin, $matches)) {
        foreach ($matches[1] as $rawStream) {
            $decoded = @gzuncompress($rawStream);
            if ($decoded === false) {
                $decoded = @gzinflate($rawStream);
            }
            $src = is_string($decoded) ? $decoded : $rawStream;
            if (preg_match_all('/\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\)\s*(?:Tj|\'|")/s', $src, $t1)) {
                foreach ($t1[1] as $s) {
                    $chunks[] = stripcslashes($s);
                }
            }
            if (preg_match_all('/\[(.*?)\]\s*TJ/s', $src, $t2)) {
                foreach ($t2[1] as $arr) {
                    if (preg_match_all('/\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\)/s', $arr, $t3)) {
                        $chunks[] = implode('', array_map('stripcslashes', $t3[1]));
                    }
                }
            }
        }
    }
    $joined = trim(preg_replace('/\s+/', ' ', implode("\n", $chunks)) ?? '');
    return preg_replace('/[^\P{C}\n\t]+/u', '', $joined) ?? '';
}

/**
 * Panggil Google Gemini REST API (generateContent) dengan auto-fallback bila model sudah pensiun.
 * Mengembalikan ['ok' => bool, 'text' => string, 'json' => ?array, 'error' => string, 'model' => string].
 */
function da_gemini_call(PDO $db, string $systemPrompt, array $contents, array $opts = []): array {
    $apiKey = trim((string)($opts['apiKey'] ?? '')) ?: da_gemini_api_key($db);
    if ($apiKey === '') {
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gemini API Key belum diatur oleh CEO di Portal (D10 › Jurnal & Situs).', 'model' => ''];
    }
    $model = da_gemini_norm_model((string)($opts['model'] ?? '')) ?: da_gemini_model($db);
    $wantJson = !empty($opts['json']);
    $temp = isset($opts['temperature']) ? (float)$opts['temperature'] : ($wantJson ? 0.35 : 0.55);
    $maxTokens = isset($opts['maxOutputTokens']) ? (int)$opts['maxOutputTokens'] : 4096;
    $allowFallback = !isset($opts['noFallback']) || !$opts['noFallback'];

    $payload = [
        'systemInstruction' => [
            'parts' => [['text' => $systemPrompt]],
        ],
        'contents' => $contents,
        'generationConfig' => [
            'temperature'     => $temp,
            'maxOutputTokens' => $maxTokens,
        ],
    ];
    if ($wantJson) {
        $payload['generationConfig']['responseMimeType'] = 'application/json';
    }

    $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($body)) {
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gagal menyusun payload Gemini.', 'model' => $model];
    }

    $tryModels = [$model];
    $tried = [];
    $lastError = 'Gagal menghubungi Gemini.';

    while ($tryModels) {
        $curModel = array_shift($tryModels);
        if (isset($tried[$curModel])) {
            continue;
        }
        $tried[$curModel] = true;

        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($curModel) . ':generateContent?key=' . rawurlencode($apiKey);
        $http = da_gemini_http($url, $body, 35);
        $respRaw = $http['raw'];
        $httpCode = $http['code'];
        $errMsg = $http['err'];

        if ($respRaw === '') {
            $lastError = 'Gagal terhubung ke server Gemini' . ($errMsg !== '' ? ': ' . $errMsg : '.');
            break;
        }
        $dec = json_decode($respRaw, true);
        if (!is_array($dec)) {
            $lastError = 'Respons Gemini tidak valid (HTTP ' . $httpCode . ').';
            break;
        }
        if ($httpCode >= 400 || isset($dec['error'])) {
            $gMsg = (string)($dec['error']['message'] ?? ('HTTP ' . $httpCode));
            $lastError = 'Gemini API error: ' . $gMsg;
            $isRetired = $httpCode === 404 || stripos($gMsg, 'no longer available') !== false || stripos($gMsg, 'not found') !== false || stripos($gMsg, 'deprecated') !== false;
            if ($allowFallback && $isRetired) {
                if (preg_match('/use\s+models\/([a-z0-9._-]+)/i', $gMsg, $sm)) {
                    $suggested = da_gemini_norm_model($sm[1]);
                    if ($suggested !== '' && !isset($tried[$suggested])) {
                        array_unshift($tryModels, $suggested);
                    }
                }
                foreach (['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'] as $fb) {
                    if (!isset($tried[$fb])) {
                        $tryModels[] = $fb;
                    }
                }
                continue;
            }
            break;
        }

        $parts = $dec['candidates'][0]['content']['parts'] ?? [];
        $text = '';
        if (is_array($parts)) {
            foreach ($parts as $p) {
                if (is_array($p) && isset($p['text']) && is_string($p['text'])) {
                    $text .= $p['text'];
                }
            }
        }
        $text = trim($text);
        if ($text === '') {
            $lastError = 'Gemini tidak mengembalikan teks jawaban.';
            break;
        }

        $parsed = null;
        if ($wantJson) {
            $clean = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', $text) ?? $text;
            $j = json_decode(trim($clean), true);
            if (is_array($j)) {
                $parsed = $j;
            }
        }
        return ['ok' => true, 'text' => $text, 'json' => $parsed, 'error' => '', 'model' => $curModel];
    }

    return ['ok' => false, 'text' => '', 'json' => null, 'error' => $lastError, 'model' => $model];
}

if (defined('DA_AI_AS_LIB') && DA_AI_AS_LIB) {
    return;
}

set_exception_handler(function (Throwable $e): void {
    error_log('ai.php: ' . $e->getMessage());
    if (!headers_sent()) {
        da_api_headers('application/json; charset=utf-8');
        http_response_code(500);
    }
    echo json_encode(['ok' => false, 'message' => 'Terjadi kesalahan server AI: ' . $e->getMessage()], JSON_UNESCAPED_UNICODE);
});

da_api_headers('application/json; charset=utf-8');
$db = da_db();
$user = da_require_auth();
$isCeo = da_tier_level((string)$user['tier']) >= 5;
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function da_ai_memories_list(PDO $db): array {
    try {
        $rows = $db->query('SELECT id, title, scope, source_type, filename, content, active, updated_by, created_at, updated_at FROM ai_memories ORDER BY updated_at DESC')->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return [];
    }
    return array_map(function (array $r): array {
        $content = (string)($r['content'] ?? '');
        return [
            'id'         => (string)$r['id'],
            'title'      => (string)$r['title'],
            'scope'      => (string)$r['scope'],
            'sourceType' => (string)$r['source_type'],
            'filename'   => (string)$r['filename'],
            'content'    => $content,
            'chars'      => mb_strlen($content, 'UTF-8'),
            'active'     => (int)$r['active'] === 1,
            'updatedBy'  => (string)$r['updated_by'],
            'updatedAt'  => (string)$r['updated_at'],
        ];
    }, $rows);
}

if ($method === 'GET') {
    $key = da_gemini_api_key($db);
    $resp = [
        'ok'             => true,
        'configured'     => $key !== '',
        'model'          => da_gemini_model($db),
        'models'         => DA_GEMINI_MODELS,
        'chatEnabled'    => da_setting($db, 'ai_chat_enabled') === '1',
        'canConfigure'   => $isCeo,
    ];
    if ($isCeo) {
        $resp['maskedKey'] = da_gemini_mask($key);
        $resp['fromEnv'] = trim((string)(getenv('GEMINI_API_KEY') ?: '')) !== '';
        $resp['greetingId'] = (string)(da_setting($db, 'ai_chat_greeting_id') ?? 'Halo! Saya asisten konsultasi do/ing architecture. Ceritakan rencana bangun, renovasi, atau interior Anda — saya siap bantu dari estimasi alur hingga penjadwalan survei.');
        $resp['greetingEn'] = (string)(da_setting($db, 'ai_chat_greeting_en') ?? 'Hello! I am the consultation assistant for do/ing architecture. Tell us about your new build, renovation, or interior plans — I can guide you on scope, process, and brief submission.');
        $resp['memories'] = da_ai_memories_list($db);
    }
    da_json($resp);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

/* ---------------- Upload file memory (multipart/form-data) ---------------- */
$ct = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
if (str_contains($ct, 'multipart/form-data')) {
    da_verify_csrf(isset($_POST['csrf']) ? (string)$_POST['csrf'] : null);
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mengunggah file memori AI.'], 403);
    }
    $f = $_FILES['file'] ?? null;
    if (!is_array($f) || (int)($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        da_json(['ok' => false, 'message' => 'File tidak diterima atau gagal diunggah.'], 400);
    }
    $size = (int)($f['size'] ?? 0);
    if ($size <= 0 || $size > 2 * 1024 * 1024) {
        da_json(['ok' => false, 'message' => 'Ukuran file memori maksimal 2 MB.'], 400);
    }
    $origName = basename((string)($f['name'] ?? 'memory.txt'));
    $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
    if (!in_array($ext, ['txt', 'md', 'csv', 'json', 'pdf'], true)) {
        da_json(['ok' => false, 'message' => 'Format didukung: .txt, .md, .csv, .json, atau .pdf (teks).'], 400);
    }
    $bin = @file_get_contents((string)$f['tmp_name']);
    if (!is_string($bin) || $bin === '') {
        da_json(['ok' => false, 'message' => 'File kosong atau tidak dapat dibaca.'], 400);
    }
    if ($ext === 'pdf') {
        $text = da_extract_pdf_text($bin);
        if (mb_strlen($text, 'UTF-8') < 10) {
            da_json(['ok' => false, 'message' => 'PDF tidak berisi teks yang dapat diekstrak (kemungkinan hasil scan gambar). Simpan sebagai .txt/.md atau tempel langsung di kolom teks.'], 422);
        }
    } else {
        // Hapus BOM UTF-8 bila ada
        $text = preg_replace('/^\xEF\xBB\xBF/', '', $bin) ?? $bin;
        if (!mb_check_encoding($text, 'UTF-8')) {
            $conv = @mb_convert_encoding($text, 'UTF-8', 'ISO-8859-1,Windows-1252');
            if (is_string($conv)) {
                $text = $conv;
            }
        }
        $text = trim($text);
    }
    if ($text === '') {
        da_json(['ok' => false, 'message' => 'Isi file kosong setelah dibaca.'], 422);
    }
    $text = mb_substr($text, 0, 40000, 'UTF-8');
    $title = trim((string)($_POST['title'] ?? ''));
    if ($title === '') {
        $title = pathinfo($origName, PATHINFO_FILENAME) ?: 'Dokumen Memori';
    }
    $title = mb_substr($title, 0, 120, 'UTF-8');
    $scope = strtolower(trim((string)($_POST['scope'] ?? 'all')));
    if (!in_array($scope, ['all', 'chat', 'editorial'], true)) {
        $scope = 'all';
    }
    $id = 'mem-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3));
    $now = da_now();
    $db->prepare('
        INSERT INTO ai_memories (id, title, scope, source_type, filename, content, active, updated_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    ')->execute([$id, $title, $scope, 'file', mb_substr($origName, 0, 160, 'UTF-8'), $text, (string)$user['username'], $now, $now]);
    da_audit($db, (string)$user['username'], 'Unggah memori AI', $title . ' (' . $origName . ')');
    da_json([
        'ok'       => true,
        'id'       => $id,
        'memories' => da_ai_memories_list($db),
        'message'  => 'File memori “' . $title . '” (' . mb_strlen($text, 'UTF-8') . ' karakter) berhasil disimpan & aktif.',
    ]);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
$action = strtolower(trim((string)($in['action'] ?? '')));

if ($action === 'list_models') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat memuat daftar model Gemini.'], 403);
    }
    $k = trim((string)($in['apiKey'] ?? '')) ?: da_gemini_api_key($db);
    $res = da_gemini_list_models($k);
    if (!$res['ok']) {
        da_json(['ok' => false, 'message' => $res['error']], 502);
    }
    da_json(['ok' => true, 'models' => $res['models'], 'message' => count($res['models']) . ' model Gemini aktif ditemukan.']);
}

if ($action === 'save_memory') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat menyimpan memori AI.'], 403);
    }
    $id = trim((string)($in['id'] ?? ''));
    $title = mb_substr(trim((string)($in['title'] ?? '')), 0, 120, 'UTF-8');
    $content = mb_substr(trim((string)($in['content'] ?? '')), 0, 40000, 'UTF-8');
    $scope = strtolower(trim((string)($in['scope'] ?? 'all')));
    if (!in_array($scope, ['all', 'chat', 'editorial'], true)) {
        $scope = 'all';
    }
    if ($title === '' || $content === '') {
        da_json(['ok' => false, 'message' => 'Judul dan isi aturan/memori wajib diisi.'], 400);
    }
    $now = da_now();
    if ($id !== '') {
        $st = $db->prepare('UPDATE ai_memories SET title = ?, scope = ?, content = ?, updated_by = ?, updated_at = ? WHERE id = ?');
        $st->execute([$title, $scope, $content, (string)$user['username'], $now, $id]);
        if ($st->rowCount() === 0) {
            $id = '';
        }
    }
    if ($id === '') {
        $id = 'mem-' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3));
        $db->prepare('
            INSERT INTO ai_memories (id, title, scope, source_type, filename, content, active, updated_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        ')->execute([$id, $title, $scope, 'text', '', $content, (string)$user['username'], $now, $now]);
    }
    da_audit($db, (string)$user['username'], 'Simpan memori AI', $title);
    da_json([
        'ok'       => true,
        'id'       => $id,
        'memories' => da_ai_memories_list($db),
        'message'  => 'Memori AI “' . $title . '” tersimpan di server.',
    ]);
}

if ($action === 'toggle_memory') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mengubah status memori AI.'], 403);
    }
    $id = trim((string)($in['id'] ?? ''));
    $active = !empty($in['active']) ? 1 : 0;
    if ($id === '') {
        da_json(['ok' => false, 'message' => 'ID memori tidak valid.'], 400);
    }
    $db->prepare('UPDATE ai_memories SET active = ?, updated_by = ?, updated_at = ? WHERE id = ?')
       ->execute([$active, (string)$user['username'], da_now(), $id]);
    da_json(['ok' => true, 'memories' => da_ai_memories_list($db), 'message' => $active ? 'Memori diaktifkan.' : 'Memori dinonaktifkan.']);
}

if ($action === 'delete_memory') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat menghapus memori AI.'], 403);
    }
    $id = trim((string)($in['id'] ?? ''));
    if ($id === '') {
        da_json(['ok' => false, 'message' => 'ID memori tidak valid.'], 400);
    }
    $db->prepare('DELETE FROM ai_memories WHERE id = ?')->execute([$id]);
    da_audit($db, (string)$user['username'], 'Hapus memori AI', $id);
    da_json(['ok' => true, 'memories' => da_ai_memories_list($db), 'message' => 'Memori AI dihapus.']);
}

if ($action === 'save_config') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mengatur Gemini API Key dan AI Chatbox.'], 403);
    }
    $apiKey = trim((string)($in['apiKey'] ?? ''));
    $clearKey = !empty($in['clearKey']);
    if ($clearKey) {
        $db->prepare("DELETE FROM settings WHERE key = 'gemini_api_key_enc'")->execute();
    } elseif ($apiKey !== '') {
        if (strlen($apiKey) < 20 || strlen($apiKey) > 200 || preg_match('/\s/', $apiKey)) {
            da_json(['ok' => false, 'message' => 'Format Gemini API Key tidak valid.'], 400);
        }
        $enc = da_encrypt($apiKey, 'gemini_api_key');
        da_setting_set($db, 'gemini_api_key_enc', $enc, (string)$user['username']);
    }
    if (isset($in['model'])) {
        $m = da_gemini_norm_model((string)$in['model']);
        if ($m !== '') {
            da_setting_set($db, 'gemini_model', $m, (string)$user['username']);
        }
    }
    if (array_key_exists('chatEnabled', $in)) {
        da_setting_set($db, 'ai_chat_enabled', !empty($in['chatEnabled']) ? '1' : '0', (string)$user['username']);
    }
    if (isset($in['greetingId'])) {
        da_setting_set($db, 'ai_chat_greeting_id', mb_substr(trim((string)$in['greetingId']), 0, 400), (string)$user['username']);
    }
    if (isset($in['greetingEn'])) {
        da_setting_set($db, 'ai_chat_greeting_en', mb_substr(trim((string)$in['greetingEn']), 0, 400), (string)$user['username']);
    }
    $finalKey = da_gemini_api_key($db);
    da_audit($db, (string)$user['username'], 'Perbarui pengaturan AI Gemini', $clearKey ? 'hapus key' : 'simpan');
    da_json([
        'ok'          => true,
        'configured'  => $finalKey !== '',
        'maskedKey'   => da_gemini_mask($finalKey),
        'model'       => da_gemini_model($db),
        'chatEnabled' => da_setting($db, 'ai_chat_enabled') === '1',
        'message'     => 'Pengaturan AI Gemini tersimpan terenkripsi di server (tahan redeploy).',
    ]);
}

if ($action === 'test_key') {
    if (!$isCeo) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat menguji koneksi Gemini.'], 403);
    }
    $testKey = trim((string)($in['apiKey'] ?? '')) ?: da_gemini_api_key($db);
    $testModel = da_gemini_norm_model((string)($in['model'] ?? '')) ?: da_gemini_model($db);
    $t0 = microtime(true);
    $res = da_gemini_call(
        $db,
        'Balas singkat dalam 1 kalimat bahasa Indonesia: konfirmasi koneksi siap membantu editorial arsitektur do/ing architecture.',
        [['role' => 'user', 'parts' => [['text' => 'Tes koneksi Gemini.']]]],
        ['apiKey' => $testKey, 'model' => $testModel, 'maxOutputTokens' => 120]
    );
    $ms = (int)round((microtime(true) - $t0) * 1000);
    if (!$res['ok']) {
        da_json(['ok' => false, 'message' => $res['error']], 502);
    }
    $note = ($res['model'] !== $testModel) ? ' (otomatis beralih ke ' . $res['model'] . ')' : '';
    da_json(['ok' => true, 'model' => $res['model'], 'ms' => $ms, 'reply' => $res['text'], 'message' => 'Koneksi Gemini berhasil (' . $res['model'] . ', ' . $ms . ' ms)' . $note . '.']);
}

if (!da_rate_limit($db, 'ai_editorial:' . (string)$user['username'], 60, 3600)) {
    da_json(['ok' => false, 'message' => 'Batas pemakaian AI editorial (60/jam) tercapai. Coba lagi sebentar.'], 429);
}

$editorialMem = da_ai_memories_prompt($db, 'editorial');

/* ---------------- Editorial AI: Portofolio & Jurnal ---------------- */
if ($action === 'portfolio_ai') {
    $task = strtolower(trim((string)($in['task'] ?? 'translate_en')));
    $kind = strtolower(trim((string)($in['kind'] ?? 'portofolio')));
    $lang = strtolower(trim((string)($in['lang'] ?? 'id'))) === 'en' ? 'en' : 'id';
    $payload = is_array($in['content'] ?? null) ? $in['content'] : [];
    $meta = is_array($in['meta'] ?? null) ? $in['meta'] : [];

    $inputJson = json_encode(['kind' => $kind, 'lang' => $lang, 'meta' => $meta, 'content' => $payload], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    if ($task === 'translate_en') {
        $sys = 'You are the senior architectural editor for "do/ing architecture", a minimalist Design & Build studio in Jakarta, Indonesia. '
             . 'Translate the provided Indonesian portfolio/journal JSON into crisp, natural, monograph-quality British/international architectural English. '
             . 'Keep exact block types ("p", "h", "q", "ul", "img") and array length. For "p" blocks, preserve runs structure [{x, b?, i?, a?}]. '
             . 'For "img" blocks, preserve "src", "srcset", "width", "height" unchanged, translating only "cap", "alt", and "resume". '
             . 'Return ONLY valid JSON with keys: {"title": string, "sub": string, "summary": string, "coverResume": string, "blocks": array}.';
    } elseif ($task === 'grammar') {
        $langLabel = $lang === 'en' ? 'English' : 'Bahasa Indonesia';
        $sys = 'You are the senior architectural copy editor for "do/ing architecture". '
             . 'Correct spelling, grammar, punctuation, and awkward phrasing in ' . $langLabel . ' while preserving the author\'s exact facts, numbers, and minimalist calm tone. '
             . 'Keep exact block types and structure. For "img" blocks, preserve URLs/dimensions unchanged. '
             . 'Return ONLY valid JSON: {"title": string, "sub": string, "summary": string, "coverResume": string, "blocks": array, "notes": string}.';
    } elseif ($task === 'suggest') {
        $langLabel = $lang === 'en' ? 'English' : 'Bahasa Indonesia';
        $sys = 'You are the editorial director of "do/ing architecture" (minimalist monochrome Design & Build studio in Jakarta). '
             . 'Elevate the provided draft in ' . $langLabel . ' into refined, concise, authentic architectural monograph writing — clear, tactile, grounded in light, material, structure, and livability (avoid cliché marketing hype). '
             . 'Also suggest 3 refined alternative headlines in "altTitles". Keep exact block types and preserve image URLs. '
             . 'Return ONLY valid JSON: {"title": string, "sub": string, "summary": string, "coverResume": string, "blocks": array, "altTitles": [string, string, string], "notes": string}.';
    } elseif ($task === 'seo') {
        $sys = 'You are an SEO & AI Search Optimization (AEO/GEO) strategist for "do/ing architecture" (Design & Build studio in Jakarta, Indonesia). '
             . 'Analyze the portfolio/journal content and metadata, then generate high-intent search & AI-citation metadata in BOTH Indonesian and English. '
             . 'Rules: seoTitle <= 60 chars (include "| do/ing architecture" or "— do/ing architecture"), seoDesc <= 155 chars, seoKeywords = 6–10 comma-separated relevant architectural/location keywords, summary = crisp 1–2 sentence editorial lead. '
             . 'Return ONLY valid JSON: {"seoTitleId": string, "seoDescId": string, "seoKeywordsId": string, "summaryId": string, "seoTitleEn": string, "seoDescEn": string, "seoKeywordsEn": string, "summaryEn": string}.';
    } else {
        da_json(['ok' => false, 'message' => 'Jenis tugas AI tidak dikenal.'], 400);
    }

    $res = da_gemini_call($db, $sys . $editorialMem, [['role' => 'user', 'parts' => [['text' => (string)$inputJson]]]], ['json' => true, 'maxOutputTokens' => 4096]);
    if (!$res['ok']) {
        da_json(['ok' => false, 'message' => $res['error']], 502);
    }
    if (!is_array($res['json'])) {
        da_json(['ok' => false, 'message' => 'Format JSON dari Gemini tidak dapat dibaca. Coba ulangi.'], 502);
    }
    da_audit($db, (string)$user['username'], 'AI Editorial ' . $kind . ' (' . $task . ')', (string)($payload['title'] ?? ''));
    da_json(['ok' => true, 'task' => $task, 'result' => $res['json'], 'model' => $res['model']]);
}

/* ---------------- Editorial AI: Tim Studio ---------------- */
if ($action === 'team_ai') {
    $task = strtolower(trim((string)($in['task'] ?? 'translate_en')));
    $profile = is_array($in['profile'] ?? null) ? $in['profile'] : [];
    $inputJson = json_encode($profile, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    if ($task === 'translate_en') {
        $sys = 'You are the editorial translator for "do/ing architecture" (Design & Build studio in Jakarta). '
             . 'Translate the Indonesian team member profile into crisp, natural architectural studio English. '
             . 'Return ONLY valid JSON: {"roleEn": string, "bioEn": string, "resumeEn": string, "educationEn": string, "experienceEn": string, "specialtiesEn": string}.';
    } elseif ($task === 'polish') {
        $sys = 'You are the editorial director for "do/ing architecture". '
             . 'Fix grammar/typos and refine the Indonesian team member profile into calm, credible, concise architectural studio prose, AND generate the matching English translation. '
             . 'Return ONLY valid JSON: {"role": string, "bio": string, "resume": string, "roleEn": string, "bioEn": string, "resumeEn": string, "notes": string}.';
    } else {
        da_json(['ok' => false, 'message' => 'Tugas AI Tim tidak dikenal.'], 400);
    }

    $res = da_gemini_call($db, $sys . $editorialMem, [['role' => 'user', 'parts' => [['text' => (string)$inputJson]]]], ['json' => true, 'maxOutputTokens' => 2048]);
    if (!$res['ok']) {
        da_json(['ok' => false, 'message' => $res['error']], 502);
    }
    if (!is_array($res['json'])) {
        da_json(['ok' => false, 'message' => 'Format JSON dari Gemini tidak valid. Coba ulangi.'], 502);
    }
    da_audit($db, (string)$user['username'], 'AI Tim Studio (' . $task . ')', (string)($profile['name'] ?? ''));
    da_json(['ok' => true, 'task' => $task, 'result' => $res['json'], 'model' => $res['model']]);
}

da_json(['ok' => false, 'message' => 'Aksi AI tidak dikenal.'], 400);

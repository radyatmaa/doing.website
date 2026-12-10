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
    'gemini-2.5-flash-lite',
    'gemini-2.5-pro',
    'gemini-2.0-flash',
];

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
    $m = trim((string)(da_setting($db, 'gemini_model') ?? ''));
    return in_array($m, DA_GEMINI_MODELS, true) ? $m : 'gemini-2.5-flash';
}

function da_gemini_mask(string $key): string {
    $len = strlen($key);
    if ($len <= 8) {
        return $len > 0 ? str_repeat('•', $len) : '';
    }
    return substr($key, 0, 6) . '••••••••' . substr($key, -4);
}

/**
 * Panggil Google Gemini REST API (generateContent).
 * Mengembalikan ['ok' => bool, 'text' => string, 'json' => ?array, 'error' => string, 'model' => string].
 */
function da_gemini_call(PDO $db, string $systemPrompt, array $contents, array $opts = []): array {
    $apiKey = trim((string)($opts['apiKey'] ?? '')) ?: da_gemini_api_key($db);
    if ($apiKey === '') {
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gemini API Key belum diatur oleh CEO di Portal (D10 › Jurnal & Situs).', 'model' => ''];
    }
    $model = trim((string)($opts['model'] ?? '')) ?: da_gemini_model($db);
    $wantJson = !empty($opts['json']);
    $temp = isset($opts['temperature']) ? (float)$opts['temperature'] : ($wantJson ? 0.35 : 0.55);
    $maxTokens = isset($opts['maxOutputTokens']) ? (int)$opts['maxOutputTokens'] : 4096;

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

    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent?key=' . rawurlencode($apiKey);
    $respRaw = '';
    $httpCode = 0;
    $errMsg = '';

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $body,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 35,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'Accept: application/json'],
        ]);
        $res = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $errMsg = curl_error($ch);
        curl_close($ch);
        if (is_string($res)) {
            $respRaw = $res;
        }
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method'        => 'POST',
                'header'        => "Content-Type: application/json\r\nAccept: application/json\r\n",
                'content'       => $body,
                'timeout'       => 35,
                'ignore_errors' => true,
            ],
        ]);
        $res = @file_get_contents($url, false, $ctx);
        if (is_string($res)) {
            $respRaw = $res;
        }
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $httpCode = (int)$m[1];
        }
    }

    if ($respRaw === '') {
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gagal terhubung ke server Gemini' . ($errMsg !== '' ? ': ' . $errMsg : '.'), 'model' => $model];
    }
    $dec = json_decode($respRaw, true);
    if (!is_array($dec)) {
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Respons Gemini tidak valid (HTTP ' . $httpCode . ').', 'model' => $model];
    }
    if ($httpCode >= 400 || isset($dec['error'])) {
        $gMsg = (string)($dec['error']['message'] ?? ('HTTP ' . $httpCode));
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gemini API error: ' . $gMsg, 'model' => $model];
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
        return ['ok' => false, 'text' => '', 'json' => null, 'error' => 'Gemini tidak mengembalikan teks jawaban.', 'model' => $model];
    }

    $parsed = null;
    if ($wantJson) {
        $clean = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', $text) ?? $text;
        $j = json_decode(trim($clean), true);
        if (is_array($j)) {
            $parsed = $j;
        }
    }
    return ['ok' => true, 'text' => $text, 'json' => $parsed, 'error' => '', 'model' => $model];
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
    }
    da_json($resp);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
$action = strtolower(trim((string)($in['action'] ?? '')));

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
        $m = trim((string)$in['model']);
        if (in_array($m, DA_GEMINI_MODELS, true)) {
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
    $testModel = trim((string)($in['model'] ?? '')) ?: da_gemini_model($db);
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
    da_json(['ok' => true, 'model' => $res['model'], 'ms' => $ms, 'reply' => $res['text'], 'message' => 'Koneksi Gemini berhasil (' . $res['model'] . ', ' . $ms . ' ms).']);
}

if (!da_rate_limit($db, 'ai_editorial:' . (string)$user['username'], 60, 3600)) {
    da_json(['ok' => false, 'message' => 'Batas pemakaian AI editorial (60/jam) tercapai. Coba lagi sebentar.'], 429);
}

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

    $res = da_gemini_call($db, $sys, [['role' => 'user', 'parts' => [['text' => (string)$inputJson]]]], ['json' => true, 'maxOutputTokens' => 4096]);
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

    $res = da_gemini_call($db, $sys, [['role' => 'user', 'parts' => [['text' => (string)$inputJson]]]], ['json' => true, 'maxOutputTokens' => 2048]);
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

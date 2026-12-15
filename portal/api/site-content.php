<?php
/**
 * do/ing architecture — Public Web Content CMS API
 * Mengelola teks & foto seluruh halaman situs publik (ID + EN + Global) di SQLite (cms_settings: site_content),
 * lalu menerbitkan assets/data/site-content.js secara atomik + mencerminkannya ke folder data permanen (tahan deploy ulang).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function da_sanitize_site_content(mixed $raw): array {
    if (!is_array($raw)) {
        return [];
    }
    $clean = [];
    $allowedTop = ['global', 'id', 'en', 'images'];
    foreach ($allowedTop as $top) {
        if (!isset($raw[$top]) || !is_array($raw[$top])) {
            continue;
        }
        $section = [];
        foreach ($raw[$top] as $k => $v) {
            if (!is_string($k) || !preg_match('/^[a-z0-9_.\-]{1,80}$/i', $k)) {
                continue;
            }
            if ($top === 'images') {
                if (is_array($v)) {
                    $url = trim((string)($v['url'] ?? ''));
                    if ($url !== '' && da_safe_img_url($url)) {
                        $entry = ['url' => $url];
                        $srcset = trim((string)($v['srcset'] ?? ''));
                        if ($srcset !== '') {
                            $entry['srcset'] = substr($srcset, 0, 1200);
                        }
                        $altId = trim((string)($v['altId'] ?? ''));
                        $altEn = trim((string)($v['altEn'] ?? ''));
                        if ($altId !== '') {
                            $entry['altId'] = substr($altId, 0, 200);
                        }
                        if ($altEn !== '') {
                            $entry['altEn'] = substr($altEn, 0, 200);
                        }
                        $section[$k] = $entry;
                    }
                } elseif (is_string($v) && trim($v) !== '' && da_safe_img_url(trim($v))) {
                    $section[$k] = ['url' => trim($v)];
                }
                continue;
            }
            if (is_string($v)) {
                $s = trim($v);
                if ($s !== '') {
                    $section[$k] = mb_substr($s, 0, 2000, 'UTF-8');
                }
            } elseif (is_array($v)) {
                // Mendukung daftar string (list) atau daftar objek (faq / steps / ledger / roadmap)
                $arr = [];
                foreach ($v as $item) {
                    if (count($arr) >= 30) {
                        break;
                    }
                    if (is_string($item)) {
                        $t = trim($item);
                        if ($t !== '') {
                            $arr[] = mb_substr($t, 0, 400, 'UTF-8');
                        }
                    } elseif (is_array($item)) {
                        $obj = [];
                        foreach ($item as $ik => $iv) {
                            if (!is_string($ik) || !preg_match('/^[a-z0-9_]{1,32}$/i', $ik)) {
                                continue;
                            }
                            if (is_string($iv) || is_int($iv) || is_float($iv)) {
                                $obj[$ik] = mb_substr(trim((string)$iv), 0, 1200, 'UTF-8');
                            }
                        }
                        if ($obj !== []) {
                            $arr[] = $obj;
                        }
                    }
                }
                if ($arr !== []) {
                    $section[$k] = $arr;
                }
            }
        }
        if ($section !== []) {
            $clean[$top] = $section;
        }
    }
    return $clean;
}

function da_write_site_content_js(PDO $db, string $actor = 'sistem'): array {
    $st = $db->prepare("SELECT data_json, version, updated_at FROM cms_settings WHERE kind = 'site_content'");
    $st->execute();
    $row = $st->fetch();
    $data = [];
    $ver = 1;
    $updatedAt = gmdate('c');
    if (is_array($row)) {
        $dec = json_decode((string)($row['data_json'] ?? '{}'), true);
        if (is_array($dec)) {
            $data = $dec;
        }
        $ver = (int)($row['version'] ?? 1);
        $updatedAt = (string)($row['updated_at'] ?? $updatedAt);
    }

    $siteRoot = da_site_root();
    $targetRel = 'assets/data/site-content.js';
    $targetPath = $siteRoot . '/' . $targetRel;
    $dir = dirname($targetPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }

    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
    if (!is_string($json)) {
        throw new RuntimeException('Gagal menyusun JSON site-content.js');
    }

    $header = "/* do/ing architecture — Konten Web Publik (CMS)\n"
            . " * Disinkronkan otomatis dari Portal Internal (D10 › Konten Web).\n"
            . " * Versi: {$ver} · Diperbarui: {$updatedAt} · Oleh: " . preg_replace('/[^a-zA-Z0-9._-]/', '', $actor) . "\n"
            . " */\n";
    $content = $header . 'window.DA_SITE_CONTENT = ' . $json . ";\n";

    $tmp = $targetPath . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $content, LOCK_EX) === false) {
        throw new RuntimeException('Gagal menulis berkas sementara site-content.js');
    }
    if (!@rename($tmp, $targetPath)) {
        @unlink($tmp);
        throw new RuntimeException('Gagal memindahkan site-content.js');
    }
    da_mirror_public_file($targetPath);

    return ['file' => $targetRel, 'version' => $ver, 'bytes' => strlen($content), 'updatedAt' => $updatedAt];
}

// Bila dipanggil sebagai library dari paths.php (da_after_deploy), jangan jalankan endpoint HTTP.
if (defined('DA_SITE_CONTENT_AS_LIB') && DA_SITE_CONTENT_AS_LIB) {
    return;
}

set_exception_handler(function (Throwable $e): void {
    error_log('site-content.php: ' . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['ok' => false, 'message' => 'Terjadi kesalahan server saat memproses konten web.'], JSON_UNESCAPED_UNICODE);
});

da_api_headers('application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $user = da_require_auth();
    $st = $db->prepare("SELECT data_json, version, updated_by, updated_at FROM cms_settings WHERE kind = 'site_content'");
    $st->execute();
    $row = $st->fetch();
    $data = [];
    $version = 0;
    $updatedBy = '';
    $updatedAt = '';
    if (is_array($row)) {
        $dec = json_decode((string)($row['data_json'] ?? '{}'), true);
        if (is_array($dec)) {
            $data = $dec;
        }
        $version = (int)($row['version'] ?? 0);
        $updatedBy = (string)($row['updated_by'] ?? '');
        $updatedAt = (string)($row['updated_at'] ?? '');
    }
    $canEdit = da_tier_level((string)$user['tier']) >= 4;
    da_json([
        'ok'        => true,
        'data'      => $data,
        'version'   => $version,
        'updatedBy' => $updatedBy,
        'updatedAt' => $updatedAt,
        'canEdit'   => $canEdit,
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak didukung.'], 405);
}

$user = da_require_auth();
if (da_tier_level((string)$user['tier']) < 4 && !da_user_custom_authority($user, 'cms_web')) {
    da_json(['ok' => false, 'message' => 'Hanya CEO, Head, atau peran berwewenang CMS Konten Web yang dapat mengubah konten situs publik.'], 403);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
$action = strtolower(trim((string)($in['action'] ?? 'save')));

if ($action === 'sync') {
    $res = da_write_site_content_js($db, (string)$user['username']);
    da_audit($db, (string)$user['username'], 'Sinkron konten web publik', 'site_content', $res);
    da_json(['ok' => true, 'synced' => $res]);
}

if ($action === 'reset') {
    $now = gmdate('c');
    $st = $db->prepare("SELECT version FROM cms_settings WHERE kind = 'site_content'");
    $st->execute();
    $curVer = (int)($st->fetchColumn() ?: 0);
    $nextVer = $curVer + 1;
    $db->prepare("REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES ('site_content', '{}', ?, ?, ?)")
       ->execute([$nextVer, (string)$user['username'], $now]);
    $res = da_write_site_content_js($db, (string)$user['username']);
    da_audit($db, (string)$user['username'], 'Reset seluruh konten web publik ke bawaan', 'site_content', ['version' => $nextVer]);
    da_json(['ok' => true, 'data' => [], 'version' => $nextVer, 'updatedAt' => $now, 'synced' => $res]);
}

if ($action === 'patch_global') {
    $patch = is_array($in['global'] ?? null) ? $in['global'] : [];
    $stOld = $db->prepare("SELECT data_json, version FROM cms_settings WHERE kind = 'site_content'");
    $stOld->execute();
    $oldRow = $stOld->fetch();
    $curData = is_array($oldRow) ? (json_decode((string)($oldRow['data_json'] ?? '{}'), true) ?: []) : [];
    if (!isset($curData['global']) || !is_array($curData['global'])) {
        $curData['global'] = [];
    }
    foreach ($patch as $pk => $pv) {
        if (is_string($pk) && is_scalar($pv)) {
            $curData['global'][$pk] = (string)$pv;
        }
    }
    $clean = da_sanitize_site_content($curData);
    $now = gmdate('c');
    $nextVer = (int)(is_array($oldRow) ? ($oldRow['version'] ?? 0) : 0) + 1;
    $jsonStr = json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $db->prepare("REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES ('site_content', ?, ?, ?, ?)")
       ->execute([$jsonStr, $nextVer, (string)$user['username'], $now]);
    $res = da_write_site_content_js($db, (string)$user['username']);
    try {
        if (!defined('DA_SYNC_AS_LIB')) {
            define('DA_SYNC_AS_LIB', true);
        }
        require_once __DIR__ . '/sync.php';
        if (function_exists('da_ssg_rebuild')) {
            da_ssg_rebuild($db);
        }
    } catch (Throwable $e) {
        error_log('site-content patch_global ssg: ' . $e->getMessage());
    }
    da_audit($db, (string)$user['username'], 'Perbarui pengaturan global situs (WhatsApp/SEO)', 'site_content', ['version' => $nextVer]);
    da_json(['ok' => true, 'data' => $clean, 'version' => $nextVer, 'updatedAt' => $now, 'synced' => $res]);
}

if ($action !== 'save') {
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

$clean = da_sanitize_site_content($in['data'] ?? []);
$now = gmdate('c');
$st = $db->prepare("SELECT version FROM cms_settings WHERE kind = 'site_content'");
$st->execute();
$curVer = (int)($st->fetchColumn() ?: 0);
$nextVer = $curVer + 1;

$jsonStr = json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if (!is_string($jsonStr)) {
    da_json(['ok' => false, 'message' => 'Gagal menyandikan data konten.'], 500);
}

$db->prepare("REPLACE INTO cms_settings (kind, data_json, version, updated_by, updated_at) VALUES ('site_content', ?, ?, ?, ?)")
   ->execute([$jsonStr, $nextVer, (string)$user['username'], $now]);

$res = da_write_site_content_js($db, (string)$user['username']);
// Perbarui llms.txt & halaman statis agar AI & Search Engine langsung membaca SEO & kontak terbaru
try {
    if (!defined('DA_SYNC_AS_LIB')) {
        define('DA_SYNC_AS_LIB', true);
    }
    require_once __DIR__ . '/sync.php';
    if (function_exists('da_ssg_rebuild')) {
        da_ssg_rebuild($db);
    }
} catch (Throwable $e) {
    error_log('site-content save ssg: ' . $e->getMessage());
}
$pageHint = trim((string)($in['page'] ?? ''));
da_audit($db, (string)$user['username'], 'Perbarui konten web publik' . ($pageHint !== '' ? ' (' . $pageHint . ')' : ''), 'site_content', ['version' => $nextVer]);

da_json([
    'ok'        => true,
    'data'      => $clean,
    'version'   => $nextVer,
    'updatedBy' => (string)$user['username'],
    'updatedAt' => $now,
    'synced'    => $res,
]);

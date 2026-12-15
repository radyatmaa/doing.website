<?php
/**
 * do/ing architecture — Endpoint baca-saja data publik CMS (portofolio / jurnal / tim / site_content)
 * - Hanya mengembalikan item berstatus "tayang" (tidak pernah membocorkan draf atau data internal).
 * - Memanggil da_db() sehingga otomatis memicu da_after_deploy() bila assets/data/*.js tertimpa kosong pasca-redeploy.
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

da_api_headers('application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');
header('X-LiteSpeed-Cache-Control: no-cache');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$kind = strtolower(trim((string)($_GET['kind'] ?? 'portofolio')));
if ($kind === 'portfolio') {
    $kind = 'portofolio';
}
if (!in_array($kind, ['portofolio', 'jurnal', 'tim', 'site_content', 'site_files'], true)) {
    da_json(['ok' => false, 'message' => 'Jenis data publik tidak dikenal.'], 400);
}

$db = null;
for ($try = 0; $try < 2; $try++) {
    try {
        $db = da_db();
        break;
    } catch (Throwable $e) {
        if ($try === 1) {
            da_json(['ok' => false, 'message' => 'Server data sementara sibuk.'], 503);
        }
        usleep(120000);
    }
}

if ($kind === 'site_files') {
    $root = da_site_root();
    $manifestPath = $root . '/assets/data/site-files.json';
    $pdfPath = $root . '/assets/files/company-profile.pdf';
    $cp = null;
    if (is_file($manifestPath) && is_file($pdfPath)) {
        $raw = @file_get_contents($manifestPath);
        $j = is_string($raw) ? json_decode($raw, true) : null;
        if (is_array($j) && is_array($j['companyProfile'] ?? null)) {
            $c = $j['companyProfile'];
            $cp = [
                'url'     => (string)($c['url'] ?? 'assets/files/company-profile.pdf'),
                'name'    => (string)($c['name'] ?? 'company-profile.pdf'),
                'size'    => (int)($c['size'] ?? @filesize($pdfPath)),
                'updated' => (string)($c['updated'] ?? ''),
                'pages'   => is_array($c['pages'] ?? null) ? $c['pages'] : null,
            ];
        }
    }
    da_json(['ok' => true, 'kind' => 'site_files', 'companyProfile' => $cp]);
}

if ($kind === 'site_content') {
    $st = $db->prepare("SELECT data_json, version FROM cms_settings WHERE kind = 'site_content'");
    $st->execute();
    $row = $st->fetch();
    $data = is_array($row) ? json_decode((string)($row['data_json'] ?? '{}'), true) : [];
    if (!is_array($data)) {
        $data = [];
    }
    da_json(['ok' => true, 'kind' => 'site_content', 'version' => is_array($row) ? (int)($row['version'] ?? 0) : 0, 'data' => $data]);
}

$st = $db->prepare("SELECT data_json FROM cms_items WHERE kind = ? AND status = 'tayang'");
$st->execute([$kind]);
$items = [];
foreach ($st->fetchAll() as $row) {
    $it = json_decode((string)$row['data_json'], true);
    if (!is_array($it) || empty($it['id']) || ($it['status'] ?? '') !== 'tayang') {
        continue;
    }
    unset($it['_seed']);
    $items[] = $it;
}

if ($kind === 'portofolio') {
    usort($items, static function (array $a, array $b): int {
        $oa = da_cms_order_num($a);
        $ob = da_cms_order_num($b);
        if ($oa !== $ob) {
            return $oa <=> $ob;
        }
        $fa = !empty($a['featured']) ? 0 : 1;
        $fb = !empty($b['featured']) ? 0 : 1;
        if ($fa !== $fb) {
            return $fa <=> $fb;
        }
        return strcmp((string)($b['publishedAt'] ?? $b['updated'] ?? ''), (string)($a['publishedAt'] ?? $a['updated'] ?? ''));
    });
} elseif ($kind === 'tim') {
    usort($items, static function (array $a, array $b): int {
        $oa = da_cms_order_num($a);
        $ob = da_cms_order_num($b);
        if ($oa !== $ob) {
            return $oa <=> $ob;
        }
        return strcmp((string)($a['name'] ?? ''), (string)($b['name'] ?? ''));
    });
} else {
    usort($items, static function (array $a, array $b): int {
        return strcmp((string)($b['publishedAt'] ?? $b['updated'] ?? ''), (string)($a['publishedAt'] ?? $a['updated'] ?? ''));
    });
}

$resp = ['ok' => true, 'kind' => $kind, 'count' => count($items), 'items' => array_values($items)];
if ($kind === 'jurnal') {
    $stSet = $db->prepare("SELECT data_json FROM cms_settings WHERE kind = 'jurnal' LIMIT 1");
    $stSet->execute();
    $rawSet = $stSet->fetchColumn();
    $set = is_string($rawSet) ? json_decode($rawSet, true) : [];
    $resp['settings'] = (is_array($set) && count($set) > 0) ? $set : (object)[];
}
da_json($resp);

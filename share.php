<?php
/**
 * do/ing architecture — Dynamic Open Graph & Direct Social Share Router (/s/<k>/<id>)
 * - Untuk crawler media sosial (LinkedIn, Facebook, X, Threads, WhatsApp, Instagram):
 *   menyajikan tag Open Graph & Twitter Card asli dari database (judul, ringkasan, foto proyek/artikel/tim).
 * - Untuk pengunjung manusia yang mengklik tautan dari IG Story Link Sticker, LinkedIn, Facebook,
 *   Threads, X, WhatsApp, atau pindai QR: langsung mengarahkan (HTTP 302) ke halaman proyek/artikel/tim terkait.
 * - Hanya membaca item berstatus "tayang" (tidak pernah membocorkan draf/arsip).
 */
declare(strict_types=1);

require_once __DIR__ . '/portal/api/db.php';

function da_sh_esc(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function da_sh_abs_img(string $u): string {
    $u = trim($u);
    if ($u === '') {
        return DA_SITE_URL . '/assets/img/og-default.png';
    }
    if (preg_match('#^https?://#i', $u)) {
        return $u;
    }
    if (str_starts_with($u, 'data:')) {
        return DA_SITE_URL . '/assets/img/og-default.png';
    }
    return DA_SITE_URL . '/' . ltrim($u, '/');
}

$rawKind = strtolower(trim((string)($_GET['k'] ?? $_GET['kind'] ?? 'p')));
$kindMap = [
    'p'          => 'portofolio',
    'portfolio'  => 'portofolio',
    'portofolio' => 'portofolio',
    'j'          => 'jurnal',
    'journal'    => 'jurnal',
    'jurnal'     => 'jurnal',
    't'          => 'tim',
    'studio'     => 'tim',
    'tim'        => 'tim',
    'team'       => 'tim',
];
$kind = $kindMap[$rawKind] ?? 'portofolio';
$lang = strtolower(trim((string)($_GET['lang'] ?? 'id'))) === 'en' ? 'en' : 'id';
$L = $lang === 'id';
$rawId = trim((string)($_GET['id'] ?? ''));

$fallbackDest = match ($kind) {
    'jurnal' => DA_SITE_URL . ($L ? '/jurnal/' : '/en/journal/'),
    'tim'    => DA_SITE_URL . ($L ? '/studio/' : '/en/studio/'),
    default  => DA_SITE_URL . ($L ? '/proyek/' : '/en/projects/'),
};

if ($rawId === '' || !preg_match('/^[A-Za-z0-9._-]{1,120}$/', $rawId)) {
    header('Location: ' . $fallbackDest, true, 302);
    exit;
}

$item = null;
try {
    $db = da_db();
    $st = $db->prepare("SELECT data_json FROM cms_items WHERE kind = ? AND status = 'tayang' AND (slug = ? OR id = ?) LIMIT 1");
    $st->execute([$kind, $rawId, $rawId]);
    $raw = $st->fetchColumn();
    if (is_string($raw) && $raw !== '') {
        $dec = json_decode($raw, true);
        if (is_array($dec) && ($dec['status'] ?? '') === 'tayang') {
            $item = $dec;
        }
    }
} catch (Throwable $e) {
    error_log('share.php: ' . $e->getMessage());
}

$siteRoot = da_site_root();
$destUrl = $fallbackDest;
$title = 'do/ing architecture';
$desc = $L
    ? 'Studio Design & Build di Jakarta. Satu tim dari sketsa pertama sampai serah terima kunci.'
    : 'A Design & Build studio in Jakarta. One team from the first sketch to the handover of keys.';
$ogImg = DA_SITE_URL . '/assets/img/og-default.png';

if (is_array($item)) {
    if ($kind === 'tim') {
        $tid = (string)($item['id'] ?? $rawId);
        $destUrl = DA_SITE_URL . ($L ? '/studio/' : '/en/studio/') . '?tim=' . rawurlencode($tid) . '#tim=' . rawurlencode($tid);
        $name = trim((string)($item['name'] ?? 'Tim Studio'));
        $role = trim((string)(!$L && !empty($item['roleEn']) ? $item['roleEn'] : ($item['role'] ?? '')));
        $bio = trim((string)(!$L && !empty($item['bioEn']) ? $item['bioEn'] : ($item['bio'] ?? $item['resume'] ?? '')));
        $title = $name . ($role !== '' ? ' — ' . $role : '') . ' | do/ing architecture';
        if ($bio !== '') {
            $desc = mb_substr($bio, 0, 220);
        }
        $ogImg = da_sh_abs_img((string)($item['ogImage'] ?? $item['photo'] ?? ''));
    } else {
        $slug = trim((string)($item['slug'] ?? $item['id'] ?? $rawId));
        $tBlock = is_array($item['t'] ?? null) ? $item['t'] : [];
        $c = is_array($tBlock[$lang] ?? null) && trim((string)($tBlock[$lang]['title'] ?? '')) !== ''
            ? $tBlock[$lang]
            : (is_array($tBlock['id'] ?? null) ? $tBlock['id'] : []);
        $tTitle = trim((string)($c['title'] ?? ''));
        $tDesc = trim((string)($c['summary'] ?? $c['sub'] ?? ''));
        if ($tTitle !== '') {
            $title = $tTitle . ' — do/ing architecture';
        }
        if ($tDesc !== '') {
            $desc = mb_substr($tDesc, 0, 220);
        }
        $ogImg = da_sh_abs_img((string)($item['ogImage'] ?? $item['cover'] ?? ''));

        $safeSlug = preg_match('/^[a-z0-9][a-z0-9-]*$/i', $slug) ? $slug : '';
        if ($kind === 'portofolio') {
            $ssgRel = ($L ? 'proyek/' : 'en/projects/') . $safeSlug . '/index.html';
            if ($safeSlug !== '' && is_file($siteRoot . '/' . $ssgRel)) {
                $destUrl = DA_SITE_URL . '/' . ($L ? 'proyek/' : 'en/projects/') . rawurlencode($safeSlug) . '/';
            } else {
                $destUrl = DA_SITE_URL . ($L ? '/proyek/kabar/' : '/en/projects/stories/') . '?id=' . rawurlencode($slug);
            }
        } else {
            $ssgRel = ($L ? 'jurnal/' : 'en/journal/') . $safeSlug . '/index.html';
            if ($safeSlug !== '' && is_file($siteRoot . '/' . $ssgRel)) {
                $destUrl = DA_SITE_URL . '/' . ($L ? 'jurnal/' : 'en/journal/') . rawurlencode($safeSlug) . '/';
            } else {
                $destUrl = DA_SITE_URL . ($L ? '/jurnal/baca/' : '/en/journal/read/') . '?id=' . rawurlencode($slug);
            }
        }
    }
}

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('X-LiteSpeed-Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');

$ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
$isBot = (bool)preg_match(
    '/facebookexternalhit|Facebot|LinkedInBot|Twitterbot|WhatsApp|Instagram|Threads|Meta-ExternalAgent|Slackbot|TelegramBot|Discordbot|Pinterest|Googlebot|bingbot|Applebot|Embedly|Iframely|vkShare|SkypeUriPreview|curl|python/i',
    $ua
);

if (!$isBot) {
    header('Location: ' . $destUrl, true, 302);
    exit;
}

$shortCode = match ($kind) {
    'jurnal' => 'j',
    'tim'    => 't',
    default  => 'p',
};
$shareSelf = DA_SITE_URL . '/s/' . $shortCode . '/' . rawurlencode($rawId) . ($L ? '' : '?lang=en');

header('Content-Type: text/html; charset=utf-8');
echo '<!DOCTYPE html><html lang="' . $lang . '"><head>' . "\n";
echo '<meta charset="utf-8">' . "\n";
echo '<meta name="viewport" content="width=device-width,initial-scale=1">' . "\n";
echo '<title>' . da_sh_esc($title) . '</title>' . "\n";
echo '<meta name="description" content="' . da_sh_esc($desc) . '">' . "\n";
echo '<link rel="canonical" href="' . da_sh_esc($destUrl) . '">' . "\n";
echo '<meta property="og:type" content="article">' . "\n";
echo '<meta property="og:site_name" content="do/ing architecture">' . "\n";
echo '<meta property="og:title" content="' . da_sh_esc($title) . '">' . "\n";
echo '<meta property="og:description" content="' . da_sh_esc($desc) . '">' . "\n";
echo '<meta property="og:url" content="' . da_sh_esc($shareSelf) . '">' . "\n";
echo '<meta property="og:image" content="' . da_sh_esc($ogImg) . '">' . "\n";
echo '<meta property="og:image:alt" content="' . da_sh_esc($title) . '">' . "\n";
echo '<meta name="twitter:card" content="summary_large_image">' . "\n";
echo '<meta name="twitter:title" content="' . da_sh_esc($title) . '">' . "\n";
echo '<meta name="twitter:description" content="' . da_sh_esc($desc) . '">' . "\n";
echo '<meta name="twitter:image" content="' . da_sh_esc($ogImg) . '">' . "\n";
echo '</head><body style="font-family:system-ui,sans-serif;padding:24px;color:#111;background:#fff">' . "\n";
echo '<h1 style="font-size:20px;margin:0 0 8px">' . da_sh_esc($title) . '</h1>' . "\n";
echo '<p style="margin:0 0 16px;color:#555">' . da_sh_esc($desc) . '</p>' . "\n";
echo '<p><a href="' . da_sh_esc($destUrl) . '" style="color:#111;font-weight:700">' . ($L ? 'Buka halaman →' : 'Open page →') . '</a></p>' . "\n";
echo '</body></html>' . "\n";

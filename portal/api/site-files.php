<?php
/**
 * do/ing architecture — berkas situs publik (saat ini: company profile PDF).
 * GET                       → info berkas saat ini (perlu login).
 * POST action=upload (multipart: file, csrf)  → ganti company profile. Hanya PDF (cek %PDF-), maks. 20 MB.
 * POST action=delete (csrf) → hapus company profile (beserta gambar halaman flipbook).
 * POST action=page (multipart: file JPEG, n, csrf) → simpan gambar halaman ke-n untuk flipbook.
 * POST action=pages_done (count, w, h, csrf) → umumkan gambar halaman di manifes (flipbook publik).
 *   Gambar halaman dibuat di browser pengunggah (portal/assets/vendor/pdfjs) sehingga pengunjung
 *   situs cukup memuat JPEG kecil per halaman, bukan PDF utuh.
 * Berkas: assets/files/company-profile.pdf · halaman: assets/files/company-profile-pages/p-001.jpg …
 * Manifes: assets/data/site-files.json (ditulis atomik).
 * Akses tulis: tingkat Head ke atas (CEO/Head).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

const DA_SF_MAX_BYTES = 20 * 1024 * 1024;
const DA_SF_REL_PDF = 'assets/files/company-profile.pdf';
const DA_SF_REL_PAGES = 'assets/files/company-profile-pages';
const DA_SF_PAGE_MAX_BYTES = 4 * 1024 * 1024;
const DA_SF_MAX_PAGES = 300;

$siteRoot = realpath(__DIR__ . '/../..');
if ($siteRoot === false) {
    da_api_headers('application/json; charset=utf-8');
    da_json(['ok' => false, 'message' => 'Folder situs tidak ditemukan.'], 500);
}
$filesDir = $siteRoot . '/assets/files';
$pdfPath = $filesDir . '/company-profile.pdf';
$manifestPath = $siteRoot . '/assets/data/site-files.json';
$pagesDir = $siteRoot . '/' . DA_SF_REL_PAGES;

function da_sf_page_name(int $n): string {
    return sprintf('p-%03d.jpg', $n);
}

/** Hapus gambar halaman; bila $keep > 0, halaman 1..$keep dipertahankan. */
function da_sf_clear_pages(string $dir, int $keep = 0): void {
    if (!is_dir($dir)) {
        return;
    }
    foreach ((array)glob($dir . '/p-*.jpg') as $f) {
        if (!is_string($f)) {
            continue;
        }
        if ($keep > 0 && preg_match('/p-(\d{3})\.jpg$/', $f, $m) && (int)$m[1] <= $keep) {
            continue;
        }
        @unlink($f);
    }
    foreach ((array)glob($dir . '/.page-*.tmp') as $f) {
        if (is_string($f)) {
            @unlink($f);
        }
    }
}

function da_sf_read_manifest(string $path): array {
    if (!is_file($path)) {
        return [];
    }
    $raw = @file_get_contents($path);
    $j = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($j) ? $j : [];
}

function da_sf_write_manifest(string $path, array $data): bool {
    $dir = dirname($path);
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
        return false;
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    if ($json === false) {
        return false;
    }
    $tmp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, $json . "\n", LOCK_EX) === false) {
        return false;
    }
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

function da_sf_info(string $manifestPath, string $pdfPath): ?array {
    $cp = da_sf_read_manifest($manifestPath)['companyProfile'] ?? null;
    if (!is_array($cp) || !is_file($pdfPath)) {
        return null;
    }
    return [
        'url' => (string)($cp['url'] ?? DA_SF_REL_PDF),
        'name' => (string)($cp['name'] ?? 'company-profile.pdf'),
        'size' => (int)($cp['size'] ?? filesize($pdfPath)),
        'updated' => (string)($cp['updated'] ?? ''),
        'pages' => is_array($cp['pages'] ?? null) ? $cp['pages'] : null,
        'by' => da_sf_uploader(),
    ];
}

/** Pengunggah terakhir: dari log audit (tidak disimpan di manifes publik). */
function da_sf_uploader(): string {
    try {
        $st = da_db()->prepare("SELECT actor FROM audit_log WHERE action = 'site.profile.upload' ORDER BY id DESC LIMIT 1");
        $st->execute();
        $a = $st->fetchColumn();
        return is_string($a) ? $a : '';
    } catch (Throwable $e) {
        return '';
    }
}

da_api_headers('application/json; charset=utf-8');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$user = da_require_auth();

if ($method === 'GET') {
    da_json(['ok' => true, 'companyProfile' => da_sf_info($manifestPath, $pdfPath), 'maxBytes' => DA_SF_MAX_BYTES,
             'canEdit' => da_tier_level((string)$user['tier']) >= 4 || da_user_custom_authority($user, 'cms_web')]);
}
if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

da_verify_csrf(isset($_POST['csrf']) ? (string)$_POST['csrf'] : null);
if (da_tier_level((string)$user['tier']) < 4 && !da_user_custom_authority($user, 'cms_web')) {
    da_json(['ok' => false, 'message' => 'Hanya CEO, Head, atau peran berwewenang CMS Konten Web yang dapat mengelola company profile.'], 403);
}
$db = da_db();
$action = (string)($_POST['action'] ?? 'upload');

if ($action === 'delete') {
    // Manifes dulu: bila gagal, PDF tetap ada dan situs tetap konsisten.
    if (!da_sf_write_manifest($manifestPath, ['companyProfile' => null])) {
        da_json(['ok' => false, 'message' => 'Gagal memperbarui manifes situs. Berkas tidak dihapus.'], 500);
    }
    da_sf_clear_pages($pagesDir);
    if (is_file($pdfPath) && !@unlink($pdfPath)) {
        da_audit($db, (string)$user['username'], 'site.profile.delete', DA_SF_REL_PDF, ['note' => 'manifes dikosongkan, berkas gagal dihapus']);
        da_json(['ok' => false, 'message' => 'Tautan di situs sudah dilepas, tetapi berkas PDF gagal dihapus dari server.'], 500);
    }
    da_mirror_public_sync('assets/files');
    da_mirror_public_sync('assets/data/site-files.json');
    da_audit($db, (string)$user['username'], 'site.profile.delete', DA_SF_REL_PDF, []);
    da_json(['ok' => true, 'companyProfile' => null]);
}

if ($action === 'page' || $action === 'pages_done') {
    $cur = da_sf_read_manifest($manifestPath)['companyProfile'] ?? null;
    if (!is_array($cur) || !is_file($pdfPath)) {
        da_json(['ok' => false, 'message' => 'Unggah PDF company profile terlebih dahulu.'], 409);
    }
}

if ($action === 'page') {
    $n = (int)($_POST['n'] ?? 0);
    if ($n < 1 || $n > DA_SF_MAX_PAGES) {
        da_json(['ok' => false, 'message' => 'Nomor halaman tidak valid.'], 400);
    }
    $f = $_FILES['file'] ?? null;
    if (!is_array($f) || (int)($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        da_json(['ok' => false, 'message' => 'Gambar halaman ' . $n . ' tidak diterima server.'], 400);
    }
    $tmp = (string)($f['tmp_name'] ?? '');
    $size = (int)($f['size'] ?? 0);
    if ($tmp === '' || !is_uploaded_file($tmp) || $size <= 0 || $size > DA_SF_PAGE_MAX_BYTES) {
        da_json(['ok' => false, 'message' => 'Gambar halaman ' . $n . ' kosong atau terlalu besar.'], 400);
    }
    $img = @getimagesize($tmp);
    if (!is_array($img) || ($img[2] ?? 0) !== IMAGETYPE_JPEG || $img[0] < 50 || $img[1] < 50 || $img[0] > 4000 || $img[1] > 4000) {
        da_json(['ok' => false, 'message' => 'Gambar halaman ' . $n . ' bukan JPEG yang valid.'], 400);
    }
    if (!is_dir($pagesDir) && !@mkdir($pagesDir, 0755, true)) {
        da_json(['ok' => false, 'message' => 'Folder halaman flipbook tidak dapat dibuat di server.'], 500);
    }
    $staged = $pagesDir . '/.page-' . bin2hex(random_bytes(6)) . '.tmp';
    if (!@move_uploaded_file($tmp, $staged)) {
        da_json(['ok' => false, 'message' => 'Gagal menyimpan gambar halaman (izin folder assets/files).'], 500);
    }
    @chmod($staged, 0644);
    if (!@rename($staged, $pagesDir . '/' . da_sf_page_name($n))) {
        @unlink($staged);
        da_json(['ok' => false, 'message' => 'Gagal menyimpan gambar halaman ' . $n . '.'], 500);
    }
    da_mirror_public_file($pagesDir . '/' . da_sf_page_name($n));
    da_json(['ok' => true, 'n' => $n]);
}

if ($action === 'pages_done') {
    $count = (int)($_POST['count'] ?? 0);
    $w = (int)($_POST['w'] ?? 0);
    $h = (int)($_POST['h'] ?? 0);
    if ($count < 1 || $count > DA_SF_MAX_PAGES || $w < 50 || $h < 50 || $w > 4000 || $h > 4000) {
        da_json(['ok' => false, 'message' => 'Data halaman tidak valid.'], 400);
    }
    for ($i = 1; $i <= $count; $i++) {
        if (!is_file($pagesDir . '/' . da_sf_page_name($i))) {
            da_json(['ok' => false, 'message' => 'Gambar halaman ' . $i . ' belum ada di server. Ulangi pembuatan halaman.'], 409);
        }
    }
    da_sf_clear_pages($pagesDir, $count);
    $cur['pages'] = [
        'dir' => DA_SF_REL_PAGES,
        'count' => $count,
        'w' => $w,
        'h' => $h,
        'v' => gmdate('YmdHis'),
    ];
    if (!da_sf_write_manifest($manifestPath, ['companyProfile' => $cur])) {
        da_json(['ok' => false, 'message' => 'Gambar halaman tersimpan tetapi manifes situs gagal ditulis.'], 500);
    }
    da_mirror_public_sync('assets/files');
    da_mirror_public_sync('assets/data/site-files.json');
    da_audit($db, (string)$user['username'], 'site.profile.pages', DA_SF_REL_PAGES, ['count' => $count]);
    da_json(['ok' => true, 'companyProfile' => da_sf_info($manifestPath, $pdfPath)]);
}

if ($action !== 'upload') {
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

$f = $_FILES['file'] ?? null;
if (!is_array($f)) {
    da_json(['ok' => false, 'message' => 'Tidak ada berkas yang dikirim.'], 400);
}
$err = (int)($f['error'] ?? UPLOAD_ERR_NO_FILE);
if ($err !== UPLOAD_ERR_OK) {
    $msg = match ($err) {
        UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'Ukuran berkas melebihi batas server (maks. 20 MB).',
        UPLOAD_ERR_NO_FILE => 'Pilih berkas PDF terlebih dahulu.',
        default => 'Gagal menerima unggahan (kode ' . $err . ').',
    };
    da_json(['ok' => false, 'message' => $msg], 400);
}
$tmp = (string)($f['tmp_name'] ?? '');
$size = (int)($f['size'] ?? 0);
if ($tmp === '' || !is_uploaded_file($tmp) || $size <= 0) {
    da_json(['ok' => false, 'message' => 'Berkas unggahan kosong atau tidak valid.'], 400);
}
if ($size > DA_SF_MAX_BYTES) {
    da_json(['ok' => false, 'message' => 'Ukuran berkas terlalu besar (maks. 20 MB).'], 413);
}
$orig = (string)($f['name'] ?? 'company-profile.pdf');
if (strtolower(pathinfo($orig, PATHINFO_EXTENSION)) !== 'pdf') {
    da_json(['ok' => false, 'message' => 'Hanya berkas PDF (.pdf) yang diterima.'], 400);
}
$fh = @fopen($tmp, 'rb');
$magic = $fh ? (string)fread($fh, 5) : '';
if ($fh) {
    fclose($fh);
}
if ($magic !== '%PDF-') {
    da_json(['ok' => false, 'message' => 'Isi berkas bukan PDF yang valid.'], 400);
}

if (!is_dir($filesDir) && !@mkdir($filesDir, 0755, true)) {
    da_json(['ok' => false, 'message' => 'Folder assets/files tidak dapat dibuat di server.'], 500);
}
$staged = $filesDir . '/.upload-' . bin2hex(random_bytes(6)) . '.tmp';
if (!@move_uploaded_file($tmp, $staged)) {
    da_json(['ok' => false, 'message' => 'Gagal menyimpan berkas di server (izin folder assets/files).'], 500);
}
@chmod($staged, 0644);
if (!@rename($staged, $pdfPath)) {
    @unlink($staged);
    da_json(['ok' => false, 'message' => 'Gagal mengganti berkas lama.'], 500);
}

$cleanName = preg_replace('/[\x00-\x1F\x7F<>"\'\\\\\/]+/u', '_', basename($orig)) ?? 'company-profile.pdf';
$info = [
    'url' => DA_SF_REL_PDF,
    'name' => mb_substr($cleanName, 0, 120),
    'size' => $size,
    'updated' => gmdate('c'),
];
// Manifes publik tanpa nama pengguna; pengunggah hanya dicatat di log audit.
// Halaman flipbook lama tidak dipakai lagi: browser pengunggah akan membuat yang baru (action=page).
if (!da_sf_write_manifest($manifestPath, ['companyProfile' => $info])) {
    da_json(['ok' => false, 'message' => 'PDF tersimpan tetapi manifes situs gagal ditulis.'], 500);
}
da_mirror_public_sync('assets/files');
da_mirror_public_sync('assets/data/site-files.json');
da_audit($db, (string)$user['username'], 'site.profile.upload', DA_SF_REL_PDF, ['name' => $info['name'], 'size' => $size]);
da_json(['ok' => true, 'companyProfile' => $info + ['by' => (string)$user['username']]]);

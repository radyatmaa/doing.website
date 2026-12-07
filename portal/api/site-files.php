<?php
/**
 * do/ing architecture — berkas situs publik (saat ini: company profile PDF).
 * GET                       → info berkas saat ini (perlu login).
 * POST action=upload (multipart: file, csrf)  → ganti company profile. Hanya PDF (cek %PDF-), maks. 20 MB.
 * POST action=delete (csrf) → hapus company profile.
 * Berkas: assets/files/company-profile.pdf · manifes: assets/data/site-files.json (ditulis atomik).
 * Akses tulis: tingkat Head ke atas (CEO/Head).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

const DA_SF_MAX_BYTES = 20 * 1024 * 1024;
const DA_SF_REL_PDF = 'assets/files/company-profile.pdf';

$siteRoot = realpath(__DIR__ . '/../..');
if ($siteRoot === false) {
    da_api_headers('application/json; charset=utf-8');
    da_json(['ok' => false, 'message' => 'Folder situs tidak ditemukan.'], 500);
}
$filesDir = $siteRoot . '/assets/files';
$pdfPath = $filesDir . '/company-profile.pdf';
$manifestPath = $siteRoot . '/assets/data/site-files.json';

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
             'canEdit' => da_tier_level((string)$user['tier']) >= 4]);
}
if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

da_verify_csrf(isset($_POST['csrf']) ? (string)$_POST['csrf'] : null);
if (da_tier_level((string)$user['tier']) < 4) {
    da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang dapat mengelola company profile.'], 403);
}
$db = da_db();
$action = (string)($_POST['action'] ?? 'upload');

if ($action === 'delete') {
    // Manifes dulu: bila gagal, PDF tetap ada dan situs tetap konsisten.
    if (!da_sf_write_manifest($manifestPath, ['companyProfile' => null])) {
        da_json(['ok' => false, 'message' => 'Gagal memperbarui manifes situs. Berkas tidak dihapus.'], 500);
    }
    if (is_file($pdfPath) && !@unlink($pdfPath)) {
        da_audit($db, (string)$user['username'], 'site.profile.delete', DA_SF_REL_PDF, ['note' => 'manifes dikosongkan, berkas gagal dihapus']);
        da_json(['ok' => false, 'message' => 'Tautan di situs sudah dilepas, tetapi berkas PDF gagal dihapus dari server.'], 500);
    }
    da_audit($db, (string)$user['username'], 'site.profile.delete', DA_SF_REL_PDF, []);
    da_json(['ok' => true, 'companyProfile' => null]);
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
if (!da_sf_write_manifest($manifestPath, ['companyProfile' => $info])) {
    da_json(['ok' => false, 'message' => 'PDF tersimpan tetapi manifes situs gagal ditulis.'], 500);
}
da_audit($db, (string)$user['username'], 'site.profile.upload', DA_SF_REL_PDF, ['name' => $info['name'], 'size' => $size]);
da_json(['ok' => true, 'companyProfile' => $info + ['by' => (string)$user['username']]]);

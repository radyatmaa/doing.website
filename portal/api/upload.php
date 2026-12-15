<?php
/**
 * do/ing architecture — Binary Media & Document Upload/Download API
 * - scope=public: hanya gambar raster (JPEG/PNG/WebP), diproses ulang via GD (hapus EXIF/metadata),
 *   resize sesuai preset, simpan WebP + varian responsif + JPEG OG fallback di /assets/uploads/<kind>/
 * - scope=portal: gambar raster (re-encoded GD) atau dokumen aman (PDF/DOC/DOCX/XLS/XLSX/TXT/CSV/DWG/DXF)
 *   disimpan privat di <folder data permanen>/uploads/ (lihat paths.php) dan diakses lewat GET ?id=<fileId> berautentikasi.
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function da_gd_fix_orientation(GdImage $img, string $tmpPath, string $mime): GdImage {
    if ($mime !== 'image/jpeg' || !function_exists('exif_read_data')) {
        return $img;
    }
    $exif = @exif_read_data($tmpPath);
    if (!is_array($exif) || empty($exif['Orientation'])) {
        return $img;
    }
    $ori = (int)$exif['Orientation'];
    $bg = imagecolorallocatealpha($img, 255, 255, 255, 0);
    switch ($ori) {
        case 2:
            if (function_exists('imageflip')) {
                imageflip($img, IMG_FLIP_HORIZONTAL);
            }
            return $img;
        case 3:
            $rot = imagerotate($img, 180, $bg);
            if ($rot instanceof GdImage) {
                imagedestroy($img);
                return $rot;
            }
            return $img;
        case 4:
            if (function_exists('imageflip')) {
                imageflip($img, IMG_FLIP_VERTICAL);
            }
            return $img;
        case 5:
            $rot = imagerotate($img, -90, $bg);
            if ($rot instanceof GdImage) {
                imagedestroy($img);
                if (function_exists('imageflip')) {
                    imageflip($rot, IMG_FLIP_HORIZONTAL);
                }
                return $rot;
            }
            return $img;
        case 6:
            $rot = imagerotate($img, -90, $bg);
            if ($rot instanceof GdImage) {
                imagedestroy($img);
                return $rot;
            }
            return $img;
        case 7:
            $rot = imagerotate($img, 90, $bg);
            if ($rot instanceof GdImage) {
                imagedestroy($img);
                if (function_exists('imageflip')) {
                    imageflip($rot, IMG_FLIP_HORIZONTAL);
                }
                return $rot;
            }
            return $img;
        case 8:
            $rot = imagerotate($img, 90, $bg);
            if ($rot instanceof GdImage) {
                imagedestroy($img);
                return $rot;
            }
            return $img;
        default:
            return $img;
    }
}

function da_gd_resize_clean(GdImage $src, int $maxSide, bool $cropSquare = false, bool $flattenWhite = false): array {
    $sw = imagesx($src);
    $sh = imagesy($src);

    if ($cropSquare) {
        $side = min($sw, $sh);
        $sx = (int)floor(($sw - $side) / 2);
        $sy = (int)floor(($sh - $side) / 2);
        $dw = min($maxSide, $side);
        $dh = $dw;
        $swCrop = $side;
        $shCrop = $side;
    } else {
        $sx = 0;
        $sy = 0;
        $swCrop = $sw;
        $shCrop = $sh;
        $scale = min(1.0, $maxSide / max(1, max($sw, $sh)));
        $dw = max(1, (int)round($sw * $scale));
        $dh = max(1, (int)round($sh * $scale));
    }

    $dst = imagecreatetruecolor($dw, $dh);
    if ($flattenWhite) {
        $white = imagecolorallocate($dst, 255, 255, 255);
        imagefilledrectangle($dst, 0, 0, $dw - 1, $dh - 1, $white);
        imagealphablending($dst, true);
    } else {
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        $trans = imagecolorallocatealpha($dst, 0, 0, 0, 127);
        imagefilledrectangle($dst, 0, 0, $dw - 1, $dh - 1, $trans);
    }

    imagecopyresampled($dst, $src, 0, 0, $sx, $sy, $dw, $dh, $swCrop, $shCrop);
    return [$dst, $dw, $dh];
}

function da_safe_slug_prefix(string $origName): string {
    $base = pathinfo($origName, PATHINFO_FILENAME);
    $base = strtolower((string)$base);
    $base = preg_replace('/[^a-z0-9]+/', '-', $base) ?? '';
    $base = trim($base, '-');
    if ($base === '') {
        $base = 'media';
    }
    return substr($base, 0, 32);
}

/* ==================== GET ?id=<fileId> ==================== */
if ($method === 'GET') {
    $user = da_require_auth();
    // Lepaskan lock sesi PHP segera agar banyak foto bukti invoice bisa diunduh paralel tanpa saling menunggu!
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    $fileId = trim((string)($_GET['id'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9_-]{4,64}$/', $fileId)) {
        da_json(['ok' => false, 'message' => 'ID berkas tidak valid.'], 400);
    }

    $st = $db->prepare('SELECT * FROM files WHERE id = ? LIMIT 1');
    $st->execute([$fileId]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Berkas tidak ditemukan.'], 404);
    }
    if (!da_user_has_project($user, (string)$row['project_code'])) {
        da_json(['ok' => false, 'message' => 'Anda tidak memiliki akses ke berkas proyek ini.'], 403);
    }
    // Lampiran dokumen global (GAJI, KAR, JU, CUTI …): ikut hak lihat dokumennya. Berkas lama tanpa doc_type tetap seperti dulu.
    $fDocType = strtoupper((string)($row['doc_type'] ?? ''));
    if ((string)$row['project_code'] === '_global' && $fDocType !== '' && strcasecmp((string)$row['uploaded_by'], (string)$user['username']) !== 0) {
        $okFile = false;
        $fDoc = null;
        $fDocId = (string)($row['doc_id'] ?? '');
        if ($fDocId !== '') {
            $stD = $db->prepare("SELECT data_json, doc_type, created_by FROM docs WHERE id = ? AND project_code = '_global' LIMIT 1");
            $stD->execute([$fDocId]);
            $fDoc = $stD->fetch() ?: null;
        }
        if (in_array($fDocType, ['GAJI', 'KAR'], true)) {
            $okFile = da_user_can_payroll($user);
        } elseif ($fDoc) {
            $dd = json_decode((string)$fDoc['data_json'], true);
            $okFile = is_array($dd) && da_user_can_see_global_doc($user, $dd, (string)$fDoc['doc_type'], (string)$fDoc['created_by']);
        } else {
            $okFile = da_user_can_doc_type($user, $fDocType);
        }
        if (!$okFile) {
            da_json(['ok' => false, 'message' => 'Anda tidak memiliki akses ke lampiran dokumen ini.'], 403);
        }
    }

    $siteRoot = realpath(__DIR__ . '/../..');
    $privRoot = realpath(da_private_upload_dir());
    $pubRoot = realpath(__DIR__ . '/../../assets/uploads');
    $relPath = ltrim(str_replace('\\', '/', (string)$row['rel_path']), '/');

    if ($row['scope'] === 'public') {
        $candidate = $siteRoot ? realpath($siteRoot . '/' . $relPath) : false;
        $allowedRoot = $pubRoot;
    } else {
        $candidate = realpath(da_private_upload_abs($relPath));
        $allowedRoot = $privRoot;
    }

    if ($candidate === false || $allowedRoot === false || !str_starts_with($candidate, $allowedRoot . DIRECTORY_SEPARATOR) || !is_file($candidate)) {
        da_json(['ok' => false, 'message' => 'Berkas fisik tidak ditemukan di server.'], 404);
    }

    $mime = (string)$row['mime'];
    $inlineSafe = in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], true);
    $forceDl = isset($_GET['dl']) && $_GET['dl'] === '1';
    $disp = (!$inlineSafe || $forceDl) ? 'attachment' : 'inline';
    $origName = preg_replace('/[\x00-\x1F\x7F"\\\\\/]+/', '_', (string)$row['orig_name']);
    if ($origName === '') {
        $origName = $fileId;
    }

    $mtime = (int)@filemtime($candidate);
    $size = (int)@filesize($candidate);
    $etag = '"' . $fileId . '-' . $mtime . '-' . $size . '"';
    header('ETag: ' . $etag);
    header('Cache-Control: private, max-age=86400, immutable');
    if ($mtime > 0) {
        header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
    }
    $inm = trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''));
    if (!$forceDl && $inm !== '' && ($inm === $etag || $inm === 'W/' . $etag)) {
        http_response_code(304);
        exit;
    }

    header('Content-Type: ' . $mime);
    header('Content-Length: ' . (string)$size);
    header('Content-Disposition: ' . $disp . '; filename="' . $origName . '"');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    if (!$inlineSafe || $mime === 'application/pdf') {
        header("Content-Security-Policy: sandbox");
    }

    readfile($candidate);
    exit;
}

if ($method !== 'POST') {
    da_api_headers('application/json; charset=utf-8');
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

/* ==================== POST Upload ==================== */
da_api_headers('application/json; charset=utf-8');
$user = da_require_auth();
da_verify_csrf(isset($_POST['csrf']) ? (string)$_POST['csrf'] : null);

if (da_tier_level((string)$user['tier']) < 2) {
    da_json(['ok' => false, 'message' => 'Peran Anda tidak diizinkan mengunggah berkas.'], 403);
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    da_json(['ok' => false, 'message' => 'Tidak ada berkas yang dikirim.'], 400);
}

$f = $_FILES['file'];
$err = (int)($f['error'] ?? UPLOAD_ERR_NO_FILE);
if ($err !== UPLOAD_ERR_OK) {
    $msg = match ($err) {
        UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'Ukuran berkas melebihi batas server.',
        UPLOAD_ERR_NO_FILE => 'Pilih berkas terlebih dahulu.',
        default => 'Gagal menerima unggahan (kode ' . $err . ').',
    };
    da_json(['ok' => false, 'message' => $msg], 400);
}

$tmpPath = (string)($f['tmp_name'] ?? '');
$origName = (string)($f['name'] ?? 'file');
$origSize = (int)($f['size'] ?? 0);
$maxBytes = 12 * 1024 * 1024; // 12 MB

if ($tmpPath === '' || !is_file($tmpPath) || $origSize <= 0) {
    da_json(['ok' => false, 'message' => 'Berkas unggahan kosong atau tidak valid.'], 400);
}
if ($origSize > $maxBytes) {
    da_json(['ok' => false, 'message' => 'Ukuran berkas terlalu besar (maks. 12 MB).'], 413);
}

$ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
$blockedExts = [
    'svg', 'svgz', 'html', 'htm', 'xhtml', 'xml', 'php', 'phtml', 'phar',
    'php3', 'php4', 'php5', 'php7', 'php8', 'js', 'mjs', 'cjs', 'exe',
    'sh', 'bash', 'bat', 'cmd', 'py', 'pl', 'rb', 'cgi', 'asp', 'aspx',
    'jsp', 'htaccess', 'sql', 'sqlite', 'db',
];
if ($ext === '' || in_array($ext, $blockedExts, true)) {
    da_json(['ok' => false, 'message' => 'Ekstensi berkas .' . $ext . ' diblokir demi keamanan.'], 400);
}

$finfo = finfo_open(FILEINFO_MIME_TYPE);
$mime = $finfo ? (string)finfo_file($finfo, $tmpPath) : '';
if ($finfo) {
    finfo_close($finfo);
}
if ($mime === '' || preg_match('/svg|html|xml|php|javascript|x-sh|executable|x-dosexec|x-httpd/i', $mime)) {
    da_json(['ok' => false, 'message' => 'Tipe konten berkas tidak diizinkan (' . $mime . ').'], 400);
}

$scope = strtolower(trim((string)($_POST['scope'] ?? 'portal')));
if (!in_array($scope, ['public', 'portal'], true)) {
    da_json(['ok' => false, 'message' => 'Scope unggahan tidak valid.'], 400);
}

$rasterMimes = ['image/jpeg', 'image/png', 'image/webp'];
$isRaster = in_array($mime, $rasterMimes, true) && in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true);

if ($scope === 'public') {
    if (!$isRaster) {
        da_json(['ok' => false, 'message' => 'Media publik hanya menerima gambar raster JPG, PNG, atau WebP.'], 400);
    }
    $kind = strtolower(trim((string)($_POST['kind'] ?? 'portofolio')));
    if (!in_array($kind, ['portofolio', 'jurnal', 'tim', 'general', 'site'], true)) {
        $kind = 'portofolio';
    }
    if (in_array($kind, ['portofolio', 'tim', 'site'], true) && da_tier_level((string)$user['tier']) < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang dapat mengunggah media ' . $kind . '.'], 403);
    }

    $info = @getimagesize($tmpPath);
    if (!is_array($info) || ($info[0] ?? 0) < 1 || ($info[1] ?? 0) < 1) {
        da_json(['ok' => false, 'message' => 'Berkas gambar tidak valid atau rusak.'], 400);
    }
    if ($info[0] > 12000 || $info[1] > 12000 || ($info[0] * $info[1]) > 64000000) {
        da_json(['ok' => false, 'message' => 'Dimensi gambar terlalu besar.'], 400);
    }

    $rawBytes = @file_get_contents($tmpPath);
    $srcImg = is_string($rawBytes) ? @imagecreatefromstring($rawBytes) : false;
    if (!($srcImg instanceof GdImage)) {
        da_json(['ok' => false, 'message' => 'Gagal memproses piksel gambar di server.'], 400);
    }
    $srcImg = da_gd_fix_orientation($srcImg, $tmpPath, $mime);

    $preset = strtolower(trim((string)($_POST['preset'] ?? ($kind === 'tim' ? 'portrait' : 'gallery'))));
    if (in_array($preset, ['cover', 'hero', 'sampul'], true)) {
        $mainMax = 1600;
        $halfMax = 800;
        $cropSquare = false;
    } elseif (in_array($preset, ['portrait', 'tim'], true)) {
        $mainMax = 800;
        $halfMax = 400;
        $cropSquare = true;
    } else {
        $mainMax = 1400;
        $halfMax = 700;
        $cropSquare = false;
    }

    $pubDir = __DIR__ . '/../../assets/uploads/' . $kind;
    if (!is_dir($pubDir) && !@mkdir($pubDir, 0755, true)) {
        imagedestroy($srcImg);
        da_json(['ok' => false, 'message' => 'Gagal membuat folder upload publik.'], 500);
    }

    $slugBase = da_safe_slug_prefix($origName) . '-' . bin2hex(random_bytes(6));
    $hasWebp = function_exists('imagewebp');

    [$mainCanvas, $mw, $mh] = da_gd_resize_clean($srcImg, $mainMax, $cropSquare, !$hasWebp);
    [$halfCanvas, $hw, $hh] = da_gd_resize_clean($srcImg, $halfMax, $cropSquare, !$hasWebp);
    [$ogCanvas, $ow, $oh]   = da_gd_resize_clean($srcImg, $mainMax, $cropSquare, true);
    imagedestroy($srcImg);

    $ogFile = $slugBase . '.jpg';
    $ogPath = $pubDir . '/' . $ogFile;
    if (!imagejpeg($ogCanvas, $ogPath, 84)) {
        imagedestroy($mainCanvas);
        imagedestroy($halfCanvas);
        imagedestroy($ogCanvas);
        da_json(['ok' => false, 'message' => 'Gagal menyimpan varian JPEG fallback.'], 500);
    }
    imagedestroy($ogCanvas);

    if ($hasWebp) {
        $mainFile = $slugBase . '.webp';
        $halfFile = $slugBase . '-' . $hw . 'w.webp';
        $mainPath = $pubDir . '/' . $mainFile;
        $halfPath = $pubDir . '/' . $halfFile;
        $ok1 = imagewebp($mainCanvas, $mainPath, 82);
        $ok2 = imagewebp($halfCanvas, $halfPath, 80);
        $outMime = 'image/webp';
    } else {
        $mainFile = $ogFile;
        $halfFile = $slugBase . '-' . $hw . 'w.jpg';
        $mainPath = $ogPath;
        $halfPath = $pubDir . '/' . $halfFile;
        $ok1 = is_file($mainPath);
        $ok2 = imagejpeg($halfCanvas, $halfPath, 82);
        $outMime = 'image/jpeg';
    }
    imagedestroy($mainCanvas);
    imagedestroy($halfCanvas);

    if (!$ok1 || !$ok2) {
        da_json(['ok' => false, 'message' => 'Gagal menulis gambar hasil optimasi.'], 500);
    }

    foreach ([$mainPath, $halfPath, $ogPath] as $pf) {
        da_mirror_public_file($pf);   // salinan permanen, dipulihkan setelah deploy ulang
    }
    $mainSize = (int)filesize($mainPath);
    $url = '/assets/uploads/' . $kind . '/' . $mainFile;
    $halfUrl = '/assets/uploads/' . $kind . '/' . $halfFile;
    $ogUrl = '/assets/uploads/' . $kind . '/' . $ogFile;
    $srcset = $halfUrl . ' ' . $hw . 'w, ' . $url . ' ' . $mw . 'w';

    $fileId = 'pub-' . bin2hex(random_bytes(8));
    $now = da_now();
    $db->prepare('
        INSERT INTO files (id, scope, project_code, orig_name, mime, size, width, height, rel_path, uploaded_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $fileId,
        'public',
        '',
        $origName,
        $outMime,
        $mainSize,
        $mw,
        $mh,
        'assets/uploads/' . $kind . '/' . $mainFile,
        $user['username'],
        $now,
    ]);

    da_audit($db, $user['username'], 'Unggah media publik', $url, ['origSize' => $origSize, 'size' => $mainSize]);

    da_json([
        'ok'       => true,
        'fileId'   => $fileId,
        'url'      => $url,
        'srcset'   => $srcset,
        'ogImage'  => $ogUrl,
        'width'    => $mw,
        'height'   => $mh,
        'size'     => $mainSize,
        'origSize' => $origSize,
    ]);
}

/* ==================== scope=portal ==================== */
$projectCode = trim((string)($_POST['project'] ?? ''));
if ($projectCode !== '' && !da_user_has_project($user, $projectCode)) {
    da_json(['ok' => false, 'message' => 'Anda tidak memiliki akses unggah ke proyek ' . $projectCode . '.'], 403);
}
// Lampiran dokumen global: tandai jenis (dan ID) dokumennya agar unduhan dicek per jenis.
$docType = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', (string)($_POST['doc_type'] ?? '')) ?? '');
$docId = preg_replace('/[^A-Za-z0-9_-]/', '', (string)($_POST['doc_id'] ?? '')) ?? '';
$docType = substr($docType, 0, 16);
$docId = substr($docId, 0, 64);
if ($docType !== '' && $projectCode === '') {
    $projectCode = '_global';
}
if ($projectCode !== '_global') {
    $docType = '';
    $docId = '';
}
if (in_array($docType, ['GAJI', 'JU', 'COA', 'LKSET'], true) && !da_user_can_doc_type($user, $docType)) {
    da_json(['ok' => false, 'message' => 'Anda tidak berwenang melampirkan berkas ke dokumen ini.'], 403);
}

$privDir = da_private_upload_dir();
if (!is_dir($privDir) && !@mkdir($privDir, 0750, true)) {
    da_json(['ok' => false, 'message' => 'Gagal membuat folder simpan portal.'], 500);
}

$fileId = 'f-' . base_convert((string)(int)(microtime(true) * 1000), 10, 36) . '-' . bin2hex(random_bytes(6));
$now = da_now();

if ($isRaster) {
    $info = @getimagesize($tmpPath);
    if (!is_array($info) || ($info[0] ?? 0) < 1 || ($info[1] ?? 0) < 1) {
        da_json(['ok' => false, 'message' => 'Berkas gambar tidak valid.'], 400);
    }
    if ($info[0] > 12000 || $info[1] > 12000 || ($info[0] * $info[1]) > 64000000) {
        da_json(['ok' => false, 'message' => 'Dimensi gambar terlalu besar.'], 400);
    }
    $rawBytes = @file_get_contents($tmpPath);
    $srcImg = is_string($rawBytes) ? @imagecreatefromstring($rawBytes) : false;
    if (!($srcImg instanceof GdImage)) {
        da_json(['ok' => false, 'message' => 'Gagal memproses gambar.'], 400);
    }
    $srcImg = da_gd_fix_orientation($srcImg, $tmpPath, $mime);
    $hasWebp = function_exists('imagewebp');
    [$cleanImg, $w, $h] = da_gd_resize_clean($srcImg, 1920, false, !$hasWebp);
    imagedestroy($srcImg);

    $outExt = $hasWebp ? 'webp' : 'jpg';
    $outMime = $hasWebp ? 'image/webp' : 'image/jpeg';
    $storeName = $fileId . '.' . $outExt;
    $destPath = $privDir . '/' . $storeName;
    $saved = $hasWebp ? imagewebp($cleanImg, $destPath, 82) : imagejpeg($cleanImg, $destPath, 84);
    imagedestroy($cleanImg);

    if (!$saved || !is_file($destPath)) {
        da_json(['ok' => false, 'message' => 'Gagal menyimpan gambar portal.'], 500);
    }
    $size = (int)filesize($destPath);
    $displayName = pathinfo($origName, PATHINFO_FILENAME) . '.' . $outExt;

    $db->prepare('
        INSERT INTO files (id, scope, project_code, orig_name, mime, size, width, height, rel_path, uploaded_by, created_at, doc_type, doc_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $fileId,
        'portal',
        $projectCode,
        $displayName,
        $outMime,
        $size,
        $w,
        $h,
        'data/uploads/' . $storeName,
        $user['username'],
        $now,
        $docType,
        $docId,
    ]);

    da_audit($db, $user['username'], 'Unggah foto portal', $displayName, ['project' => $projectCode, 'size' => $size]);

    da_json([
        'ok'       => true,
        'fileId'   => $fileId,
        'url'      => 'api/upload.php?id=' . $fileId,
        'name'     => $displayName,
        'type'     => $outMime,
        'size'     => $size,
        'w'        => $w,
        'h'        => $h,
        'origSize' => $origSize,
    ]);
}

// Dokumen non-gambar aman untuk portal
$docAllow = [
    'pdf'  => ['application/pdf'],
    'txt'  => ['text/plain'],
    'csv'  => ['text/csv', 'text/plain', 'application/csv'],
    'doc'  => ['application/msword', 'application/CDFV2', 'application/x-ole-storage', 'application/octet-stream'],
    'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip'],
    'xls'  => ['application/vnd.ms-excel', 'application/CDFV2', 'application/x-ole-storage', 'application/octet-stream'],
    'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip'],
    'dwg'  => ['image/vnd.dwg', 'image/x-dwg', 'application/acad', 'application/x-acad', 'application/dwg', 'application/octet-stream'],
    'dxf'  => ['image/vnd.dxf', 'application/dxf', 'text/plain', 'application/octet-stream'],
];

if (!isset($docAllow[$ext]) || !in_array($mime, $docAllow[$ext], true)) {
    da_json(['ok' => false, 'message' => 'Format berkas .' . $ext . ' (' . $mime . ') tidak didukung.'], 400);
}

$canonicalMime = match ($ext) {
    'pdf'  => 'application/pdf',
    'txt'  => 'text/plain',
    'csv'  => 'text/csv',
    'doc'  => 'application/msword',
    'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xls'  => 'application/vnd.ms-excel',
    'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'dwg'  => 'application/acad',
    'dxf'  => 'application/dxf',
    default => $mime,
};

$storeName = $fileId . '.' . $ext;
$destPath = $privDir . '/' . $storeName;
$moved = is_uploaded_file($tmpPath) ? @move_uploaded_file($tmpPath, $destPath) : @rename($tmpPath, $destPath);
if (!$moved && @copy($tmpPath, $destPath)) {
    $moved = true;
}
if (!$moved || !is_file($destPath)) {
    da_json(['ok' => false, 'message' => 'Gagal menyimpan berkas unggahan di server.'], 500);
}
@chmod($destPath, 0640);

$size = (int)filesize($destPath);
$db->prepare('
    INSERT INTO files (id, scope, project_code, orig_name, mime, size, width, height, rel_path, uploaded_by, created_at, doc_type, doc_id)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
')->execute([
    $fileId,
    'portal',
    $projectCode,
    $origName,
    $canonicalMime,
    $size,
    'data/uploads/' . $storeName,
    $user['username'],
    $now,
    $docType,
    $docId,
]);

da_audit($db, $user['username'], 'Unggah berkas portal', $origName, ['project' => $projectCode, 'size' => $size]);

da_json([
    'ok'       => true,
    'fileId'   => $fileId,
    'url'      => 'api/upload.php?id=' . $fileId,
    'name'     => $origName,
    'type'     => $canonicalMime,
    'size'     => $size,
    'w'        => 0,
    'h'        => 0,
    'origSize' => $origSize,
]);

<?php
/**
 * do/ing architecture — Portal Core Data, Workflow Transition, Notification & Batch Sync API
 * Menangani proyek, data proyek (RAB/RAP/AHSP/DHSP/jadwal), pustaka global, dokumen + alur persetujuan,
 * notifikasi, identitas brand, tanda tangan elektronik, serta asset terproteksi (lib.js).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/seccrypt.php';
require_once __DIR__ . '/backup.php';
require_once __DIR__ . '/master.php';

/** Kunci pustaka AHSP/harga master yang boleh dibaca/disimpan. Kota harga: harga:<KODE> (dimuat malas). */
function da_lib_key_ok(string $k): bool {
    if (in_array($k, ['harga', 'harga:index', 'ahsp:index', 'ahsp:PUPR', 'ahsp:DOING', 'ahsp:DKI', 'ahsp:RABSENDIRI', 'ahsp:ANALISIS', 'material:riil', 'spek:material'], true)) {
        return true;
    }
    // ahsp:<KODE> = kategori AHSP tambahan yang dibuat Head/CEO (terdaftar di ahsp:index)
    return (bool)preg_match('/^harga:[A-Z0-9_]{2,32}\z/D', $k) || (bool)preg_match('/^ahsp:[A-Z][A-Z0-9]{1,15}\z/D', $k);
}

/** Batas ukuran satu pustaka (hasil json_encode). Total badan permintaan dibatasi da_read_json (12 MB). */
const DA_LIB_MAX_BYTES = 8388608;
const DA_LIB_MAX_CITIES = 500;

/** Validasi bentuk data pustaka. Melempar RuntimeException(400) bila tidak sesuai. */
function da_lib_validate(string $key, mixed $data): string {
    if (!is_array($data)) {
        throw new RuntimeException('Data pustaka harus berupa objek atau larik.', 400);
    }
    if ($key === 'harga:index') {
        $cities = $data['cities'] ?? null;
        if (!is_array($cities) || count($cities) > DA_LIB_MAX_CITIES) {
            throw new RuntimeException('Daftar kota tidak valid (maks. ' . DA_LIB_MAX_CITIES . ' kota).', 400);
        }
        $seen = [];
        foreach ($cities as $c) {
            $kode = is_array($c) ? (string)($c['kode'] ?? '') : '';
            if (!preg_match('/^[A-Z0-9_]{2,32}\z/D', $kode) || isset($seen[$kode])) {
                throw new RuntimeException('Kode kota tidak valid atau ganda.', 400);
            }
            $seen[$kode] = true;
        }
    } elseif ($key === 'ahsp:index') {
        $sets = $data['sets'] ?? null;
        if (!is_array($sets) || count($sets) > 40) {
            throw new RuntimeException('Daftar kategori AHSP tidak valid (maks. 40 kategori).', 400);
        }
        $seen = [];
        $reserved = ['PUPR', 'DKI', 'RABSENDIRI', 'DOING', 'PROYEK', 'ANALISIS', 'INDEX'];
        foreach ($sets as $c) {
            $kode = is_array($c) ? (string)($c['key'] ?? '') : '';
            $label = is_array($c) ? trim((string)($c['label'] ?? '')) : '';
            if (!preg_match('/^[A-Z][A-Z0-9]{1,15}\z/D', $kode) || isset($seen[$kode]) || in_array($kode, $reserved, true)
                || $label === '' || mb_strlen($label) > 80 || !in_array((string)($c['purpose'] ?? ''), ['RAB', 'RAP'], true)) {
                throw new RuntimeException('Kategori AHSP tidak valid, ganda, atau memakai kode bawaan.', 400);
            }
            $seen[$kode] = true;
        }
    } elseif ($key === 'harga' || str_starts_with($key, 'harga:')) {
        foreach (['bahan', 'jasa', 'sewa'] as $g) {
            if (isset($data[$g]) && !is_array($data[$g])) {
                throw new RuntimeException('Kelompok harga "' . $g . '" harus berupa larik.', 400);
            }
            foreach ($data[$g] ?? [] as $row) {
                if (!is_array($row)) {
                    throw new RuntimeException('Baris harga "' . $g . '" harus berupa objek.', 400);
                }
            }
        }
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        throw new RuntimeException('Data pustaka tidak dapat disimpan.', 400);
    }
    if (strlen($json) > DA_LIB_MAX_BYTES) {
        throw new RuntimeException('Pustaka terlalu besar (maks. ' . round(DA_LIB_MAX_BYTES / 1048576) . ' MB). Pecah per kota atau per set.', 413);
    }
    return $json;
}

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $action = (string)($_GET['action'] ?? 'bootstrap');

    if ($action === 'seed_asset') {
        da_require_auth();
        $file = (string)($_GET['file'] ?? '');
        $map = [
            'lib'  => __DIR__ . '/../data/lib.js',
        ];
        if (!isset($map[$file])) {
            da_json(['ok' => false, 'message' => 'Berkas data tidak dikenal.'], 404);
        }
        $path = $map[$file];
        if (!is_file($path)) {
            da_json(['ok' => false, 'message' => 'Berkas data tidak ditemukan.'], 404);
        }
        header('Content-Type: application/javascript; charset=utf-8');
        header('Cache-Control: private, no-store');
        header('Pragma: no-cache');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: DENY');
        header('X-Robots-Tag: noindex, nofollow, noarchive');
        header('Content-Length: ' . (string)filesize($path));
        readfile($path);
        exit;
    }

    da_api_headers('application/json; charset=utf-8');
    $user = da_require_auth();
    da_session_close();
    da_backup_tick();                // cadangan harian 23:59 WIB bila cron belum berjalan (kerja berat setelah respons terkirim)

    if ($action === 'lib') {
        // Muat malas satu kunci pustaka (mis. harga:BDG). Bootstrap tidak membawa semua kota.
        $lk = (string)($_GET['key'] ?? '');
        if (!da_lib_key_ok($lk)) {
            da_json(['ok' => false, 'message' => 'Kunci pustaka tidak valid.'], 400);
        }
        if (extension_loaded('zlib') && !ini_get('zlib.output_compression')) {
            ob_start('ob_gzhandler');   // AHSP master bisa beberapa MB; gzip memangkasnya ~90%
        }
        $stLib = $db->prepare('SELECT data_json, updated_at FROM library_data WHERE lib_key = ? LIMIT 1');
        $stLib->execute([$lk]);
        $rowLib = $stLib->fetch();
        da_json(['ok' => true, 'key' => $lk, 'data' => $rowLib ? json_decode((string)$rowLib['data_json'], true) : null,
                 'updated_at' => $rowLib ? (string)$rowLib['updated_at'] : null]);
    }

    if ($action !== 'bootstrap') {
        da_json(['ok' => false, 'message' => 'Aksi GET tidak dikenal.'], 400);
    }
    sec_migrate_docs($db);           // enkripsi sekali jalan untuk dokumen lama (idempoten, ada penanda)

    // 1. Proyek yang boleh diakses pengguna
    $allProjects = [];
    foreach ($db->query('SELECT code, data_json FROM projects ORDER BY code ASC')->fetchAll() as $r) {
        $p = json_decode((string)$r['data_json'], true);
        if (!is_array($p)) {
            continue;
        }
        $code = (string)($p['code'] ?? $r['code']);
        $isCreator = strcasecmp((string)($p['createdBy'] ?? ''), $user['username']) === 0;
        if ($isCreator || da_user_has_project($user, $code)) {
            $allProjects[] = $p;
        }
    }

    $reqProject = trim((string)($_GET['project'] ?? ''));
    $activeProject = '';
    if ($reqProject !== '') {
        foreach ($allProjects as $p) {
            if (($p['code'] ?? '') === $reqProject) {
                $activeProject = $reqProject;
                break;
            }
        }
    }
    // '_perusahaan' = mode perusahaan: tidak ada proyek aktif, data proyek tidak dikirim.
    if ($activeProject === '' && $reqProject !== '_perusahaan' && !empty($allProjects)) {
        foreach ($allProjects as $p) {
            if (($p['status'] ?? 'aktif') !== 'arsip') {
                $activeProject = (string)$p['code'];
                break;
            }
        }
        if ($activeProject === '') {
            $activeProject = (string)$allProjects[0]['code'];
        }
    }

    // 2. Pustaka global + brand + signatures
    $library = [
        'harga'      => null,
        'ahsp:PUPR'  => null,
        'ahsp:DOING' => null,
        'ahsp:DKI'   => null,
        'ahsp:RABSENDIRI' => null,
        'ahsp:ANALISIS' => null,
        'ahsp:index' => null,
        'harga:index' => null,
        'material:riil' => null,
        'spek:material' => null,
    ];
    $brand = new stdClass();
    $signatures = new stdClass();

    // Pustaka besar (AHSP, material riil) hanya dikirim sebagai penanda; klien memuatnya lewat action=lib bila perlu.
    $libMeta = da_libmeta_all($db);
    $stLibAll = $db->prepare("SELECT lib_key, updated_at, updated_by, length(data_json) AS len,
        CASE WHEN lib_key = 'material:riil' OR (lib_key LIKE 'ahsp:%' AND length(data_json) > " . (int)DA_LIB_LAZY_BYTES . ") THEN NULL ELSE data_json END AS data_json
        FROM library_data WHERE lib_key <> 'libmeta'");
    $stLibAll->execute();
    foreach ($stLibAll->fetchAll() as $r) {
        $k = (string)$r['lib_key'];
        if (!array_key_exists($k, $library) && preg_match('/^ahsp:[A-Z][A-Z0-9]{1,15}\z/D', $k)) {
            $library[$k] = null;   // kategori AHSP tambahan
        }
        if ($r['data_json'] === null) {
            if (array_key_exists($k, $library)) {
                $library[$k] = ['__lazy' => true, 'n' => (int)($libMeta[$k]['n'] ?? 0), 'bytes' => (int)$r['len'],
                                'at' => (string)$r['updated_at'], 'by' => (string)($r['updated_by'] ?? ''), 'versi' => (string)($libMeta[$k]['versi'] ?? '')];
            }
            continue;
        }
        $decoded = json_decode((string)$r['data_json'], true);
        if ($k === 'brand' && is_array($decoded)) {
            $brand = empty($decoded) ? new stdClass() : $decoded;
        } elseif ($k === 'signatures' && is_array($decoded)) {
            $signatures = empty($decoded) ? new stdClass() : $decoded;
        } elseif (array_key_exists($k, $library)) {
            $library[$k] = $decoded;
        }
    }

    // 3. Data proyek aktif
    $projectData = [];
    if ($activeProject !== '') {
        $stPd = $db->prepare('SELECT kind, data_json FROM project_data WHERE project_code = ?');
        $stPd->execute([$activeProject]);
        foreach ($stPd->fetchAll() as $r) {
            $projectData[(string)$r['kind']] = json_decode((string)$r['data_json'], true);
        }
    }

    // 4. Dokumen global & dokumen proyek aktif
    // Dokumen global hanya dikirim bila pengguna boleh membuka dek tipe itu (JU, GAJI, KAR, ASET … berisi angka rahasia),
    // atau bila ia penulisnya (mis. CUTI miliknya sendiri). VND, LEAD, PNW, KRY tetap dikirim ke semua seperti sebelumnya:
    // dipakai lintas dek (nama vendor di PO, mandor lama di UPH/RAP, CRM di dasbor).
    $docsGlobal = [];
    foreach ($db->query("SELECT data_json, doc_type, created_by FROM docs WHERE project_code = '_global' ORDER BY updated_at DESC")->fetchAll() as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (is_array($d) && da_user_can_see_global_doc($user, $d, (string)($r['doc_type'] ?? ''), (string)($r['created_by'] ?? ''))) {
            $docsGlobal[] = sec_doc_out($d, $user);
        }
    }

    $docsProject = [];
    if ($activeProject !== '') {
        $stDoc = $db->prepare('SELECT data_json FROM docs WHERE project_code = ? ORDER BY updated_at DESC');
        $stDoc->execute([$activeProject]);
        foreach ($stDoc->fetchAll() as $r) {
            $d = json_decode((string)$r['data_json'], true);
            if (is_array($d)) {
                $docsProject[] = sec_doc_out($d, $user);
            }
        }
    }

    // 5. Notifikasi pengguna
    $stNotif = $db->prepare("SELECT * FROM notifications WHERE target_user = ? OR target_user = '*' ORDER BY created_at DESC LIMIT 100");
    $stNotif->execute([$user['username']]);
    $notifications = [];
    foreach ($stNotif->fetchAll() as $r) {
        $readBy = json_decode((string)$r['read_by_json'], true);
        if (!is_array($readBy)) {
            $readBy = [];
        }
        $meta = json_decode((string)$r['meta_json'], true);
        if (!is_array($meta)) {
            $meta = [];
        }
        $notifications[] = [
            'id'         => (string)$r['id'],
            'to'         => (string)$r['target_user'],
            'title'      => (string)$r['title'],
            'text'       => (string)$r['title'],
            'body'       => (string)$r['body'],
            'link'       => (string)$r['link'],
            'href'       => (string)$r['link'],
            'read'       => in_array($user['username'], $readBy, true),
            'time'       => (string)$r['created_at'],
            'created_at' => (string)$r['created_at'],
            'from'       => (string)($meta['from'] ?? ''),
            'fromName'   => (string)($meta['fromName'] ?? ''),
            'type'       => (string)($meta['type'] ?? ''),
            'docId'      => (string)($meta['docId'] ?? ''),
            'docType'    => (string)($meta['docType'] ?? ''),
            'project'    => (string)($meta['project'] ?? ''),
        ];
    }

    // 6. Log audit
    $userLv = da_tier_level((string)$user['tier']);
    if ($userLv >= 4) {
        $auditRows = $db->query('SELECT id, actor, action, target, detail_json, created_at FROM audit_log ORDER BY id DESC LIMIT 150')->fetchAll();
    } else {
        $stAud = $db->prepare('SELECT id, actor, action, target, detail_json, created_at FROM audit_log WHERE actor = ? ORDER BY id DESC LIMIT 50');
        $stAud->execute([$user['username']]);
        $auditRows = $stAud->fetchAll();
    }
    $audit = array_map(static function (array $r): array {
        $det = json_decode((string)$r['detail_json'], true);
        $detailText = (string)$r['target'];
        if (is_array($det) && !empty($det['note'])) {
            $detailText .= ($detailText !== '' ? ' — ' : '') . (string)$det['note'];
        }
        return [
            'id'         => (int)$r['id'],
            't'          => (string)$r['created_at'],
            'created_at' => (string)$r['created_at'],
            'actor'      => (string)$r['actor'],
            'action'     => (string)$r['action'],
            'target'     => (string)$r['target'],
            'detail'     => $detailText,
        ];
    }, $auditRows);

    da_json([
        'ok'            => true,
        'projects'      => $allProjects,
        'activeProject' => $activeProject,
        'library'       => $library,
        'libMeta'       => empty($libMeta) ? new stdClass() : $libMeta,
        'masterProposals' => da_proposals_list($db),
        'projectData'   => empty($projectData) ? new stdClass() : $projectData,
        'docsGlobal'    => $docsGlobal,
        'docsProject'   => $docsProject,
        'notifications' => $notifications,
        'audit'         => $audit,
        'brand'         => $brand,
        'signatures'    => $signatures,
        'users'         => da_all_users($db, $user),
    ]);
}

if ($method !== 'POST') {
    da_api_headers('application/json; charset=utf-8');
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

da_api_headers('application/json; charset=utf-8');
$user = da_require_auth();
da_backup_tick();
$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
da_session_close();

/* ---------------- Helper aturan dokumen & alur persetujuan ---------------- */

function da_doc_policy(string $docType): array {
    $noWorkflow = ['VND', 'LEAD', 'KRY', 'LGL', 'IZN', 'KAR', 'SRP', 'LGP', 'ASET', 'KNP', 'PKJ', 'RPL', 'MOM', 'COA', 'LKSET'];
    if (in_array($docType, $noWorkflow, true)) {
        return ['workflow' => false, 'check' => 'Staff', 'approve' => 'Staff', 'scope' => (in_array($docType, ['LGL', 'IZN', 'PKJ', 'RPL', 'MOM'], true) ? 'project' : 'global')];
    }
    $highApproval = ['KTR', 'JDW', 'RPB', 'LM', 'LB', 'OPN', 'CCO', 'BA', 'BTL', 'EOT'];
    if (in_array($docType, $highApproval, true)) {
        return ['workflow' => true, 'check' => 'Head', 'approve' => 'CEO', 'scope' => 'project'];
    }
    if ($docType === 'LPB') {
        return ['workflow' => true, 'check' => 'Head', 'approve' => 'Head', 'scope' => 'project'];
    }
    if ($docType === 'GAJI') {
        return ['workflow' => true, 'check' => 'Head', 'approve' => 'Head', 'scope' => 'global'];
    }
    if (in_array($docType, ['PNR', 'RFI', 'KSB'], true)) {
        return ['workflow' => true, 'check' => 'Team Leader', 'approve' => 'Team Leader', 'scope' => 'project'];
    }
    $scope = in_array($docType, ['PNW', 'ABK', 'CUTI', 'GAJI', 'JU'], true) ? 'global' : 'project';
    return ['workflow' => true, 'check' => 'Team Leader', 'approve' => 'Head', 'scope' => $scope];
}

/* da_doc_deck, da_user_can_deck, da_user_can_payroll, da_user_can_see_global_doc … ada di db.php (dipakai juga oleh upload.php). */

function da_author_tier(PDO $db, string $username): string {
    if ($username === '') {
        return 'Staff';
    }
    $st = $db->prepare('SELECT tier FROM users WHERE username = ? LIMIT 1');
    $st->execute([$username]);
    $t = $st->fetchColumn();
    return is_string($t) && $t !== '' ? $t : 'Staff';
}

function da_doc_perms(PDO $db, array $user, array $doc): array {
    $type = (string)($doc['type'] ?? '');
    $policy = da_doc_policy($type);
    $status = (string)($doc['status'] ?? 'draf');
    $author = (string)($doc['author'] ?? '');
    $isAuthor = strcasecmp($author, $user['username']) === 0;
    $userLv = da_tier_level((string)$user['tier']);
    $isCEO = $userLv >= 5;
    $isHead = $userLv >= 4;
    $authorLv = da_tier_level(da_author_tier($db, $author));
    $higher = ($userLv > $authorLv) || $isCEO;

    $checkLv = da_tier_level($policy['check']);
    $approveLv = da_tier_level($policy['approve']);
    // GAJI: aturan penggajian; JU/COA/LKSET: Finance; CUTI: atasan sedivisi / HR / CEO (pemohon boleh mengajukan miliknya).
    $deckOk = da_user_can_doc_type($user, $type);
    $reviewOk = $deckOk;
    if ($type === 'CUTI') {
        $reviewOk = da_user_can_review_cuti($user, $doc);
        $deckOk = $isAuthor || $reviewOk;
    }

    return [
        'submit'  => in_array($status, ['draf', 'dikembalikan'], true) && ($isAuthor || $isHead) && $deckOk,
        'check'   => $status === 'diajukan' && $userLv >= $checkLv && (!$isAuthor || $isCEO) && $higher && $reviewOk,
        'approve' => ($status === 'diperiksa' || ($status === 'diajukan' && $userLv >= $approveLv))
                     && $userLv >= $approveLv && (!$isAuthor || $isCEO) && $higher && $reviewOk,
        'ret'     => in_array($status, ['diajukan', 'diperiksa'], true) && $userLv >= $checkLv && (!$isAuthor || $isCEO) && $reviewOk,
        'revise'  => $status === 'disetujui' && ($isAuthor || $isHead) && $deckOk,
        'pay'     => $status === 'disetujui' && $type === 'GAJI' && $isHead && $deckOk,
    ];
}

function da_insert_notif(PDO $db, string $to, array $fromUser, string $text, string $link, string $type, array $doc): void {
    if ($to === '' || strcasecmp($to, $fromUser['username']) === 0) {
        return;
    }
    $nid = 'n-' . bin2hex(random_bytes(8));
    $meta = json_encode([
        'from'     => $fromUser['username'],
        'fromName' => $fromUser['name'],
        'type'     => $type,
        'docId'    => (string)$doc['id'],
        'docType'  => (string)$doc['type'],
        'project'  => (string)$doc['project'],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $db->prepare('
        INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([$nid, $to, $text, '', $link, '[]', $meta ?: '{}', da_now()]);
}

function da_find_reviewers(PDO $db, array $doc, string $stage): array {
    $type = (string)($doc['type'] ?? '');
    $policy = da_doc_policy($type);
    $minLv = da_tier_level($stage === 'check' ? $policy['check'] : $policy['approve']);
    $author = (string)($doc['author'] ?? '');
    $authorLv = da_tier_level(da_author_tier($db, $author));
    $proj = (string)($doc['project'] ?? '_global');

    $out = [];
    foreach ($db->query('SELECT * FROM users WHERE approved = 1 AND active = 1')->fetchAll() as $row) {
        $u = da_user_public($row);
        if (strcasecmp($u['username'], $author) === 0) {
            continue;
        }
        $lv = da_tier_level($u['tier']);
        if ($lv < $minLv) {
            continue;
        }
        if ($lv < 5 && $lv <= $authorLv) {
            continue;
        }
        if (!da_user_has_project($u, $proj)) {
            continue;
        }
        if ($type === 'CUTI' ? !da_user_can_review_cuti($u, $doc) : !da_user_can_doc_type($u, $type)) {
            continue;
        }
        $out[] = $u['username'];
    }
    return $out;
}

function da_mark_doc_notifs_read(PDO $db, string $username, string $docId): void {
    $st = $db->prepare('SELECT id, read_by_json, meta_json FROM notifications WHERE target_user = ?');
    $st->execute([$username]);
    $upd = $db->prepare('UPDATE notifications SET read_by_json = ? WHERE id = ?');
    foreach ($st->fetchAll() as $r) {
        $meta = json_decode((string)$r['meta_json'], true);
        if (!is_array($meta) || (string)($meta['docId'] ?? '') !== $docId) {
            continue;
        }
        $readBy = json_decode((string)$r['read_by_json'], true);
        if (!is_array($readBy)) {
            $readBy = [];
        }
        if (!in_array($username, $readBy, true)) {
            $readBy[] = $username;
            $upd->execute([json_encode(array_values($readBy)), $r['id']]);
        }
    }
}

function da_doc_page_path(string $type): string {
    $pages = [
        'KTR' => 'perencanaan/kontrak/', 'RAB' => 'perencanaan/rab/', 'RAP' => 'perencanaan/rap/', 'BTL' => 'perencanaan/rap/',
        'DHSP' => 'perencanaan/dhsp/', 'AHSP' => 'perencanaan/ahsp/', 'JDW' => 'perencanaan/jadwal/', 'SPK' => 'perencanaan/spesifikasi/',
        'RPB' => 'perencanaan/pengawasan/', 'LPB' => 'perencanaan/pengawasan/', 'DOK' => 'perencanaan/dokumen/',
        'LH' => 'konstruksi/harian/', 'ABS' => 'konstruksi/absensi/', 'LM' => 'konstruksi/mingguan/',
        'LB' => 'konstruksi/bulanan/', 'OPN' => 'konstruksi/opname/', 'MR' => 'konstruksi/material/',
        'LPI' => 'konstruksi/inspeksi/', 'K3' => 'konstruksi/inspeksi/', 'NCR' => 'konstruksi/ncr/', 'CCO' => 'konstruksi/perubahan/',
        'BA' => 'konstruksi/berita-acara/', 'LEAD' => 'crm/', 'PNW' => 'crm/', 'VND' => 'data/',
        'KRY' => 'hr/', 'UPH' => 'hr/', 'RFQ' => 'pengadaan/', 'PO' => 'pengadaan/', 'PNR' => 'pengadaan/',
        'INV' => 'finance/', 'BYR' => 'finance/pengeluaran/', 'BYT' => 'finance/pengeluaran/', 'CC' => 'finance/cost-control/',
        'PJK' => 'finance/pajak/', 'SRT' => 'administrasi/',
        'LGL' => 'administrasi/', 'MOM' => 'administrasi/', 'PL' => 'serah-terima/', 'GRS' => 'serah-terima/', 'ART' => 'jurnal/',
        'RPL' => 'konstruksi/rapl/', 'RAPL' => 'konstruksi/rapl/', 'GBR' => 'perencanaan/teknik/', 'MAR' => 'perencanaan/teknik/', 'RFI' => 'perencanaan/teknik/',
        'HP' => 'perencanaan/teknik/', 'EOT' => 'perencanaan/teknik/', 'STK' => 'pengadaan/stok/', 'BIL' => 'finance/billing/',
        'KAS' => 'finance/kas-kecil/', 'MDR' => 'hr/mandor/', 'KSB' => 'hr/mandor/', 'LBR' => 'hr/mandor/', 'IZN' => 'administrasi/perizinan/',
        'JU' => 'perusahaan/finance/jurnal/', 'COA' => 'perusahaan/finance/jurnal/', 'LKSET' => 'perusahaan/finance/laporan/',
        'KAR' => 'perusahaan/hr/karyawan/', 'ABK' => 'perusahaan/hr/absensi/', 'CUTI' => 'perusahaan/hr/absensi/', 'GAJI' => 'perusahaan/hr/gaji/',
        'SRP' => 'perusahaan/administrasi/surat/', 'LGP' => 'perusahaan/administrasi/legal/', 'ASET' => 'perusahaan/administrasi/aset/',
        'KNP' => 'perusahaan/administrasi/kontrak/', 'PKJ' => 'hr/',
    ];
    return $pages[$type] ?? 'dashboard/';
}

function da_safe_svg_or_img(?string $src): bool {
    if ($src === null || $src === '') {
        return true;
    }
    if (da_safe_img_url($src)) {
        return true;
    }
    if (str_starts_with($src, 'data:image/svg+xml')) {
        $raw = '';
        if (str_contains($src, ';base64,')) {
            $parts = explode(';base64,', $src, 2);
            $raw = base64_decode($parts[1] ?? '', true) ?: '';
        } else {
            $parts = explode(',', $src, 2);
            $raw = rawurldecode($parts[1] ?? '');
        }
        if ($raw === '' || preg_match('/<script|\bon\w+\s*=|javascript:|<foreignObject/i', $raw)) {
            return false;
        }
        return true;
    }
    return false;
}

function da_data_exec_op(PDO $db, array $user, array $op): array {
    $action = (string)($op['action'] ?? '');
    $userLv = da_tier_level((string)$user['tier']);
    $now = da_now();

    switch ($action) {
        case 'save_project': {
            if ($userLv < 4) {
                throw new RuntimeException('Hanya CEO atau Head yang dapat menambah atau mengubah proyek.', 403);
            }
            $proj = $op['project'] ?? $op['data'] ?? null;
            if (!is_array($proj)) {
                throw new RuntimeException('Data proyek tidak valid.', 400);
            }
            $code = strtoupper(trim((string)($proj['code'] ?? '')));
            if (!preg_match('/^[A-Z0-9_-]{2,32}$/', $code)) {
                throw new RuntimeException('Kode proyek tidak valid.', 400);
            }
            $proj['code'] = $code;

            $stEx = $db->prepare('SELECT data_json FROM projects WHERE code = ?');
            $stEx->execute([$code]);
            $exRaw = $stEx->fetchColumn();
            if (is_string($exRaw)) {
                $ex = json_decode($exRaw, true);
                if (is_array($ex)) {
                    $proj['createdBy'] = $ex['createdBy'] ?? $user['username'];
                    $proj['createdAt'] = $ex['createdAt'] ?? da_today();
                }
            } else {
                $proj['createdBy'] = $proj['createdBy'] ?? $user['username'];
                $proj['createdAt'] = $proj['createdAt'] ?? da_today();
            }

            $db->prepare('REPLACE INTO projects (code, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
               ->execute([$code, json_encode($proj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], is_string($exRaw) ? 'Ubah proyek' : 'Tambah proyek', $code);
            return ['ok' => true, 'project' => $proj];
        }

        case 'delete_project': {
            if ($userLv < 4) {
                throw new RuntimeException('Hanya CEO atau Head yang dapat menghapus proyek.', 403);
            }
            $code = strtoupper(trim((string)($op['code'] ?? '')));
            $st = $db->prepare('DELETE FROM projects WHERE code = ?');
            $st->execute([$code]);
            if ($st->rowCount() === 0) {
                throw new RuntimeException('Proyek tidak ditemukan.', 404);
            }
            $db->prepare('DELETE FROM project_data WHERE project_code = ?')->execute([$code]);
            $db->prepare('DELETE FROM docs WHERE project_code = ?')->execute([$code]);
            da_audit($db, $user['username'], 'Hapus proyek', $code);
            return ['ok' => true, 'code' => $code];
        }

        case 'save_project_data': {
            if ($userLv < 2) {
                throw new RuntimeException('Peran Anda hanya bersifat lihat-saja.', 403);
            }
            $projectCode = trim((string)($op['project'] ?? $op['projectCode'] ?? ''));
            $kind = trim((string)($op['kind'] ?? $op['key'] ?? ''));
            if ($projectCode === '' || !preg_match('/^[A-Za-z0-9_:-]{1,48}$/', $kind) || !array_key_exists('data', $op)) {
                throw new RuntimeException('Parameter data proyek tidak valid.', 400);
            }
            if (!da_user_has_project($user, $projectCode)) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek ' . $projectCode . '.', 403);
            }
            // Mengosongkan RAB yang berisi = menghapus RAB: hanya CEO.
            if ($kind === 'rab' && $userLv < 5 && is_array($op['data']) && count($op['data']) === 0) {
                $stOld = $db->prepare('SELECT data_json FROM project_data WHERE project_code = ? AND kind = ? LIMIT 1');
                $stOld->execute([$projectCode, $kind]);
                $old = $stOld->fetchColumn();
                if ($old !== false && is_array($oldArr = json_decode((string)$old, true)) && count($oldArr) > 0) {
                    throw new RuntimeException('RAB hanya dapat dihapus oleh CEO.', 403);
                }
            }
            if ($kind === 'baseline' && $userLv < 4) {
                throw new RuntimeException('Baseline proyek hanya dapat dikunci atau diubah oleh Head atau CEO.', 403);
            }
            $expectedAt = trim((string)($op['expectedUpdatedAt'] ?? ''));
            if ($expectedAt !== '') {
                $stCur = $db->prepare('SELECT updated_at, updated_by FROM project_data WHERE project_code = ? AND kind = ? LIMIT 1' . da_sql_for_update($db));
                $stCur->execute([$projectCode, $kind]);
                $curRow = $stCur->fetch();
                if ($curRow && (string)$curRow['updated_at'] !== '' && (string)$curRow['updated_at'] !== $expectedAt) {
                    throw new RuntimeException('Data ' . $kind . ' proyek ' . $projectCode . ' baru saja diubah oleh ' . ($curRow['updated_by'] ?: 'pengguna lain') . '. Muat ulang agar perubahan tidak saling menimpa.', 409);
                }
            }
            $db->prepare('REPLACE INTO project_data (project_code, kind, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)')
               ->execute([$projectCode, $kind, json_encode($op['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], 'Ubah data ' . $kind, $projectCode);
            return ['ok' => true, 'project' => $projectCode, 'kind' => $kind, 'updatedAt' => $now];
        }

        case 'reset_project_data': {
            if ($userLv < 2) {
                throw new RuntimeException('Peran Anda hanya bersifat lihat-saja.', 403);
            }
            $projectCode = trim((string)($op['project'] ?? $op['projectCode'] ?? ''));
            $kind = trim((string)($op['kind'] ?? $op['key'] ?? ''));
            if ($projectCode === '' || $kind === '') {
                throw new RuntimeException('Parameter reset data proyek tidak valid.', 400);
            }
            if ($kind === 'rab' && $userLv < 5) {
                throw new RuntimeException('RAB hanya dapat dihapus oleh CEO.', 403);
            }
            if (!da_user_has_project($user, $projectCode)) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek ' . $projectCode . '.', 403);
            }
            $db->prepare('DELETE FROM project_data WHERE project_code = ? AND kind = ?')->execute([$projectCode, $kind]);
            da_audit($db, $user['username'], $kind === 'rab' ? 'Hapus RAB' : 'Kembalikan data ' . $kind . ' ke dasar', $projectCode);
            return ['ok' => true, 'project' => $projectCode, 'kind' => $kind];
        }

        case 'save_lib': {
            if ($userLv < 4) {
                throw new RuntimeException('Master AHSP/harga hanya dapat diubah langsung oleh Head atau CEO. Ajukan usulan harga untuk disetujui.', 403);
            }
            $libKey = (string)($op['key'] ?? $op['libKey'] ?? $op['name'] ?? '');
            if (!da_lib_key_ok($libKey) || !array_key_exists('data', $op)) {
                throw new RuntimeException('Kunci pustaka atau data tidak valid.', 400);
            }
            if (preg_match('/^harga:([A-Z0-9_]{2,32})\z/D', $libKey, $mK) && $mK[1] !== 'index') {
                // Kota harus terdaftar di harga:index (op harga:index dalam batch yang sama sudah tersimpan lebih dulu).
                $stIdx = $db->prepare('SELECT data_json FROM library_data WHERE lib_key = ? LIMIT 1');
                $stIdx->execute(['harga:index']);
                $rIdx = $stIdx->fetch();
                $idx = $rIdx ? json_decode((string)$rIdx['data_json'], true) : null;
                $okCity = false;
                foreach ((is_array($idx) ? ($idx['cities'] ?? []) : []) as $c) {
                    if (is_array($c) && (string)($c['kode'] ?? '') === $mK[1]) { $okCity = true; break; }
                }
                if (!$okCity) {
                    throw new RuntimeException('Kota ' . $mK[1] . ' belum terdaftar di daftar kota harga.', 400);
                }
            }
            $libJson = da_lib_validate($libKey, $op['data']);
            $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
               ->execute([$libKey, $libJson, $user['username'], $now]);
            da_libmeta_set($db, $libKey, $libJson, $user['username'], $now);
            da_audit($db, $user['username'], 'Ubah pustaka ' . $libKey, '');
            return ['ok' => true, 'key' => $libKey];
        }

        case 'reset_lib': {
            if ($userLv < 4) {
                throw new RuntimeException('Pustaka master AHSP/harga hanya dapat direset Head atau CEO.', 403);
            }
            $libKey = (string)($op['key'] ?? $op['libKey'] ?? $op['name'] ?? '');
            if (!da_lib_key_ok($libKey)) {
                throw new RuntimeException('Kunci pustaka tidak valid.', 400);
            }
            $db->prepare('DELETE FROM library_data WHERE lib_key = ?')->execute([$libKey]);
            da_libmeta_set($db, $libKey, null, $user['username'], $now);
            da_audit($db, $user['username'], 'Kembalikan pustaka ' . $libKey, '');
            return ['ok' => true, 'key' => $libKey];
        }

        case 'seed_master':
        case 'patch_lib':
        case 'propose_master':
        case 'review_master':
            return da_master_op($db, $user, $op, $userLv, $now);

        case 'save_doc': {
            if ($userLv < 2) {
                throw new RuntimeException('Peran Anda hanya bersifat lihat-saja.', 403);
            }
            $doc = $op['doc'] ?? null;
            if (!is_array($doc) || empty($doc['type'])) {
                throw new RuntimeException('Struktur dokumen tidak valid.', 400);
            }
            $docType = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', (string)$doc['type']));
            $project = trim((string)($doc['project'] ?? '_global'));
            if ($project === '') {
                $project = '_global';
            }
            if (!da_user_has_project($user, $project)) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek ' . $project . '.', 403);
            }
            if (in_array($docType, ['GAJI', 'JU', 'COA', 'LKSET'], true) && !da_user_can_doc_type($user, $docType)) {
                throw new RuntimeException($docType === 'GAJI'
                    ? 'Penggajian hanya dapat diubah Head ke atas atau divisi HR / Finance.'
                    : 'Pembukuan perusahaan hanya dapat diubah CEO atau divisi Finance.', 403);
            }

            $id = trim((string)($doc['id'] ?? ''));
            if ($id === '') {
                $id = strtolower($docType) . '-' . base_convert((string)(int)(microtime(true) * 1000), 10, 36) . '-' . bin2hex(random_bytes(3));
            }
            $doc['id'] = $id;
            $doc['type'] = $docType;
            $doc['project'] = $project;

            $stEx = $db->prepare('SELECT * FROM docs WHERE id = ? LIMIT 1');
            $stEx->execute([$id]);
            $existing = $stEx->fetch();
            $policy = da_doc_policy($docType);

            if ($existing) {
                $exStatus = (string)$existing['status'];
                $exDocRaw = json_decode((string)$existing['data_json'], true) ?: [];   // apa adanya di DB (field rahasia terenkripsi)
                $exDoc = sec_doc_decrypt($exDocRaw);
                if (strtoupper((string)$existing['doc_type']) !== $docType || (string)$existing['project_code'] !== $project) {
                    throw new RuntimeException('Jenis atau proyek dokumen tidak boleh diubah.', 400);
                }
                $isMine = strcasecmp((string)($existing['created_by'] ?? ($exDoc['author'] ?? '')), $user['username']) === 0;
                $isSharedReg = in_array($docType, ['VND', 'LEAD', 'KRY', 'LGL', 'IZN', 'MOM', 'COA', 'LKSET'], true);
                $reqStatus = (string)($doc['status'] ?? '');
                // GAJI: penandaan dibayar (disetujui → dibayar) lewat simpan dokumen. Hanya tglBayar yang diterima.
                $paid = $reqStatus === 'dibayar' && $docType === 'GAJI' && $exStatus === 'disetujui' && $userLv >= 4;
                $locked = in_array($docType, ['GAJI', 'JU'], true) && in_array($exStatus, ['disetujui', 'dibayar'], true);
                if ($locked && !$paid) {
                    // Simpan ulang tanpa perubahan data (mis. hitung otomatis) tidak dianggap galat.
                    if (($doc['data'] ?? null) == ($exDoc['data'] ?? null)) {
                        return ['ok' => true, 'doc' => sec_doc_out($exDocRaw, $user), 'unchanged' => true];
                    }
                    throw new RuntimeException('Dokumen ' . ($exDoc['no'] ?? $docType) . ' sudah ' . $exStatus . ' dan tidak dapat diubah lagi.', 409);
                }
                if (!$paid && in_array($exStatus, ['diajukan', 'diperiksa', 'disetujui', 'dibayar'], true) && $userLv < 4) {
                    throw new RuntimeException('Dokumen berstatus ' . $exStatus . ' tidak dapat diubah langsung.', 403);
                }
                if (!$isMine && !$isSharedReg && $userLv < 4) {
                    throw new RuntimeException('Anda tidak berhak menyunting dokumen milik pengguna lain.', 403);
                }
                $doc['author'] = $exDoc['author'] ?? $existing['created_by'] ?? $user['username'];
                $doc['authorName'] = $exDoc['authorName'] ?? $doc['author'];
                $doc['created'] = $exDoc['created'] ?? $existing['created_at'];
                if ($paid) {
                    $tglBayar = (string)($doc['data']['tglBayar'] ?? '');
                    $doc = $exDocRaw;
                    $doc['data'] = is_array($doc['data'] ?? null) ? $doc['data'] : [];
                    $doc['data']['tglBayar'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', $tglBayar) ? $tglBayar : substr($now, 0, 10);
                    $doc['status'] = 'dibayar';
                    $doc['history'] = is_array($doc['history'] ?? null) ? $doc['history'] : [];
                    $doc['history'][] = ['t' => $now, 'by' => $user['username'], 'action' => 'Dibayar', 'note' => ''];
                } else {
                    // Status hanya berubah lewat transition_doc (atau cabang dibayar di atas).
                    $doc['status'] = $exStatus;
                    // Tanda tangan & jejak persetujuan dikelola server (lewat transition_doc).
                    foreach (['signs', 'approvedBy', 'approvedAt', 'checkedBy', 'checkedAt', 'submittedAt', 'rev'] as $k) {
                        if (array_key_exists($k, $exDoc)) {
                            $doc[$k] = $exDoc[$k];
                        } else {
                            unset($doc[$k]);
                        }
                    }
                }
                // KAR: pengguna tanpa hak penggajian tidak melihat field rahasia → ambil kembali dari dokumen tersimpan.
                if ($docType === 'KAR' && !da_user_can_payroll($user)) {
                    $doc['data'] = is_array($doc['data'] ?? null) ? $doc['data'] : [];
                    foreach (SEC_KAR_FIELDS as $k) {
                        if (is_array($exDocRaw['data'] ?? null) && array_key_exists($k, $exDocRaw['data'])) {
                            $doc['data'][$k] = $exDocRaw['data'][$k];   // nilai terenkripsi dari DB, dikembalikan apa adanya
                        } else {
                            unset($doc['data'][$k]);
                        }
                    }
                }
            } else {
                $doc['author'] = $user['username'];
                $doc['authorName'] = $user['name'];
                $doc['created'] = $doc['created'] ?? $now;
                // Dokumen baru: jenis beralur selalu mulai dari draf (GAJI, JU, COA, LKSET, CUTI, dst.), apa pun kiriman klien.
                $doc['status'] = $policy['workflow'] === false ? 'aktif' : 'draf';
                foreach (['signs', 'approvedBy', 'approvedAt', 'checkedBy', 'checkedAt', 'submittedAt'] as $k) {
                    unset($doc[$k]);
                }
                if ($docType === 'KAR' && !da_user_can_payroll($user) && is_array($doc['data'] ?? null)) {
                    foreach (SEC_KAR_FIELDS as $k) {
                        unset($doc['data'][$k]);
                    }
                }
            }

            if (empty($doc['seq'])) {
                $stSeq = $db->prepare('SELECT data_json FROM docs WHERE project_code = ? AND doc_type = ?');
                $stSeq->execute([$project, $docType]);
                $maxSeq = 0;
                foreach ($stSeq->fetchAll() as $r) {
                    $jd = json_decode((string)$r['data_json'], true);
                    $sq = (int)($jd['seq'] ?? 0);
                    if ($sq > $maxSeq) {
                        $maxSeq = $sq;
                    }
                }
                $doc['seq'] = $maxSeq + 1;
            }
            $code = trim((string)($doc['no'] ?? ''));
            if ($code === '') {
                $code = sprintf('%s-%s-%03d', $docType, $project === '_global' ? gmdate('Y') : $project, (int)$doc['seq']);
                $doc['no'] = $code;
            }
            $doc['updated'] = $now;

            $db->prepare('
                REPLACE INTO docs (id, code, project_code, doc_type, status, data_json, created_by, updated_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ')->execute([
                $id,
                $code,
                $project,
                $docType,
                (string)$doc['status'],
                json_encode(sec_doc_encrypt($doc), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                (string)$doc['author'],
                $user['username'],
                (string)$doc['created'],
                $now,
            ]);

            // Sinkronkan status lead bila doc LEAD berubah tahap
            if ($docType === 'LEAD' && is_array($doc['data'] ?? null) && !empty($doc['data']['tahap'])) {
                $db->prepare('UPDATE leads SET status = ? WHERE doc_id = ?')->execute([(string)$doc['data']['tahap'], $id]);
            }

            da_audit($db, $user['username'], ($existing ? 'Simpan ' : 'Buat ') . $docType, $code);
            return ['ok' => true, 'doc' => sec_doc_out($doc, $user)];
        }

        case 'delete_doc': {
            $id = trim((string)($op['id'] ?? ''));
            if ($id === '') {
                throw new RuntimeException('ID dokumen wajib diisi.', 400);
            }
            $st = $db->prepare('SELECT * FROM docs WHERE id = ? LIMIT 1');
            $st->execute([$id]);
            $row = $st->fetch();
            if (!$row) {
                throw new RuntimeException('Dokumen tidak ditemukan.', 404);
            }
            if (!da_user_has_project($user, (string)$row['project_code'])) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek dokumen ini.', 403);
            }
            $doc = json_decode((string)$row['data_json'], true) ?: [];
            $isMine = strcasecmp((string)($row['created_by'] ?? ($doc['author'] ?? '')), $user['username']) === 0;
            $status = (string)$row['status'];
            $deletableStatus = in_array($status, ['draf', 'aktif', 'dikembalikan'], true);

            if ($userLv < 5 && !($deletableStatus && ($isMine || $userLv >= 4))) {
                throw new RuntimeException('Anda tidak berwenang menghapus dokumen ini.', 403);
            }
            if (in_array((string)$row['doc_type'], ['GAJI', 'JU', 'COA', 'LKSET'], true) && !da_user_can_doc_type($user, (string)$row['doc_type'])) {
                throw new RuntimeException('Anda tidak berwenang menghapus dokumen ini.', 403);
            }
            $db->prepare('DELETE FROM docs WHERE id = ?')->execute([$id]);
            if ((string)$row['doc_type'] === 'LEAD') {
                $nowDel = da_now();
                $leadRef = trim((string)($doc['data']['leadId'] ?? ''));
                if ($leadRef === '' && !empty($doc['data']['catatan']) && preg_match('/Ref\.\s*Lead\s*Website\s*#([A-Za-z0-9_-]+)/i', (string)$doc['data']['catatan'], $mRef)) {
                    $leadRef = trim($mRef[1]);
                }
                if ($leadRef !== '') {
                    $db->prepare("UPDATE leads SET deleted_at = ?, status = 'Dihapus' WHERE (doc_id = ? OR id = ?) AND deleted_at = ''")
                       ->execute([$nowDel, $id, $leadRef]);
                } else {
                    $db->prepare("UPDATE leads SET deleted_at = ?, status = 'Dihapus' WHERE doc_id = ? AND deleted_at = ''")
                       ->execute([$nowDel, $id]);
                }
            }
            da_audit($db, $user['username'], 'Hapus ' . $row['doc_type'], (string)$row['code']);
            return ['ok' => true, 'id' => $id];
        }

        case 'transition_doc': {
            $id = trim((string)($op['id'] ?? ''));
            $act = trim((string)($op['transition'] ?? $op['subAction'] ?? $op['toAction'] ?? ''));
            $note = trim((string)($op['note'] ?? ''));
            $useSign = !empty($op['sign']);
            $signVer = trim((string)($op['signVer'] ?? ''));

            if ($id === '' || $act === '') {
                throw new RuntimeException('ID dokumen dan aksi transisi wajib diisi.', 400);
            }
            $st = $db->prepare('SELECT * FROM docs WHERE id = ? LIMIT 1');
            $st->execute([$id]);
            $row = $st->fetch();
            if (!$row) {
                throw new RuntimeException('Dokumen tidak ditemukan.', 404);
            }
            if (!da_user_has_project($user, (string)$row['project_code'])) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek dokumen ini.', 403);
            }
            $doc = json_decode((string)$row['data_json'], true);
            if (!is_array($doc)) {
                throw new RuntimeException('Data dokumen rusak.', 500);
            }
            $policy = da_doc_policy((string)$doc['type']);
            if (!$policy['workflow']) {
                throw new RuntimeException('Dokumen jenis ' . $doc['type'] . ' tidak memakai alur persetujuan.', 400);
            }

            $transitions = [
                'ajukan'     => ['from' => ['draf', 'dikembalikan'], 'to' => 'diajukan',     'label' => 'Diajukan',      'perm' => 'submit'],
                'periksa'    => ['from' => ['diajukan'],             'to' => 'diperiksa',    'label' => 'Diperiksa',     'perm' => 'check'],
                'setujui'    => ['from' => ['diajukan', 'diperiksa'],'to' => 'disetujui',    'label' => 'Disetujui',     'perm' => 'approve'],
                'kembalikan' => ['from' => ['diajukan', 'diperiksa'],'to' => 'dikembalikan', 'label' => 'Dikembalikan',  'perm' => 'ret'],
                'revisi'     => ['from' => ['disetujui'],            'to' => 'draf',         'label' => 'Revisi dibuka', 'perm' => 'revise'],
                'bayar'      => ['from' => ['disetujui'],            'to' => 'dibayar',      'label' => 'Dibayar',       'perm' => 'pay'],
            ];
            if (!isset($transitions[$act])) {
                throw new RuntimeException('Aksi transisi tidak dikenal.', 400);
            }
            $tr = $transitions[$act];
            $curStatus = (string)($doc['status'] ?? $row['status']);
            if (!in_array($curStatus, $tr['from'], true)) {
                throw new RuntimeException('Transisi ' . $act . ' tidak diizinkan dari status ' . $curStatus . '.', 400);
            }
            $perms = da_doc_perms($db, $user, $doc);
            if (empty($perms[$tr['perm']])) {
                throw new RuntimeException('Anda tidak berwenang melakukan aksi ' . $act . ' pada dokumen ini.', 403);
            }

            $doc['status'] = $tr['to'];
            if ($act === 'revisi') {
                $doc['rev'] = ((int)($doc['rev'] ?? 0)) + 1;
                $doc['signs'] = [];
            } elseif ($act === 'ajukan') {
                $doc['submittedAt'] = $now;
                $doc['signs'] = [];
            } elseif ($act === 'periksa') {
                $doc['checkedBy'] = $user['username'];
                $doc['checkedAt'] = $now;
            } elseif ($act === 'setujui') {
                $doc['approvedBy'] = $user['username'];
                $doc['approvedAt'] = $now;
            }

            if ($useSign && in_array($act, ['ajukan', 'periksa', 'setujui'], true)) {
                $slot = $act === 'ajukan' ? 0 : ($act === 'periksa' ? 1 : 2);
                $signs = array_values(array_filter(
                    is_array($doc['signs'] ?? null) ? $doc['signs'] : [],
                    static fn($x) => is_array($x) && ((int)($x['slot'] ?? -1)) !== $slot
                ));
                $signs[] = [
                    'slot' => $slot,
                    'user' => $user['username'],
                    'name' => $user['name'],
                    'tier' => $user['tier'],
                    'at'   => $now,
                    'ver'  => $signVer,
                ];
                $doc['signs'] = $signs;
            }

            if (!is_array($doc['history'] ?? null)) {
                $doc['history'] = [];
            }
            $doc['history'][] = [
                't'      => $now,
                'by'     => $user['username'],
                'action' => $tr['label'] . ($useSign ? ' (E-Sign)' : ''),
                'note'   => $note,
            ];
            $doc['updated'] = $now;

            $db->prepare('UPDATE docs SET status = ?, data_json = ?, updated_by = ?, updated_at = ? WHERE id = ?')
               ->execute([$doc['status'], json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now, $id]);

            // Notifikasi alur kerja
            $label = (!empty($doc['title']) ? $doc['title'] . ' · ' : '') . $doc['no'];
            $href = da_doc_page_path((string)$doc['type']) . '#' . $doc['type'] . ':' . $doc['id'];
            $author = (string)($doc['author'] ?? '');

            if ($act === 'ajukan') {
                $chk = da_find_reviewers($db, $doc, 'check');
                $apv = da_find_reviewers($db, $doc, 'approve');
                $targets = !empty($chk) ? $chk : $apv;
                foreach ($targets as $toU) {
                    da_insert_notif($db, $toU, $user, $user['name'] . ' meminta pemeriksaan/tanda tangan: ' . $label, $href, 'ajukan', $doc);
                }
            } elseif ($act === 'periksa') {
                foreach (da_find_reviewers($db, $doc, 'approve') as $toU) {
                    da_insert_notif($db, $toU, $user, $user['name'] . ' sudah memeriksa, menunggu persetujuan Anda: ' . $label, $href, 'periksa', $doc);
                }
                da_insert_notif($db, $author, $user, $label . ' sudah diperiksa oleh ' . $user['name'], $href, 'periksa', $doc);
            } elseif ($act === 'setujui') {
                da_insert_notif($db, $author, $user, $label . ' disetujui & ditandatangani ' . $user['name'], $href, 'setujui', $doc);
            } elseif ($act === 'kembalikan') {
                da_insert_notif($db, $author, $user, $label . ' dikembalikan oleh ' . $user['name'] . ($note !== '' ? ' (' . $note . ')' : ''), $href, 'kembalikan', $doc);
            }

            da_mark_doc_notifs_read($db, $user['username'], $id);
            da_audit($db, $user['username'], $tr['label'] . ' ' . $doc['type'], (string)$doc['no'], $note !== '' ? ['note' => $note] : []);
            return ['ok' => true, 'doc' => sec_doc_out($doc, $user)];
        }

        case 'save_brand': {
            if ($userLv < 4) {
                throw new RuntimeException('Hanya CEO atau Head yang dapat mengubah identitas brand.', 403);
            }
            $brand = $op['brand'] ?? $op['data'] ?? null;
            if (!is_array($brand)) {
                throw new RuntimeException('Data brand tidak valid.', 400);
            }
            if (isset($brand['logo']) && !da_safe_svg_or_img((string)$brand['logo'])) {
                throw new RuntimeException('Format logo tidak diizinkan.', 400);
            }
            $brand['updatedBy'] = $user['username'];
            $brand['updatedAt'] = $now;
            $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
               ->execute(['brand', json_encode($brand, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], 'Ganti identitas/logo', (string)($brand['name'] ?? 'logo'));
            return ['ok' => true, 'brand' => $brand];
        }

        case 'save_sign': {
            $targetUser = trim((string)($op['username'] ?? $user['username']));
            if (strcasecmp($targetUser, $user['username']) !== 0 && $userLv < 4) {
                throw new RuntimeException('Anda hanya dapat mengubah tanda tangan Anda sendiri.', 403);
            }
            $signObj = is_array($op['sign'] ?? null) ? $op['sign'] : [];
            $ver = trim((string)($op['ver'] ?? ($signObj['cur'] ?? '')));
            $signV = is_array($signObj['v'] ?? null) ? $signObj['v'] : [];
            $nestedUrl = '';
            if ($ver !== '' && isset($signV[$ver]) && is_string($signV[$ver])) {
                $nestedUrl = $signV[$ver];
            } elseif (!empty($signV)) {
                $lastKey = array_key_last($signV);
                if ($lastKey !== null && is_string($signV[$lastKey])) {
                    $nestedUrl = $signV[$lastKey];
                    if ($ver === '') {
                        $ver = (string)$lastKey;
                    }
                }
            }
            $dataUrl = (string)($op['dataUrl'] ?? $op['sig'] ?? ($nestedUrl !== '' ? $nestedUrl : ($signObj['img'] ?? ($signObj['dataUrl'] ?? ''))));
            if ($dataUrl === '' || !da_safe_svg_or_img($dataUrl)) {
                throw new RuntimeException('Format gambar tanda tangan tidak valid.', 400);
            }
            if (strlen($dataUrl) > 500000) {
                throw new RuntimeException('Ukuran tanda tangan terlalu besar.', 400);
            }

            $st = $db->prepare('SELECT data_json FROM library_data WHERE lib_key = ?');
            $st->execute(['signatures']);
            $raw = $st->fetchColumn();
            $all = is_string($raw) ? json_decode($raw, true) : [];
            if (!is_array($all)) {
                $all = [];
            }
            $rec = is_array($all[$targetUser] ?? null) ? $all[$targetUser] : ['v' => []];
            if ($ver === '') {
                $ver = 's' . base_convert((string)(int)(microtime(true) * 1000), 10, 36);
            }
            if (!is_array($rec['v'] ?? null)) {
                $rec['v'] = [];
            }
            $rec['v'][$ver] = $dataUrl;
            $rec['cur'] = $ver;
            $rec['placeholder'] = false;
            $rec['at'] = $now;
            if (count($rec['v']) > 5) {
                $keys = array_keys($rec['v']);
                $remove = array_slice($keys, 0, count($keys) - 5);
                foreach ($remove as $rk) {
                    if ($rk !== $ver) {
                        unset($rec['v'][$rk]);
                    }
                }
            }
            $all[$targetUser] = $rec;
            $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
               ->execute(['signatures', json_encode($all, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], 'Perbarui tanda tangan', $targetUser);
            return ['ok' => true, 'ver' => $ver, 'signatures' => $all];
        }

        case 'read_notif': {
            $nid = trim((string)($op['id'] ?? ''));
            if ($nid === '') {
                throw new RuntimeException('ID notifikasi wajib diisi.', 400);
            }
            $st = $db->prepare("SELECT id, read_by_json FROM notifications WHERE id = ? AND (target_user = ? OR target_user = '*') LIMIT 1");
            $st->execute([$nid, $user['username']]);
            $row = $st->fetch();
            if ($row) {
                $readBy = json_decode((string)$row['read_by_json'], true);
                if (!is_array($readBy)) {
                    $readBy = [];
                }
                if (!in_array($user['username'], $readBy, true)) {
                    $readBy[] = $user['username'];
                    $db->prepare('UPDATE notifications SET read_by_json = ? WHERE id = ?')
                       ->execute([json_encode(array_values($readBy)), $nid]);
                }
            }
            return ['ok' => true, 'id' => $nid];
        }

        case 'read_all_notif': {
            $st = $db->prepare("SELECT id, read_by_json FROM notifications WHERE target_user = ? OR target_user = '*'");
            $st->execute([$user['username']]);
            $upd = $db->prepare('UPDATE notifications SET read_by_json = ? WHERE id = ?');
            foreach ($st->fetchAll() as $row) {
                $readBy = json_decode((string)$row['read_by_json'], true);
                if (!is_array($readBy)) {
                    $readBy = [];
                }
                if (!in_array($user['username'], $readBy, true)) {
                    $readBy[] = $user['username'];
                    $upd->execute([json_encode(array_values($readBy)), $row['id']]);
                }
            }
            return ['ok' => true];
        }

        default:
            throw new RuntimeException('Aksi tidak dikenal: ' . $action, 400);
    }
}

$action = (string)($in['action'] ?? '');
if ($action === 'batch_sync') {
    $ops = $in['ops'] ?? null;
    if (!is_array($ops) || count($ops) > 200) {
        da_json(['ok' => false, 'message' => 'Daftar ops batch tidak valid atau melebihi 200 item.'], 400);
    }
    try {
        $results = da_db_retry($db, static function (PDO $db) use ($user, $ops): array {
            $resList = [];
            $db->beginTransaction();
            try {
                foreach ($ops as $idx => $opItem) {
                    if (!is_array($opItem)) {
                        $resList[] = ['id' => $idx, 'ok' => false, 'error' => 'Entri op tidak valid.'];
                        continue;
                    }
                    $opId = $opItem['id'] ?? $opItem['opId'] ?? $idx;
                    $sp = 'da_op_' . (int)$idx;
                    $db->exec('SAVEPOINT ' . $sp);
                    try {
                        $execOp = is_array($opItem['payload'] ?? null)
                            ? array_merge($opItem['payload'], ['action' => (string)($opItem['action'] ?? '')])
                            : $opItem;
                        $res = da_data_exec_op($db, $user, $execOp);
                        $db->exec('RELEASE SAVEPOINT ' . $sp);
                        $resList[] = array_merge($res, ['id' => $opId, 'ok' => true]);
                    } catch (Throwable $e) {
                        if (da_is_transient_db_lock($e)) {
                            throw $e; // biarkan da_db_retry mengulang seluruh batch secara atomik
                        }
                        $db->exec('ROLLBACK TO SAVEPOINT ' . $sp);
                        $db->exec('RELEASE SAVEPOINT ' . $sp);
                        $resList[] = ['id' => $opId, 'ok' => false, 'error' => $e->getMessage()];
                    }
                }
                $db->commit();
                return $resList;
            } catch (Throwable $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                throw $e;
            }
        });
    } catch (Throwable $e) {
        da_json(['ok' => false, 'message' => 'Gagal memproses batch sinkronisasi: ' . $e->getMessage()], 500);
    }
    da_json(['ok' => true, 'results' => $results]);
}

try {
    $res = da_db_retry($db, static fn(PDO $pdo): array => da_data_exec_op($pdo, $user, $in));
    da_json($res);
} catch (RuntimeException $e) {
    $code = $e->getCode();
    $http = ($code >= 400 && $code < 600) ? $code : 400;
    da_json(['ok' => false, 'message' => $e->getMessage()], $http);
} catch (Throwable $e) {
    da_json(['ok' => false, 'message' => 'Terjadi kesalahan server saat menyimpan data.'], 500);
}

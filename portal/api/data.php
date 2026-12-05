<?php
/**
 * doing architecture — Portal Core Data, Workflow Transition, Notification & Batch Sync API
 * Menangani proyek, data proyek (RAB/RAP/AHSP/DHSP/jadwal), pustaka global, dokumen + alur persetujuan,
 * notifikasi, identitas brand, tanda tangan elektronik, serta asset terproteksi (leis.js, lib.js).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $action = (string)($_GET['action'] ?? 'bootstrap');

    if ($action === 'seed_asset') {
        da_require_auth();
        $file = (string)($_GET['file'] ?? '');
        $map = [
            'leis' => __DIR__ . '/../data/leis.js',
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

    if ($action !== 'bootstrap') {
        da_json(['ok' => false, 'message' => 'Aksi GET tidak dikenal.'], 400);
    }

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
    if ($activeProject === '' && !empty($allProjects)) {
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
    ];
    $brand = new stdClass();
    $signatures = new stdClass();

    foreach ($db->query('SELECT lib_key, data_json FROM library_data')->fetchAll() as $r) {
        $k = (string)$r['lib_key'];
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
    $docsGlobal = [];
    foreach ($db->query("SELECT data_json FROM docs WHERE project_code = '_global' ORDER BY updated_at DESC")->fetchAll() as $r) {
        $d = json_decode((string)$r['data_json'], true);
        if (is_array($d)) {
            $docsGlobal[] = $d;
        }
    }

    $docsProject = [];
    if ($activeProject !== '') {
        $stDoc = $db->prepare('SELECT data_json FROM docs WHERE project_code = ? ORDER BY updated_at DESC');
        $stDoc->execute([$activeProject]);
        foreach ($stDoc->fetchAll() as $r) {
            $d = json_decode((string)$r['data_json'], true);
            if (is_array($d)) {
                $docsProject[] = $d;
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
$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

/* ---------------- Helper aturan dokumen & alur persetujuan ---------------- */

function da_doc_policy(string $docType): array {
    $noWorkflow = ['VND', 'LEAD', 'KRY', 'LGL', 'IZN'];
    if (in_array($docType, $noWorkflow, true)) {
        return ['workflow' => false, 'check' => 'Staff', 'approve' => 'Staff', 'scope' => (in_array($docType, ['LGL', 'IZN'], true) ? 'project' : 'global')];
    }
    $highApproval = ['KTR', 'JDW', 'RPB', 'LM', 'LB', 'OPN', 'CCO', 'BA', 'BTL', 'EOT'];
    if (in_array($docType, $highApproval, true)) {
        return ['workflow' => true, 'check' => 'Head', 'approve' => 'CEO', 'scope' => 'project'];
    }
    if ($docType === 'LPB') {
        return ['workflow' => true, 'check' => 'Head', 'approve' => 'Head', 'scope' => 'project'];
    }
    if (in_array($docType, ['PNR', 'RFI', 'KSB'], true)) {
        return ['workflow' => true, 'check' => 'Team Leader', 'approve' => 'Team Leader', 'scope' => 'project'];
    }
    $scope = in_array($docType, ['PNW'], true) ? 'global' : 'project';
    return ['workflow' => true, 'check' => 'Team Leader', 'approve' => 'Head', 'scope' => $scope];
}

function da_doc_deck(string $docType): string {
    return match ($docType) {
        'VND' => 'D1',
        'LEAD', 'PNW' => 'D2',
        'KTR', 'RAB', 'RAP', 'AHSP', 'DHSP', 'JDW', 'RPB', 'LPB', 'DOK', 'BTL', 'GBR', 'MAR', 'RFI', 'HP', 'EOT' => 'D3',
        'LH', 'ABS', 'LM', 'LB', 'OPN', 'MR', 'LPI', 'NCR', 'CCO', 'BA' => 'D4',
        'PO', 'PNR', 'STK' => 'D5',
        'INV', 'BYR', 'CC', 'BIL', 'KAS' => 'D6',
        'KRY', 'UPH', 'MDR', 'KSB', 'LBR' => 'D7',
        'SRT', 'LGL', 'IZN' => 'D8',
        'PL', 'GRS' => 'D9',
        'ART' => 'D10',
        default => 'D0',
    };
}

function da_user_can_deck(array $u, string $deck, string $docType = ''): bool {
    if (da_tier_level((string)$u['tier']) >= 5) {
        return true;
    }
    $div = trim((string)($u['division'] ?? ''));
    if ($div === '') {
        return true;
    }
    $map = [
        'Desain'       => ['D0', 'D3', 'D10'],
        'Konstruksi'   => ['D0', 'D3', 'D4', 'D5', 'D7', 'D9', 'D10'],
        'Finance'      => ['D0', 'D5', 'D6', 'D10'],
        'HR'           => ['D0', 'D7', 'D10'],
        'Administrasi' => ['D0', 'D1', 'D2', 'D8', 'D10'],
    ];
    $allowed = $map[$div] ?? ['D0', 'D10'];
    if (in_array($deck, $allowed, true)) {
        return true;
    }
    // Finance juga terlibat memeriksa KTR / RAP / RAB
    if (strcasecmp($div, 'Finance') === 0 && in_array($docType, ['KTR', 'RAB', 'RAP'], true)) {
        return true;
    }
    return false;
}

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
    $deckOk = da_user_can_deck($user, da_doc_deck($type), $type);

    return [
        'submit'  => in_array($status, ['draf', 'dikembalikan'], true) && ($isAuthor || $isHead) && $deckOk,
        'check'   => $status === 'diajukan' && $userLv >= $checkLv && (!$isAuthor || $isCEO) && $higher && $deckOk,
        'approve' => ($status === 'diperiksa' || ($status === 'diajukan' && $userLv >= $approveLv))
                     && $userLv >= $approveLv && (!$isAuthor || $isCEO) && $higher && $deckOk,
        'ret'     => in_array($status, ['diajukan', 'diperiksa'], true) && $userLv >= $checkLv && (!$isAuthor || $isCEO) && $deckOk,
        'revise'  => $status === 'disetujui' && ($isAuthor || $isHead) && $deckOk,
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
    $deck = da_doc_deck($type);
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
        if (!da_user_can_deck($u, $deck, $type)) {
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
        'KTR' => 'perencanaan/kontrak/', 'RAB' => 'perencanaan/rab/', 'RAP' => 'perencanaan/rap/',
        'DHSP' => 'perencanaan/dhsp/', 'AHSP' => 'perencanaan/ahsp/', 'JDW' => 'perencanaan/jadwal/',
        'RPB' => 'perencanaan/pengawasan/', 'LPB' => 'perencanaan/pengawasan/', 'DOK' => 'perencanaan/dokumen/',
        'LH' => 'konstruksi/harian/', 'ABS' => 'konstruksi/absensi/', 'LM' => 'konstruksi/mingguan/',
        'LB' => 'konstruksi/bulanan/', 'OPN' => 'konstruksi/opname/', 'MR' => 'konstruksi/material/',
        'LPI' => 'konstruksi/inspeksi/', 'NCR' => 'konstruksi/ncr/', 'CCO' => 'konstruksi/perubahan/',
        'BA' => 'konstruksi/berita-acara/', 'LEAD' => 'crm/', 'PNW' => 'crm/', 'VND' => 'data/',
        'KRY' => 'hr/', 'UPH' => 'hr/', 'PO' => 'pengadaan/', 'PNR' => 'pengadaan/',
        'INV' => 'finance/', 'BYR' => 'finance/', 'CC' => 'finance/', 'SRT' => 'administrasi/',
        'LGL' => 'administrasi/', 'PL' => 'serah-terima/', 'GRS' => 'serah-terima/', 'ART' => 'jurnal/',
        'BTL' => 'perencanaan/btl/', 'GBR' => 'perencanaan/teknik/', 'MAR' => 'perencanaan/teknik/', 'RFI' => 'perencanaan/teknik/',
        'HP' => 'perencanaan/teknik/', 'EOT' => 'perencanaan/teknik/', 'STK' => 'pengadaan/stok/', 'BIL' => 'finance/billing/',
        'KAS' => 'finance/kas-kecil/', 'MDR' => 'hr/mandor/', 'KSB' => 'hr/mandor/', 'LBR' => 'hr/mandor/', 'IZN' => 'administrasi/perizinan/',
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
            $cnt = (int)$db->query('SELECT COUNT(*) FROM projects')->fetchColumn();
            if ($cnt <= 1) {
                throw new RuntimeException('Minimal satu proyek harus ada.', 400);
            }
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
            $db->prepare('REPLACE INTO project_data (project_code, kind, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)')
               ->execute([$projectCode, $kind, json_encode($op['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], 'Ubah data ' . $kind, $projectCode);
            return ['ok' => true, 'project' => $projectCode, 'kind' => $kind];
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
            if (!da_user_has_project($user, $projectCode)) {
                throw new RuntimeException('Anda tidak memiliki akses ke proyek ' . $projectCode . '.', 403);
            }
            $db->prepare('DELETE FROM project_data WHERE project_code = ? AND kind = ?')->execute([$projectCode, $kind]);
            da_audit($db, $user['username'], 'Kembalikan data ' . $kind . ' ke dasar', $projectCode);
            return ['ok' => true, 'project' => $projectCode, 'kind' => $kind];
        }

        case 'save_lib': {
            if ($userLv < 2) {
                throw new RuntimeException('Peran Anda tidak berwenang mengubah pustaka.', 403);
            }
            $libKey = (string)($op['key'] ?? $op['libKey'] ?? $op['name'] ?? '');
            if (!in_array($libKey, ['harga', 'ahsp:PUPR', 'ahsp:DOING', 'ahsp:DKI', 'ahsp:RABSENDIRI'], true) || !array_key_exists('data', $op)) {
                throw new RuntimeException('Kunci pustaka atau data tidak valid.', 400);
            }
            $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
               ->execute([$libKey, json_encode($op['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now]);
            da_audit($db, $user['username'], 'Ubah pustaka ' . $libKey, '');
            return ['ok' => true, 'key' => $libKey];
        }

        case 'reset_lib': {
            if ($userLv < 2) {
                throw new RuntimeException('Peran Anda tidak berwenang mereset pustaka.', 403);
            }
            $libKey = (string)($op['key'] ?? $op['libKey'] ?? $op['name'] ?? '');
            if (!in_array($libKey, ['harga', 'ahsp:PUPR', 'ahsp:DOING', 'ahsp:DKI', 'ahsp:RABSENDIRI'], true)) {
                throw new RuntimeException('Kunci pustaka tidak valid.', 400);
            }
            $db->prepare('DELETE FROM library_data WHERE lib_key = ?')->execute([$libKey]);
            da_audit($db, $user['username'], 'Kembalikan pustaka ' . $libKey, '');
            return ['ok' => true, 'key' => $libKey];
        }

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
                $exDoc = json_decode((string)$existing['data_json'], true) ?: [];
                $isMine = strcasecmp((string)($existing['created_by'] ?? ($exDoc['author'] ?? '')), $user['username']) === 0;
                $isSharedReg = in_array($docType, ['VND', 'LEAD', 'KRY', 'LGL'], true);
                if (in_array($exStatus, ['diajukan', 'diperiksa', 'disetujui'], true) && $userLv < 4) {
                    throw new RuntimeException('Dokumen berstatus ' . $exStatus . ' tidak dapat diubah langsung.', 403);
                }
                if (!$isMine && !$isSharedReg && $userLv < 4) {
                    throw new RuntimeException('Anda tidak berhak menyunting dokumen milik pengguna lain.', 403);
                }
                $doc['author'] = $exDoc['author'] ?? $existing['created_by'] ?? $user['username'];
                $doc['authorName'] = $exDoc['authorName'] ?? $doc['author'];
                $doc['created'] = $exDoc['created'] ?? $existing['created_at'];
                $doc['status'] = in_array((string)($doc['status'] ?? ''), ['draf', 'dikembalikan', 'aktif'], true)
                    ? (string)$doc['status']
                    : $exStatus;
            } else {
                $doc['author'] = $doc['author'] ?? $user['username'];
                $doc['authorName'] = $doc['authorName'] ?? $user['name'];
                $doc['created'] = $doc['created'] ?? $now;
                $doc['status'] = $policy['workflow'] === false ? 'aktif' : (string)($doc['status'] ?? 'draf');
                if (!in_array($doc['status'], ['draf', 'aktif', 'dikembalikan'], true) && $userLv < 4) {
                    $doc['status'] = 'draf';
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
                json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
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
            return ['ok' => true, 'doc' => $doc];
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
            $db->prepare('DELETE FROM docs WHERE id = ?')->execute([$id]);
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
            return ['ok' => true, 'doc' => $doc];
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
    $results = [];
    $db->beginTransaction();
    try {
        foreach ($ops as $idx => $opItem) {
            if (!is_array($opItem)) {
                $results[] = ['id' => $idx, 'ok' => false, 'error' => 'Entri op tidak valid.'];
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
                $results[] = array_merge($res, ['id' => $opId, 'ok' => true]);
            } catch (Throwable $e) {
                $db->exec('ROLLBACK TO SAVEPOINT ' . $sp);
                $db->exec('RELEASE SAVEPOINT ' . $sp);
                $results[] = ['id' => $opId, 'ok' => false, 'error' => $e->getMessage()];
            }
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal memproses batch sinkronisasi: ' . $e->getMessage()], 500);
    }
    da_json(['ok' => true, 'results' => $results]);
}

try {
    $res = da_data_exec_op($db, $user, $in);
    da_json($res);
} catch (RuntimeException $e) {
    $code = $e->getCode();
    $http = ($code >= 400 && $code < 600) ? $code : 400;
    da_json(['ok' => false, 'message' => $e->getMessage()], $http);
} catch (Throwable $e) {
    da_json(['ok' => false, 'message' => 'Terjadi kesalahan server saat menyimpan data.'], 500);
}

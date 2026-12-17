<?php
/**
 * do/ing architecture — Portal klien bertoken (Fase 3)
 *
 * Staf (login + CSRF):
 *   GET  ?action=list&project=KODE          daftar tautan proyek
 *   POST {action:create, project, label, days}       → tautan baru (token acak 192-bit)
 *   POST {action:publish, id, snapshot}               → simpan isi baca-saja (snapshot JSON dari portal)
 *   POST {action:revoke, id}
 *   (snapshot boleh memuat clientName: nama klien untuk sapaan, dari registri klien)
 * Publik (hanya token, tanpa sesi):
 *   GET  ?action=view&t=TOKEN                → snapshot + keputusan klien terbaru
 *   GET  ?action=photo&t=TOKEN&id=FILEID     → foto yang tercantum di snapshot saja
 *   POST {action:decide, t, docId, decision: setuju|tolak, name, note}   → keputusan MAR/CCO (sekali per dokumen)
 * Keamanan: token tidak bisa ditebak, bisa dicabut & kedaluwarsa; rate limit per IP; POST publik wajib JSON
 * dari origin yang sama; foto hanya dari daftar izin snapshot + proyek yang sama; semua keputusan diaudit.
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

$db = da_db();
if (!da_db_is_mysql($db)) {
    $db->exec("
        CREATE TABLE IF NOT EXISTS client_links (
            id TEXT PRIMARY KEY,
            token TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            project_code TEXT NOT NULL,
            label TEXT NOT NULL DEFAULT '',
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0,
            snapshot_json TEXT NOT NULL DEFAULT '',
            snapshot_at TEXT NOT NULL DEFAULT '',
            allow_json TEXT NOT NULL DEFAULT '{}',
            views INTEGER NOT NULL DEFAULT 0,
            last_view_at TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_client_links_proj ON client_links(project_code);
        CREATE TABLE IF NOT EXISTS client_actions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            link_id TEXT NOT NULL,
            doc_id TEXT NOT NULL,
            decision TEXT NOT NULL,
            name TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            ip TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
    ");
}

function cl_link_by_token(PDO $db, string $t): array {
    if (!preg_match('/^[a-f0-9]{48}$/', $t)) {
        da_json(['ok' => false, 'message' => 'Tautan tidak valid.'], 404);
    }
    $st = $db->prepare('SELECT * FROM client_links WHERE token_hash = ? LIMIT 1');
    $st->execute([hash('sha256', $t)]);
    $row = $st->fetch();
    if (!$row || !hash_equals((string)$row['token'], $t)) {
        da_json(['ok' => false, 'message' => 'Tautan tidak ditemukan.'], 404);
    }
    if ((int)$row['revoked'] === 1) {
        da_json(['ok' => false, 'message' => 'Tautan ini sudah dicabut. Hubungi tim proyek untuk tautan baru.'], 410);
    }
    if ((string)$row['expires_at'] < da_now()) {
        da_json(['ok' => false, 'message' => 'Tautan ini sudah kedaluwarsa. Hubungi tim proyek untuk tautan baru.'], 410);
    }
    return $row;
}

function cl_public_guard(PDO $db, string $bucket, int $max): void {
    if (!da_rate_limit($db, 'client:' . $bucket . ':' . da_client_ip(), $max, 600)) {
        da_json(['ok' => false, 'message' => 'Terlalu banyak permintaan. Coba lagi beberapa menit lagi.'], 429);
    }
}

function cl_clean_text(mixed $v, int $max): string {
    $s = is_scalar($v) ? (string)$v : '';
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}

/* snapshot → daftar izin foto & dokumen yang boleh diputuskan */
function cl_allow(PDO $db, string $project, array $snap): array {
    $ids = [];
    foreach (($snap['photos'] ?? []) as $p) {
        if (is_array($p) && isset($p['id'])) $ids[] = (string)$p['id'];
    }
    $docs = [];
    foreach (($snap['approvals'] ?? []) as $a) {
        if (!is_array($a)) continue;
        if (isset($a['id'])) $docs[] = (string)$a['id'];
        foreach (($a['photos'] ?? []) as $p) {
            if (is_array($p) && isset($p['id'])) $ids[] = (string)$p['id'];
        }
    }
    $okPhotos = [];
    if ($ids) {
        $ids = array_values(array_unique(array_slice($ids, 0, 80)));
        $in = implode(',', array_fill(0, count($ids), '?'));
        $st = $db->prepare("SELECT id FROM files WHERE id IN ($in) AND project_code = ? AND mime IN ('image/jpeg','image/png','image/webp')");
        $st->execute(array_merge($ids, [$project]));
        $okPhotos = array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN));
    }
    $okDocs = [];
    if ($docs) {
        $docs = array_values(array_unique(array_slice($docs, 0, 60)));
        $in = implode(',', array_fill(0, count($docs), '?'));
        $st = $db->prepare("SELECT id FROM docs WHERE id IN ($in) AND project_code = ? AND doc_type IN ('MAR','CCO','GBR','BA')");
        $st->execute(array_merge($docs, [$project]));
        $okDocs = array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN));
    }
    return ['photos' => $okPhotos, 'docs' => $okDocs];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

/* ======================= GET ======================= */
if ($method === 'GET') {
    $action = (string)($_GET['action'] ?? '');

    if ($action === 'photo') {
        cl_public_guard($db, 'photo', 600);
        $link = cl_link_by_token($db, (string)($_GET['t'] ?? ''));
        $fid = (string)($_GET['id'] ?? '');
        $allow = json_decode((string)$link['allow_json'], true) ?: [];
        if ($fid === '' || !in_array($fid, $allow['photos'] ?? [], true)) {
            da_json(['ok' => false, 'message' => 'Foto tidak tersedia.'], 404);
        }
        $st = $db->prepare('SELECT * FROM files WHERE id = ? AND project_code = ? LIMIT 1');
        $st->execute([$fid, (string)$link['project_code']]);
        $row = $st->fetch();
        if (!$row) {
            da_json(['ok' => false, 'message' => 'Foto tidak ditemukan.'], 404);
        }
        $rel = ltrim(str_replace('\\', '/', (string)$row['rel_path']), '/');
        if ($row['scope'] === 'public') {
            $root = realpath(__DIR__ . '/../../assets/uploads');
            $cand = realpath(__DIR__ . '/../../' . $rel);
        } else {
            $root = realpath(da_private_upload_dir());
            $cand = realpath(da_private_upload_abs($rel));
        }
        if ($cand === false || $root === false || !str_starts_with($cand, $root . DIRECTORY_SEPARATOR) || !is_file($cand)) {
            da_json(['ok' => false, 'message' => 'Berkas fisik tidak ditemukan.'], 404);
        }
        header('Content-Type: ' . (string)$row['mime']);
        header('Content-Length: ' . (string)filesize($cand));
        header('Content-Disposition: inline');
        header('X-Content-Type-Options: nosniff');
        header('X-Robots-Tag: noindex, nofollow, noarchive');
        header('Cache-Control: private, max-age=86400');
        header('Referrer-Policy: no-referrer');
        readfile($cand);
        exit;
    }

    da_api_headers('application/json; charset=utf-8');
    header('Referrer-Policy: no-referrer');

    if ($action === 'view') {
        cl_public_guard($db, 'view', 120);
        $link = cl_link_by_token($db, (string)($_GET['t'] ?? ''));
        $snap = json_decode((string)$link['snapshot_json'], true);
        if (!is_array($snap)) {
            da_json(['ok' => false, 'message' => 'Halaman proyek sedang disiapkan tim kami. Silakan coba lagi nanti.'], 404);
        }
        // keputusan klien terbaru langsung dari dokumen (bukan dari snapshot)
        $allow = json_decode((string)$link['allow_json'], true) ?: [];
        $okDocs = $allow['docs'] ?? [];
        $out = [];
        foreach (($snap['approvals'] ?? []) as $a) {
            if (!is_array($a) || !in_array((string)($a['id'] ?? ''), $okDocs, true)) continue;
            $st = $db->prepare('SELECT data_json FROM docs WHERE id = ? LIMIT 1');
            $st->execute([(string)$a['id']]);
            $doc = json_decode((string)$st->fetchColumn(), true) ?: [];
            $a['decision'] = $doc['data']['klien'] ?? null;
            $a['photos'] = array_values(array_filter($a['photos'] ?? [], fn($p) => is_array($p) && in_array((string)($p['id'] ?? ''), $allow['photos'] ?? [], true)));
            $out[] = $a;
        }
        $snap['approvals'] = $out;
        $snap['photos'] = array_values(array_filter($snap['photos'] ?? [], fn($p) => is_array($p) && in_array((string)($p['id'] ?? ''), $allow['photos'] ?? [], true)));
        $db->prepare('UPDATE client_links SET views = views + 1, last_view_at = ? WHERE id = ?')->execute([da_now(), $link['id']]);
        da_json(['ok' => true, 'snapshot' => $snap, 'updated' => $link['snapshot_at'], 'expires' => $link['expires_at']]);
    }

    if ($action === 'list') {
        $user = da_require_auth();
        $project = (string)($_GET['project'] ?? '');
        if (!da_user_has_project($user, $project)) {
            da_json(['ok' => false, 'message' => 'Anda tidak memiliki akses ke proyek ini.'], 403);
        }
        $lv = da_tier_level((string)$user['tier']);
        $st = $db->prepare('SELECT id, token, label, created_by, created_at, expires_at, revoked, snapshot_at, views, last_view_at FROM client_links WHERE project_code = ? ORDER BY created_at DESC LIMIT 50');
        $st->execute([$project]);
        $items = array_map(function ($r) use ($lv) {
            $r['revoked'] = (int)$r['revoked'] === 1;
            $r['views'] = (int)$r['views'];
            if ($lv < 3 || $r['revoked']) $r['token'] = '';   // token hanya untuk Team Leader ke atas
            return $r;
        }, $st->fetchAll());
        da_json(['ok' => true, 'items' => $items]);
    }
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

if ($method !== 'POST') {
    da_api_headers();
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

/* ======================= POST ======================= */
da_api_headers('application/json; charset=utf-8');
header('Referrer-Policy: no-referrer');
if (stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== 0) {
    da_json(['ok' => false, 'message' => 'Format permintaan tidak didukung.'], 415);
}
$in = da_read_json(1048576);
$action = (string)($in['action'] ?? '');

if ($action === 'decide') {
    // origin yang sama (cegah CSRF lintas situs pada endpoint publik)
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== preg_replace('/:\d+$/', '', $host)) {
        da_json(['ok' => false, 'message' => 'Asal permintaan tidak diizinkan.'], 403);
    }
    cl_public_guard($db, 'decide', 20);
    $link = cl_link_by_token($db, (string)($in['t'] ?? ''));
    $docId = (string)($in['docId'] ?? '');
    $decision = (string)($in['decision'] ?? '');
    $name = cl_clean_text($in['name'] ?? '', 80);
    $note = cl_clean_text($in['note'] ?? '', 600);
    $allow = json_decode((string)$link['allow_json'], true) ?: [];
    if (!in_array($docId, $allow['docs'] ?? [], true)) {
        da_json(['ok' => false, 'message' => 'Dokumen tidak tersedia untuk tautan ini.'], 404);
    }
    if (!in_array($decision, ['setuju', 'tolak'], true) || mb_strlen($name) < 2) {
        da_json(['ok' => false, 'message' => 'Isi nama Anda dan pilih setuju atau tolak.'], 400);
    }
    if ($decision === 'tolak' && $note === '') {
        da_json(['ok' => false, 'message' => 'Mohon tuliskan alasan penolakan.'], 400);
    }
    da_tx_begin($db);
    try {
        $st = $db->prepare('SELECT * FROM docs WHERE id = ? AND project_code = ? LIMIT 1' . da_sql_for_update($db));
        $st->execute([$docId, (string)$link['project_code']]);
        $row = $st->fetch();
        if (!$row) {
            throw new RuntimeException('Dokumen tidak ditemukan.', 404);
        }
        $doc = json_decode((string)$row['data_json'], true) ?: [];
        if (!empty($doc['data']['klien'])) {
            throw new RuntimeException('Keputusan untuk dokumen ini sudah tercatat.', 409);
        }
        $now = da_now();
        $doc['data']['klien'] = ['status' => $decision, 'nama' => $name, 'catatan' => $note, 'at' => $now, 'via' => 'portal klien'];
        $doc['history'] = $doc['history'] ?? [];
        $doc['history'][] = ['t' => $now, 'by' => 'klien: ' . $name, 'action' => $decision === 'setuju' ? 'Disetujui klien' : 'Ditolak klien', 'note' => $note];
        $doc['updated'] = $now;
        $db->prepare('UPDATE docs SET data_json = ?, updated_by = ?, updated_at = ? WHERE id = ?')
            ->execute([json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 'klien', $now, $docId]);
        $db->prepare('INSERT INTO client_actions (link_id, doc_id, decision, name, note, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$link['id'], $docId, $decision, $name, $note, da_client_ip(), $now]);
        $targets = array_unique(array_filter([(string)$link['created_by'], (string)($doc['author'] ?? '')]));
        $docType = (string)($doc['type'] ?? '');
        $page = match ($docType) {
            'MAR', 'GBR' => 'perencanaan/teknik/',
            'BA' => 'konstruksi/berita-acara/',
            default => 'konstruksi/perubahan/',
        };
        foreach ($targets as $to) {
            $db->prepare('INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute(['n-' . bin2hex(random_bytes(8)), $to, ($doc['no'] ?? $docId) . ' ' . ($decision === 'setuju' ? 'disetujui' : 'ditolak') . ' klien (' . $name . ')', $note,
                    $page . '#' . ($doc['type'] ?? '') . ':' . $docId, '[]',
                    json_encode(['from' => 'klien', 'fromName' => $name, 'type' => 'klien', 'docId' => $docId, 'docType' => $doc['type'] ?? '', 'project' => $link['project_code']], JSON_UNESCAPED_UNICODE) ?: '{}', $now]);
        }
        da_tx_commit($db);
    } catch (Throwable $e) {
        da_tx_rollback($db);
        $code = (int)$e->getCode();
        da_json(['ok' => false, 'message' => $e instanceof RuntimeException ? $e->getMessage() : 'Gagal menyimpan keputusan.'], $code >= 400 && $code < 600 ? $code : 500);
    }
    da_audit($db, 'klien:' . $name, 'client_decide', $docId, ['decision' => $decision, 'link' => $link['id']]);
    da_json(['ok' => true, 'decision' => $doc['data']['klien']]);
}

/* ---------- aksi staf ---------- */
$user = da_require_auth();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
if (da_tier_level((string)$user['tier']) < 3 && !da_user_custom_authority($user, 'client_portal')) {
    da_json(['ok' => false, 'message' => 'Hanya Team Leader ke atas atau peran berwewenang Portal Klien yang dapat mengelola tautan klien.'], 403);
}
$loadOwn = function (string $id) use ($db, $user): array {
    $st = $db->prepare('SELECT * FROM client_links WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row || !da_user_has_project($user, (string)$row['project_code'])) {
        da_json(['ok' => false, 'message' => 'Tautan tidak ditemukan.'], 404);
    }
    return $row;
};

switch ($action) {
    case 'create': {
        $project = (string)($in['project'] ?? '');
        if (!preg_match('/^[A-Z0-9_-]{2,32}$/', $project) || !da_user_has_project($user, $project)) {
            da_json(['ok' => false, 'message' => 'Proyek tidak valid.'], 403);
        }
        $days = max(1, min(365, (int)($in['days'] ?? 90)));
        $token = bin2hex(random_bytes(24));
        $id = 'cl-' . bin2hex(random_bytes(6));
        $now = da_now();
        $exp = gmdate('Y-m-d\TH:i:s.000\Z', time() + $days * 86400);
        $db->prepare('INSERT INTO client_links (id, token, token_hash, project_code, label, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $token, hash('sha256', $token), $project, cl_clean_text($in['label'] ?? '', 80), $user['username'], $now, $exp]);
        da_audit($db, $user['username'], 'client_link_create', $id, ['project' => $project, 'days' => $days]);
        da_json(['ok' => true, 'item' => ['id' => $id, 'token' => $token, 'expires_at' => $exp]]);
    }
    case 'publish': {
        $row = $loadOwn((string)($in['id'] ?? ''));
        if ((int)$row['revoked'] === 1) {
            da_json(['ok' => false, 'message' => 'Tautan sudah dicabut.'], 410);
        }
        $snap = $in['snapshot'] ?? null;
        if (!is_array($snap)) {
            da_json(['ok' => false, 'message' => 'Isi snapshot tidak valid.'], 400);
        }
        // sapaan di portal publik: hanya nama klien (tanpa data pribadi lain)
        if (isset($snap['clientName'])) $snap['clientName'] = cl_clean_text($snap['clientName'], 80);
        $json = json_encode($snap, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > 524288) {
            da_json(['ok' => false, 'message' => 'Isi snapshot terlalu besar (maks. 512 KB).'], 413);
        }
        $allow = cl_allow($db, (string)$row['project_code'], $snap);
        $db->prepare('UPDATE client_links SET snapshot_json = ?, snapshot_at = ?, allow_json = ? WHERE id = ?')
            ->execute([$json, da_now(), json_encode($allow) ?: '{}', $row['id']]);
        da_audit($db, $user['username'], 'client_link_publish', (string)$row['id'], ['photos' => count($allow['photos']), 'docs' => count($allow['docs'])]);
        da_json(['ok' => true, 'photos' => count($allow['photos']), 'docs' => count($allow['docs'])]);
    }
    case 'revoke': {
        $row = $loadOwn((string)($in['id'] ?? ''));
        $db->prepare('UPDATE client_links SET revoked = 1 WHERE id = ?')->execute([$row['id']]);
        da_audit($db, $user['username'], 'client_link_revoke', (string)$row['id']);
        da_json(['ok' => true]);
    }
    default:
        da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

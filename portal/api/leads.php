<?php
/**
 * do/ing architecture — Portal Leads & CRM Sync API
 * Menampilkan daftar lead dari SQLite dan memperbarui status lead + dokumen LEAD di CRM (D2).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

da_api_headers('application/json; charset=utf-8');
$db = da_db();
$user = da_require_auth();

$userLv = da_tier_level((string)$user['tier']);
$isAdminDiv = strcasecmp(trim((string)($user['division'] ?? '')), 'Administrasi') === 0;
$hasDiv = trim((string)($user['division'] ?? '')) !== '';
if (!($userLv >= 5 || ($userLv === 4 && $hasDiv)) && !($userLv >= 2 && $isAdminDiv)) {
    da_json(['ok' => false, 'message' => 'Hanya CEO, Head, atau divisi Administrasi yang dapat mengakses data leads.'], 403);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $status = trim((string)($_GET['status'] ?? ''));
    if ($status !== '') {
        $st = $db->prepare('SELECT * FROM leads WHERE status = ? ORDER BY created_at DESC');
        $st->execute([$status]);
    } else {
        $st = $db->query('SELECT * FROM leads ORDER BY created_at DESC');
    }
    $leads = $st->fetchAll();
    da_json([
        'ok'    => true,
        'leads' => $leads,
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

$id = trim((string)($in['id'] ?? ''));
$docIdInput = trim((string)($in['doc_id'] ?? $in['docId'] ?? ''));
$status = trim((string)($in['status'] ?? ''));
$allowedStatuses = ['Baru', 'Prospek', 'Dihubungi', 'Survei', 'Penawaran', 'Negosiasi', 'Menang', 'Kalah', 'Arsip'];

if (($id === '' && $docIdInput === '') || !in_array($status, $allowedStatuses, true)) {
    da_json(['ok' => false, 'message' => 'ID lead atau status baru tidak valid.'], 400);
}

if ($id !== '') {
    $st = $db->prepare('SELECT * FROM leads WHERE id = ? LIMIT 1');
    $st->execute([$id]);
} else {
    $st = $db->prepare('SELECT * FROM leads WHERE doc_id = ? LIMIT 1');
    $st->execute([$docIdInput]);
}
$lead = $st->fetch();
if (!$lead) {
    da_json(['ok' => false, 'message' => 'Lead tidak ditemukan.'], 404);
}

$now = da_now();
$db->beginTransaction();
try {
    $db->prepare('UPDATE leads SET status = ? WHERE id = ?')->execute([$status, $lead['id']]);

    $docId = (string)($lead['doc_id'] ?? '');
    if ($docId !== '') {
        $stDoc = $db->prepare('SELECT * FROM docs WHERE id = ? LIMIT 1');
        $stDoc->execute([$docId]);
        $docRow = $stDoc->fetch();
        if ($docRow) {
            $doc = json_decode((string)$docRow['data_json'], true);
            if (is_array($doc)) {
                $tahapMap = [
                    'Baru'      => 'Prospek',
                    'Dihubungi' => 'Prospek',
                    'Prospek'   => 'Prospek',
                    'Survei'    => 'Survei',
                    'Penawaran' => 'Penawaran',
                    'Negosiasi' => 'Negosiasi',
                    'Menang'    => 'Menang',
                    'Kalah'     => 'Kalah',
                    'Arsip'     => 'Kalah',
                ];
                $tahap = $tahapMap[$status] ?? 'Prospek';
                if (!is_array($doc['data'] ?? null)) {
                    $doc['data'] = [];
                }
                $doc['data']['tahap'] = $tahap;
                $doc['updated'] = $now;
                if (!is_array($doc['history'] ?? null)) {
                    $doc['history'] = [];
                }
                $doc['history'][] = [
                    't'      => $now,
                    'by'     => $user['username'],
                    'action' => 'Status lead → ' . $status,
                    'note'   => trim((string)($in['note'] ?? '')),
                ];

                $db->prepare('UPDATE docs SET data_json = ?, updated_by = ?, updated_at = ? WHERE id = ?')
                   ->execute([json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['username'], $now, $docId]);
            }
        }
    }

    $db->commit();
} catch (Throwable $e) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }
    da_json(['ok' => false, 'message' => 'Gagal memperbarui status lead.'], 500);
}

$st->execute([$lead['id']]);
$updatedLead = $st->fetch();
da_audit($db, $user['username'], 'Ubah status lead', (string)$lead['id'], ['status' => $status]);

da_json([
    'ok'      => true,
    'lead'    => $updatedLead,
    'message' => 'Status lead diperbarui ke ' . $status . '.',
]);

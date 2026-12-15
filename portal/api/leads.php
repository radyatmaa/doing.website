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
if (!($userLv >= 5 || ($userLv === 4 && $hasDiv) || da_user_custom_authority($user, 'crm_leads')) && !($userLv >= 2 && $isAdminDiv)) {
    da_json(['ok' => false, 'message' => 'Hanya CEO, Head, divisi Administrasi, atau peran berwewenang CRM yang dapat mengakses data leads.'], 403);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

const DA_LEAD_RETENTION_DAYS = 7;

/**
 * Hapus permanen lead yang telah ditandai dihapus lebih dari 7 hari lalu.
 */
function da_leads_purge_expired(PDO $db): int {
    $cutoff = gmdate('Y-m-d\TH:i:s\Z', time() - DA_LEAD_RETENTION_DAYS * 86400);
    $st = $db->prepare("DELETE FROM leads WHERE deleted_at != '' AND deleted_at <= ?");
    $st->execute([$cutoff]);
    return $st->rowCount();
}

/**
 * Tambahkan metadata sisa hari retensi (daysLeft: 1..7) untuk lead yang berstatus dihapus.
 */
function da_lead_enrich(array $row): array {
    $delAt = trim((string)($row['deleted_at'] ?? ''));
    if ($delAt !== '') {
        $ts = strtotime($delAt);
        if ($ts !== false) {
            $remSec = ($ts + DA_LEAD_RETENTION_DAYS * 86400) - time();
            $row['daysLeft'] = max(1, (int)ceil($remSec / 86400));
            $row['expiresAt'] = gmdate('Y-m-d\TH:i:s\Z', $ts + DA_LEAD_RETENTION_DAYS * 86400);
        } else {
            $row['daysLeft'] = DA_LEAD_RETENTION_DAYS;
            $row['expiresAt'] = '';
        }
    } else {
        $row['daysLeft'] = null;
        $row['expiresAt'] = '';
    }
    return $row;
}

da_leads_purge_expired($db);

if ($method === 'GET') {
    $status = trim((string)($_GET['status'] ?? ''));
    if ($status !== '') {
        $st = $db->prepare('SELECT * FROM leads WHERE status = ? ORDER BY created_at DESC');
        $st->execute([$status]);
    } else {
        $st = $db->query('SELECT * FROM leads ORDER BY created_at DESC');
    }
    $leads = array_map('da_lead_enrich', $st->fetchAll());
    da_json([
        'ok'            => true,
        'leads'         => $leads,
        'retentionDays' => DA_LEAD_RETENTION_DAYS,
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

$action = strtolower(trim((string)($in['action'] ?? 'mark_status')));
$id = trim((string)($in['id'] ?? ''));
$docIdInput = trim((string)($in['doc_id'] ?? $in['docId'] ?? ''));

if ($id === '' && $docIdInput === '') {
    da_json(['ok' => false, 'message' => 'ID lead wajib diisi.'], 400);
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

/* --- Aksi: Hapus lead (soft-delete 7 hari di Lead Website Masuk + hapus dari CRM docs) --- */
if ($action === 'delete') {
    $db->beginTransaction();
    try {
        $db->prepare("UPDATE leads SET deleted_at = ?, status = 'Dihapus' WHERE id = ?")
           ->execute([$now, $lead['id']]);
        $docId = trim((string)($lead['doc_id'] ?? ''));
        if ($docId !== '') {
            $db->prepare("DELETE FROM docs WHERE id = ? AND doc_type = 'LEAD'")->execute([$docId]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal menghapus lead.'], 500);
    }
    $stReload = $db->prepare('SELECT * FROM leads WHERE id = ? LIMIT 1');
    $stReload->execute([$lead['id']]);
    $updatedLead = da_lead_enrich($stReload->fetch() ?: $lead);
    da_audit($db, $user['username'], 'Hapus lead (retensi 7 hari)', (string)$lead['id']);
    da_json([
        'ok'      => true,
        'lead'    => $updatedLead,
        'message' => 'Lead dihapus dari CRM dan tetap tercatat di Lead Website Masuk selama 7 hari.',
    ]);
}

/* --- Aksi: Pulihkan lead yang sedang dalam masa retensi 7 hari --- */
if ($action === 'restore') {
    $db->prepare("UPDATE leads SET deleted_at = '', status = 'Baru' WHERE id = ?")
       ->execute([$lead['id']]);
    $stReload = $db->prepare('SELECT * FROM leads WHERE id = ? LIMIT 1');
    $stReload->execute([$lead['id']]);
    $updatedLead = da_lead_enrich($stReload->fetch() ?: $lead);
    da_audit($db, $user['username'], 'Pulihkan lead', (string)$lead['id']);
    da_json([
        'ok'      => true,
        'lead'    => $updatedLead,
        'message' => 'Lead dipulihkan ke status Baru.',
    ]);
}

/* --- Aksi default: Perbarui status lead --- */
$rawStatus = trim((string)($in['status'] ?? ''));
$statusNormMap = [
    'baru'           => 'Baru',
    'prospek'        => 'Prospek',
    'masuk_pipeline' => 'Prospek',
    'dihubungi'      => 'Dihubungi',
    'survei'         => 'Survei',
    'penawaran'      => 'Penawaran',
    'negosiasi'      => 'Negosiasi',
    'menang'         => 'Menang',
    'kalah'          => 'Kalah',
    'ditolak'        => 'Kalah',
    'arsip'          => 'Arsip',
];
$status = $statusNormMap[strtolower($rawStatus)] ?? '';

if ($status === '') {
    da_json(['ok' => false, 'message' => 'Status baru tidak valid.'], 400);
}

$db->beginTransaction();
try {
    $db->prepare("UPDATE leads SET status = ?, deleted_at = '' WHERE id = ?")->execute([$status, $lead['id']]);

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

$stReload = $db->prepare('SELECT * FROM leads WHERE id = ? LIMIT 1');
$stReload->execute([$lead['id']]);
$updatedLead = da_lead_enrich($stReload->fetch() ?: $lead);
da_audit($db, $user['username'], 'Ubah status lead', (string)$lead['id'], ['status' => $status]);

da_json([
    'ok'      => true,
    'lead'    => $updatedLead,
    'message' => 'Status lead diperbarui ke ' . $status . '.',
]);

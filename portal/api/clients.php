<?php
/**
 * do/ing architecture — Registri Klien (tingkat perusahaan)
 * Akses: Team Leader ke atas (server-side). Data sensitif (NIK/KTP, NPWP, HP) — NIK disamarkan di daftar,
 * penuh hanya lewat action=get (diaudit).
 *
 *   GET  ?action=list[&project=KODE]      daftar (NIK/NPWP tersamar) + ringkasan portal klien per proyek
 *   GET  ?action=get&id=ID                 satu klien lengkap (audit client_view_pii)
 *   GET  ?action=by_project&project=KODE   {id,nama,hp,email} klien yang tertaut ke proyek
 *   GET  ?action=find&by=nik|npwp|hp&q=…    cari SAMA-PERSIS lewat indeks buta HMAC (kolom terenkripsi; tanpa pencarian sebagian)
 *   POST {action:save, csrf, client:{...}} tambah/ubah (client.id kosong = baru)
 *   POST {action:link, csrf, clientId, project, linked} tautkan/lepas satu proyek (sumber kebenaran = projects_json)
 *   POST {action:delete, csrf, id}         hapus (Head/CEO)
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/seccrypt.php';
set_exception_handler(function (Throwable $e): void {
    error_log('clients.php: ' . $e->getMessage());
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); }
    echo json_encode(['ok' => false, 'message' => 'Terjadi kesalahan server. Coba lagi.']);
});

da_api_headers('application/json; charset=utf-8');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

$user = da_require_auth();
$db = da_db();
$level = da_tier_level((string)$user['tier']);
if ($level < 3 && !da_user_custom_authority($user, 'client_portal') && !da_user_custom_authority($user, 'crm_leads')) {
    da_json(['ok' => false, 'message' => 'Data klien hanya untuk Team Leader, Head, CEO, atau peran berwewenang Portal Klien.'], 403);
}
$actor = (string)$user['username'];

$db->exec("
    CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        jenis TEXT NOT NULL DEFAULT 'Orang pribadi',
        nama TEXT NOT NULL,
        nik TEXT NOT NULL DEFAULT '',
        npwp TEXT NOT NULL DEFAULT '',
        perusahaan TEXT NOT NULL DEFAULT '',
        jabatan TEXT NOT NULL DEFAULT '',
        hp TEXT NOT NULL DEFAULT '',
        hp2 TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        alamat TEXT NOT NULL DEFAULT '',
        alamat_proyek TEXT NOT NULL DEFAULT '',
        catatan TEXT NOT NULL DEFAULT '',
        projects_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT '',
        updated_by TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_clients_nama ON clients(nama);
");
// kolom lead_id (asal dari CRM) ditambahkan bila tabel lama belum punya
$hasLead = false;
foreach ($db->query('PRAGMA table_info(clients)')->fetchAll() as $col) {
    if (($col['name'] ?? '') === 'lead_id') { $hasLead = true; break; }
}
if (!$hasLead) {
    try { $db->exec("ALTER TABLE clients ADD COLUMN lead_id TEXT NOT NULL DEFAULT ''"); }
    catch (Throwable $e) { if (stripos($e->getMessage(), 'duplicate column') === false) throw $e; }   // balapan antar-permintaan
}

// kolom indeks buta + migrasi enkripsi sekali jalan untuk data klien lama (idempoten)
sec_ensure_client_columns($db);
sec_migrate_clients($db);

function cr_text(mixed $v, int $max): string {
    $s = is_scalar($v) ? (string)$v : '';
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}

function cr_phone(string $raw): string {
    $d = preg_replace('/\D+/', '', $raw) ?? '';
    if ($d === '') return '';
    if (str_starts_with($d, '00')) $d = substr($d, 2);
    if (str_starts_with($d, '0')) $d = '62' . substr($d, 1);
    elseif (str_starts_with($d, '8')) $d = '62' . $d;
    return $d;
}

function cr_mask(string $v): string {
    $n = strlen($v);
    if ($n === 0) return '';
    if ($n <= 4) return str_repeat('*', $n);
    return str_repeat('*', $n - 4) . substr($v, -4);
}

function cr_projects(array $row): array {
    $p = json_decode((string)$row['projects_json'], true);
    return is_array($p) ? array_values(array_filter(array_map('strval', $p), fn($x) => $x !== '')) : [];
}

/* Team Leader: hanya klien tertaut ke proyek yang bisa diakses atau dibuat sendiri. Head/CEO: semua. */
function cr_can_access(array $user, array $row): bool {
    if (da_tier_level((string)$user['tier']) >= 4) return true;
    if ((string)$row['created_by'] === (string)$user['username']) return true;
    foreach (cr_projects($row) as $code) {
        if (da_user_has_project($user, $code)) return true;
    }
    return false;
}

/** Baris klien dengan kolom terenkripsi didekripsi (nilai lama tanpa awalan dibaca apa adanya). */
function cr_dec_row(array $row): array {
    foreach (SEC_CLIENT_FIELDS as $c) {
        if (array_key_exists($c, $row)) {
            $row[$c] = sec_client_dec($row[$c], $c);
        }
    }
    return $row;
}

function cr_public(array $row, bool $full): array {
    $row = cr_dec_row($row);
    $o = [
        'id' => (string)$row['id'],
        'jenis' => (string)$row['jenis'],
        'nama' => (string)$row['nama'],
        'perusahaan' => (string)$row['perusahaan'],
        'jabatan' => (string)$row['jabatan'],
        'hp' => (string)$row['hp'],
        'hp2' => (string)$row['hp2'],
        'email' => (string)$row['email'],
        'alamat' => (string)$row['alamat'],
        'alamatProyek' => (string)$row['alamat_proyek'],
        'catatan' => (string)$row['catatan'],
        'projects' => cr_projects($row),
        'leadId' => (string)($row['lead_id'] ?? ''),
        'createdBy' => (string)$row['created_by'],
        'createdAt' => (string)$row['created_at'],
        'updatedBy' => (string)$row['updated_by'],
        'updatedAt' => (string)$row['updated_at'],
    ];
    if ($full) {
        $o['nik'] = (string)$row['nik'];
        $o['npwp'] = (string)$row['npwp'];
    } else {
        $o['nik'] = cr_mask((string)$row['nik']);
        $o['npwp'] = cr_mask((string)$row['npwp']);
        $o['masked'] = true;
    }
    return $o;
}

/* Ringkasan tautan portal klien per proyek dari tabel client_links (tabel bisa belum ada → kosong). */
function cr_portal_map(PDO $db, array $codes): array {
    $codes = array_values(array_unique(array_filter($codes, fn($c) => $c !== '')));
    if (!$codes) return [];
    try {
        $has = $db->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='client_links'")->fetchColumn();
        if (!$has) return [];
        $in = implode(',', array_fill(0, count($codes), '?'));
        $st = $db->prepare("SELECT project_code, revoked, expires_at, last_view_at FROM client_links WHERE project_code IN ($in)");
        $st->execute($codes);
        $now = da_now();
        $out = [];
        foreach ($st->fetchAll() as $r) {
            $k = (string)$r['project_code'];
            $o = $out[$k] ?? ['active' => 0, 'total' => 0, 'expires' => '', 'lastView' => ''];
            $o['total']++;
            if ((int)$r['revoked'] !== 1 && (string)$r['expires_at'] >= $now) {
                $o['active']++;
                if ((string)$r['expires_at'] > $o['expires']) $o['expires'] = (string)$r['expires_at'];
            }
            if ((string)$r['last_view_at'] > $o['lastView']) $o['lastView'] = (string)$r['last_view_at'];
            $out[$k] = $o;
        }
        return $out;
    } catch (Throwable $e) {
        return [];
    }
}

function cr_fetch(PDO $db, string $id): ?array {
    $st = $db->prepare('SELECT * FROM clients WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $r = $st->fetch();
    return $r ?: null;
}

function cr_visible(PDO $db, array $user): array {
    $rows = $db->query('SELECT * FROM clients ORDER BY nama COLLATE NOCASE')->fetchAll();
    return array_values(array_filter($rows, fn($r) => cr_can_access($user, $r)));
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $action = (string)($_GET['action'] ?? 'list');

    if ($action === 'list') {
        $proj = cr_text($_GET['project'] ?? '', 60);
        $items = [];
        $all = [];
        foreach (cr_visible($db, $user) as $r) {
            if ($proj !== '' && !in_array($proj, cr_projects($r), true)) continue;
            $items[] = cr_public($r, false);
            $all = array_merge($all, cr_projects($r));
        }
        $pm = cr_portal_map($db, $all);
        foreach ($items as &$it) {
            $vis = array_values(array_filter($it['projects'], fn($c) => da_user_has_project($user, $c)));
            $it['portal'] = (object)array_intersect_key($pm, array_flip($vis));
        }
        unset($it);
        da_json(['ok' => true, 'items' => $items, 'canDelete' => $level >= 4]);
    }

    if ($action === 'by_project') {
        $proj = cr_text($_GET['project'] ?? '', 60);
        if ($proj === '' || !da_user_has_project($user, $proj)) {
            da_json(['ok' => false, 'message' => 'Proyek tidak dapat diakses.'], 403);
        }
        $items = [];
        $pm = cr_portal_map($db, [$proj]);
        foreach (cr_visible($db, $user) as $r) {
            if (!in_array($proj, cr_projects($r), true)) continue;
            $items[] = ['id' => (string)$r['id'], 'nama' => (string)$r['nama'], 'jenis' => (string)$r['jenis'], 'hp' => sec_client_dec($r['hp'], 'hp'), 'email' => (string)$r['email'],
                'portal' => isset($pm[$proj]) ? $pm[$proj] : ['active' => 0, 'total' => 0, 'expires' => '', 'lastView' => '']];
        }
        da_json(['ok' => true, 'items' => $items]);
    }

    if ($action === 'get') {
        $row = cr_fetch($db, cr_text($_GET['id'] ?? '', 40));
        if (!$row || !cr_can_access($user, $row)) {
            da_json(['ok' => false, 'message' => 'Klien tidak ditemukan atau tidak dapat diakses.'], $row ? 403 : 404);
        }
        if (!da_rate_limit($db, 'client_get:' . $actor, 40, 600)) {
            da_json(['ok' => false, 'message' => 'Terlalu banyak permintaan data pribadi. Coba lagi dalam beberapa menit.'], 429);
        }
        da_audit($db, $actor, 'client_view_pii', (string)$row['id'], []);
        da_json(['ok' => true, 'item' => cr_public($row, true)]);
    }

    if ($action === 'find') {
        $by = (string)($_GET['by'] ?? '');
        $col = ['nik' => 'nik_idx', 'npwp' => 'npwp_idx', 'hp' => 'hp_idx'][$by] ?? '';
        $q = cr_text($_GET['q'] ?? '', 40);
        if ($col === '' || $q === '') da_json(['ok' => false, 'message' => 'Parameter pencarian tidak valid.'], 400);
        if ($by === 'hp') $q = cr_phone($q);
        $h = sec_blind($q);
        $items = [];
        if ($h !== '') {
            $st = $db->prepare("SELECT * FROM clients WHERE $col = ?");
            $st->execute([$h]);
            foreach ($st->fetchAll() as $r) {
                if (cr_can_access($user, $r)) $items[] = cr_public($r, false);
            }
        }
        da_json(['ok' => true, 'items' => $items]);
    }

    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

if (stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== 0) {
    da_json(['ok' => false, 'message' => 'Format permintaan tidak didukung.'], 415);
}
$in = da_read_json(262144);
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);
$action = (string)($in['action'] ?? '');

if ($action === 'save') {
    $c = is_array($in['client'] ?? null) ? $in['client'] : [];
    $id = cr_text($c['id'] ?? '', 40);
    $existing = null;
    if ($id !== '') {
        $existing = cr_fetch($db, $id);
        if (!$existing) da_json(['ok' => false, 'message' => 'Klien tidak ditemukan.'], 404);
        if (!cr_can_access($user, $existing)) da_json(['ok' => false, 'message' => 'Anda tidak berhak mengubah klien ini.'], 403);
    }
    $jenis = cr_text($c['jenis'] ?? 'Orang pribadi', 20);
    if (!in_array($jenis, ['Orang pribadi', 'Badan usaha'], true)) {
        da_json(['ok' => false, 'message' => 'Jenis klien tidak valid.'], 400);
    }
    $nama = cr_text($c['nama'] ?? '', 120);
    if ($nama === '') da_json(['ok' => false, 'message' => 'Nama klien wajib diisi.'], 400);

    $nik = preg_replace('/[\s.\-]+/', '', cr_text($c['nik'] ?? '', 30)) ?? '';
    if ($nik !== '' && !preg_match('/^\d{16}$/', $nik)) {
        da_json(['ok' => false, 'message' => 'NIK (KTP) harus tepat 16 digit angka.'], 400);
    }
    $npwp = cr_text($c['npwp'] ?? '', 30);
    if ($npwp !== '' && !preg_match('/^[0-9.\-\s]{15,25}$/', $npwp)) {
        da_json(['ok' => false, 'message' => 'Format NPWP tidak valid (15-16 digit).'], 400);
    }
    $hp = cr_phone(cr_text($c['hp'] ?? '', 30));
    $hp2 = cr_phone(cr_text($c['hp2'] ?? '', 30));
    foreach ([$hp, $hp2] as $p) {
        if ($p !== '' && !preg_match('/^\d{8,15}$/', $p)) {
            da_json(['ok' => false, 'message' => 'Nomor telepon harus 8-15 digit.'], 400);
        }
    }
    $email = cr_text($c['email'] ?? '', 120);
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        da_json(['ok' => false, 'message' => 'Format email tidak valid.'], 400);
    }
    $codes = [];
    foreach ((is_array($c['projects'] ?? null) ? $c['projects'] : []) as $code) {
        $code = cr_text($code, 60);
        if ($code === '' || $code === '_global' || in_array($code, $codes, true)) continue;
        $codes[] = $code;
    }
    if (count($codes) > 50) da_json(['ok' => false, 'message' => 'Terlalu banyak proyek tertaut.'], 400);
    $old = $existing ? cr_projects($existing) : [];
    foreach ($codes as $code) {
        // kode baru wajib dapat diakses pengguna; tautan lama yang sudah ada dibiarkan
        if (!in_array($code, $old, true) && !da_user_has_project($user, $code)) {
            da_json(['ok' => false, 'message' => 'Anda tidak punya akses ke proyek ' . $code . '.'], 403);
        }
    }
    // Team Leader tidak boleh melepas tautan proyek yang tidak dapat diaksesnya
    foreach ($old as $code) {
        if (!in_array($code, $codes, true) && !da_user_has_project($user, $code)) $codes[] = $code;
    }
    if ($level < 4 && !$existing && !$codes) {
        da_json(['ok' => false, 'message' => 'Pilih minimal satu proyek untuk klien baru.'], 400);
    }

    // asal dari CRM: hanya diisi saat klien dibuat dari lead (atau melengkapi yang kosong)
    $leadId = cr_text($c['leadId'] ?? '', 64);
    if ($leadId !== '' && !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $leadId)) {
        da_json(['ok' => false, 'message' => 'ID lead tidak valid.'], 400);
    }
    if ($existing && (string)($existing['lead_id'] ?? '') !== '') $leadId = (string)$existing['lead_id'];

    $now = da_now();
    $alamat = cr_text($c['alamat'] ?? '', 400);
    $alamatProyek = cr_text($c['alamatProyek'] ?? $c['alamat_proyek'] ?? '', 400);
    $nikIdx = sec_blind($nik);
    $npwpIdx = sec_blind($npwp);
    $hpIdx = sec_blind($hp);
    // NIK/NPWP/HP/alamat disimpan terenkripsi; kolom *_idx = indeks buta HMAC untuk pencarian sama-persis
    $vals = [
        $jenis, $nama, sec_client_enc($nik, 'nik'), sec_client_enc($npwp, 'npwp'),
        cr_text($c['perusahaan'] ?? '', 120), cr_text($c['jabatan'] ?? '', 80),
        sec_client_enc($hp, 'hp'), sec_client_enc($hp2, 'hp2'), $email,
        sec_client_enc($alamat, 'alamat'), sec_client_enc($alamatProyek, 'alamat_proyek'),
        cr_text($c['catatan'] ?? '', 1500),
        json_encode($codes, JSON_UNESCAPED_UNICODE),
    ];
    $idx = [$nikIdx, $npwpIdx, $hpIdx];
    // klien lain dengan NIK/NPWP/HP yang sama (peringatan, tidak memblokir)
    $dups = [];
    foreach ([['nik', 'nik_idx', $nikIdx], ['npwp', 'npwp_idx', $npwpIdx], ['hp', 'hp_idx', $hpIdx]] as [$lbl, $col, $h]) {
        if ($h === '') continue;
        $stD = $db->prepare("SELECT id, nama FROM clients WHERE $col = ? AND id <> ?");
        $stD->execute([$h, $id]);
        foreach ($stD->fetchAll() as $d) $dups[] = ['field' => $lbl, 'id' => (string)$d['id'], 'nama' => (string)$d['nama']];
    }
    $nikChanged = !$existing || $nik !== sec_client_dec($existing['nik'], 'nik');
    if ($existing) {
        $st = $db->prepare('UPDATE clients SET jenis=?, nama=?, nik=?, npwp=?, perusahaan=?, jabatan=?, hp=?, hp2=?, email=?, alamat=?, alamat_proyek=?, catatan=?, projects_json=?, nik_idx=?, npwp_idx=?, hp_idx=?, lead_id=?, updated_by=?, updated_at=? WHERE id=?');
        $st->execute(array_merge($vals, $idx, [$leadId, $actor, $now, $id]));
    } else {
        $id = 'KL-' . bin2hex(random_bytes(6));
        $st = $db->prepare('INSERT INTO clients (jenis, nama, nik, npwp, perusahaan, jabatan, hp, hp2, email, alamat, alamat_proyek, catatan, projects_json, nik_idx, npwp_idx, hp_idx, lead_id, id, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
        $st->execute(array_merge($vals, $idx, [$leadId, $id, $actor, $now, $actor, $now]));
    }
    // jangan simpan NIK/NPWP penuh di audit log
    da_audit($db, $actor, 'client_save', $id, ['baru' => !$existing, 'dariCrm' => $leadId !== '', 'projects' => $codes, 'nikDiubah' => $nikChanged]);
    $resp = ['ok' => true, 'item' => cr_public(cr_fetch($db, $id) ?? [], false), 'message' => 'Data klien disimpan.'];
    if ($dups) $resp['duplicates'] = $dups;
    da_json($resp);
}

if ($action === 'link') {
    $row = cr_fetch($db, cr_text($in['clientId'] ?? '', 40));
    if (!$row) da_json(['ok' => false, 'message' => 'Klien tidak ditemukan.'], 404);
    if (!cr_can_access($user, $row)) da_json(['ok' => false, 'message' => 'Anda tidak berhak mengubah klien ini.'], 403);
    $code = cr_text($in['project'] ?? '', 60);
    if ($code === '' || $code === '_global' || !da_user_has_project($user, $code)) {
        da_json(['ok' => false, 'message' => 'Proyek tidak dapat diakses.'], 403);
    }
    $codes = cr_projects($row);
    $has = in_array($code, $codes, true);
    if (!empty($in['linked'])) {
        if (!$has) $codes[] = $code;
        if (count($codes) > 50) da_json(['ok' => false, 'message' => 'Terlalu banyak proyek tertaut.'], 400);
    } else {
        $codes = array_values(array_filter($codes, fn($c) => $c !== $code));
    }
    $now = da_now();
    $db->prepare('UPDATE clients SET projects_json=?, updated_by=?, updated_at=? WHERE id=?')
        ->execute([json_encode(array_values($codes), JSON_UNESCAPED_UNICODE), $actor, $now, $row['id']]);
    da_audit($db, $actor, 'client_link', (string)$row['id'], ['project' => $code, 'linked' => !empty($in['linked'])]);
    da_json(['ok' => true, 'item' => cr_public(cr_fetch($db, (string)$row['id']) ?? [], false)]);
}

if ($action === 'delete') {
    if ($level < 4) da_json(['ok' => false, 'message' => 'Hanya Head dan CEO yang dapat menghapus klien.'], 403);
    $id = cr_text($in['id'] ?? '', 40);
    $row = cr_fetch($db, $id);
    if (!$row) da_json(['ok' => false, 'message' => 'Klien tidak ditemukan.'], 404);
    $db->prepare('DELETE FROM clients WHERE id = ?')->execute([$id]);
    da_audit($db, $actor, 'client_delete', $id, []);
    da_json(['ok' => true, 'message' => 'Klien dihapus.']);
}

da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);

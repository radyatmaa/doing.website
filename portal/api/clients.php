<?php
/**
 * doing architecture — Registri Klien (tingkat perusahaan)
 * Akses: Team Leader ke atas (server-side). Data sensitif (NIK/KTP, NPWP, HP) — NIK disamarkan di daftar,
 * penuh hanya lewat action=get (diaudit).
 *
 *   GET  ?action=list[&project=KODE]      daftar (NIK/NPWP tersamar)
 *   GET  ?action=get&id=ID                 satu klien lengkap (audit client_view_pii)
 *   GET  ?action=by_project&project=KODE   {id,nama,hp,email} klien yang tertaut ke proyek
 *   POST {action:save, csrf, client:{...}} tambah/ubah (client.id kosong = baru)
 *   POST {action:delete, csrf, id}         hapus (Head/CEO)
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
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
if ($level < 3) {
    da_json(['ok' => false, 'message' => 'Data klien hanya untuk Team Leader, Head, dan CEO.'], 403);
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

function cr_public(array $row, bool $full): array {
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
        foreach (cr_visible($db, $user) as $r) {
            if ($proj !== '' && !in_array($proj, cr_projects($r), true)) continue;
            $items[] = cr_public($r, false);
        }
        da_json(['ok' => true, 'items' => $items, 'canDelete' => $level >= 4]);
    }

    if ($action === 'by_project') {
        $proj = cr_text($_GET['project'] ?? '', 60);
        if ($proj === '' || !da_user_has_project($user, $proj)) {
            da_json(['ok' => false, 'message' => 'Proyek tidak dapat diakses.'], 403);
        }
        $items = [];
        foreach (cr_visible($db, $user) as $r) {
            if (!in_array($proj, cr_projects($r), true)) continue;
            $items[] = ['id' => (string)$r['id'], 'nama' => (string)$r['nama'], 'hp' => (string)$r['hp'], 'email' => (string)$r['email']];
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

    $now = da_now();
    $vals = [
        $jenis, $nama, $nik, $npwp,
        cr_text($c['perusahaan'] ?? '', 120), cr_text($c['jabatan'] ?? '', 80),
        $hp, $hp2, $email,
        cr_text($c['alamat'] ?? '', 400), cr_text($c['alamatProyek'] ?? $c['alamat_proyek'] ?? '', 400),
        cr_text($c['catatan'] ?? '', 1500),
        json_encode($codes, JSON_UNESCAPED_UNICODE),
    ];
    if ($existing) {
        $st = $db->prepare('UPDATE clients SET jenis=?, nama=?, nik=?, npwp=?, perusahaan=?, jabatan=?, hp=?, hp2=?, email=?, alamat=?, alamat_proyek=?, catatan=?, projects_json=?, updated_by=?, updated_at=? WHERE id=?');
        $st->execute(array_merge($vals, [$actor, $now, $id]));
    } else {
        $id = 'KL-' . bin2hex(random_bytes(6));
        $st = $db->prepare('INSERT INTO clients (jenis, nama, nik, npwp, perusahaan, jabatan, hp, hp2, email, alamat, alamat_proyek, catatan, projects_json, id, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
        $st->execute(array_merge($vals, [$id, $actor, $now, $actor, $now]));
    }
    // jangan simpan NIK/NPWP penuh di audit log
    da_audit($db, $actor, 'client_save', $id, ['baru' => !$existing, 'projects' => $codes, 'nikDiubah' => !$existing || $nik !== (string)$existing['nik']]);
    da_json(['ok' => true, 'item' => cr_public(cr_fetch($db, $id) ?? [], false), 'message' => 'Data klien disimpan.']);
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

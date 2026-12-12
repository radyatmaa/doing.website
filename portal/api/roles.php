<?php
/**
 * do/ing architecture — Portal Roles & Authorities (RBAC) API
 * GET  : Daftar seluruh peran (bawaan & kustom) + katalog 18 item wewenang optimal.
 * POST : Tambah peran, ubah/rename peran, atur rentang tanggal berlaku, ubah checklist wewenang, reset, atau hapus peran kustom (khusus CEO).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

da_api_headers('application/json; charset=utf-8');
$db = da_db();
$me = da_require_auth();
$isCeo = da_tier_level((string)$me['tier']) >= 5;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    da_json([
        'ok'      => true,
        'canEdit' => $isCeo,
        'roles'   => da_roles_all($db, true),
        'catalog' => da_authority_catalog(),
    ]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

if (!$isCeo) {
    da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mengelola peran dan wewenang.'], 403);
}

$action = strtolower(trim((string)($in['action'] ?? '')));
$validKeys = da_authority_keys();

function da_clean_date_opt(string $raw): string {
    $d = trim($raw);
    if ($d === '') {
        return '';
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) {
        da_json(['ok' => false, 'message' => 'Format tanggal harus YYYY-MM-DD.'], 400);
    }
    return $d;
}

function da_clean_authorities($raw, array $validKeys): array {
    if (!is_array($raw)) {
        return [];
    }
    $out = [];
    foreach ($raw as $k) {
        $ks = trim((string)$k);
        if ($ks !== '' && in_array($ks, $validKeys, true) && !in_array($ks, $out, true)) {
            $out[] = $ks;
        }
    }
    return $out;
}

function da_slug_role_id(string $name): string {
    $s = strtolower(trim($name));
    $s = preg_replace('/[^a-z0-9]+/', '_', $s) ?? '';
    $s = trim($s, '_');
    if ($s === '' || strlen($s) < 2) {
        $s = 'role';
    }
    return substr($s, 0, 28) . '_' . substr(bin2hex(random_bytes(3)), 0, 6);
}

/* ---------------- 1. Tambah peran baru ---------------- */
if ($action === 'create') {
    $name = trim((string)($in['name'] ?? ''));
    $desc = trim((string)($in['description'] ?? ''));
    $baseLevel = max(1, min(5, (int)($in['baseLevel'] ?? $in['base_level'] ?? 2)));
    $validFrom = da_clean_date_opt((string)($in['validFrom'] ?? $in['valid_from'] ?? ''));
    $validUntil = da_clean_date_opt((string)($in['validUntil'] ?? $in['valid_until'] ?? ''));
    $auths = da_clean_authorities($in['authorities'] ?? [], $validKeys);

    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 48) {
        da_json(['ok' => false, 'message' => 'Nama peran harus 2–48 karakter.'], 400);
    }
    if (mb_strlen($desc) > 200) {
        $desc = mb_substr($desc, 0, 200);
    }
    if ($validFrom !== '' && $validUntil !== '' && $validUntil < $validFrom) {
        da_json(['ok' => false, 'message' => 'Tanggal berlaku sampai tidak boleh lebih awal dari tanggal mulai.'], 400);
    }

    $dup = $db->prepare('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) LIMIT 1');
    $dup->execute([$name]);
    if ($dup->fetchColumn()) {
        da_json(['ok' => false, 'message' => 'Nama peran "' . $name . '" sudah digunakan.'], 409);
    }

    $id = da_slug_role_id($name);
    $now = da_now();
    $db->prepare('
        INSERT INTO roles (id, name, base_level, is_system, description, authorities_json, valid_from, valid_until, updated_by, created_at, updated_at)
        VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $id,
        $name,
        $baseLevel,
        $desc,
        json_encode($auths, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $validFrom,
        $validUntil,
        $me['username'],
        $now,
        $now,
    ]);

    da_audit($db, $me['username'], 'Tambah peran', $name, [
        'id' => $id, 'base_level' => $baseLevel, 'valid_from' => $validFrom, 'valid_until' => $validUntil, 'authorities' => count($auths),
    ]);
    da_json([
        'ok'      => true,
        'id'      => $id,
        'roles'   => da_roles_all($db, true),
        'message' => 'Peran "' . $name . '" berhasil ditambahkan.',
    ], 201);
}

/* ---------------- 2. Ubah / Rename peran & checklist wewenang ---------------- */
if ($action === 'update') {
    $id = trim((string)($in['id'] ?? ''));
    if ($id === '') {
        da_json(['ok' => false, 'message' => 'ID peran wajib diisi.'], 400);
    }
    $st = $db->prepare('SELECT * FROM roles WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $cur = $st->fetch();
    if (!$cur) {
        da_json(['ok' => false, 'message' => 'Peran tidak ditemukan.'], 404);
    }

    $isCeoRole = strtolower((string)$cur['id']) === 'ceo';
    $name = array_key_exists('name', $in) ? trim((string)$in['name']) : (string)$cur['name'];
    $desc = array_key_exists('description', $in) ? trim((string)$in['description']) : (string)$cur['description'];
    $baseLevel = $isCeoRole ? 5 : max(1, min(5, (int)($in['baseLevel'] ?? $in['base_level'] ?? $cur['base_level'])));
    $validFrom = $isCeoRole ? '' : da_clean_date_opt((string)($in['validFrom'] ?? $in['valid_from'] ?? $cur['valid_from']));
    $validUntil = $isCeoRole ? '' : da_clean_date_opt((string)($in['validUntil'] ?? $in['valid_until'] ?? $cur['valid_until']));
    $auths = $isCeoRole ? $validKeys : da_clean_authorities($in['authorities'] ?? [], $validKeys);

    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 48) {
        da_json(['ok' => false, 'message' => 'Nama peran harus 2–48 karakter.'], 400);
    }
    if (mb_strlen($desc) > 200) {
        $desc = mb_substr($desc, 0, 200);
    }
    if ($validFrom !== '' && $validUntil !== '' && $validUntil < $validFrom) {
        da_json(['ok' => false, 'message' => 'Tanggal berlaku sampai tidak boleh lebih awal dari tanggal mulai.'], 400);
    }

    $dup = $db->prepare('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1');
    $dup->execute([$name, $id]);
    if ($dup->fetchColumn()) {
        da_json(['ok' => false, 'message' => 'Nama peran "' . $name . '" sudah digunakan peran lain.'], 409);
    }

    $oldName = (string)$cur['name'];
    $now = da_now();
    $db->beginTransaction();
    try {
        $db->prepare('
            UPDATE roles
               SET name = ?, base_level = ?, description = ?, authorities_json = ?, valid_from = ?, valid_until = ?, updated_by = ?, updated_at = ?
             WHERE id = ?
        ')->execute([
            $name,
            $baseLevel,
            $desc,
            json_encode($auths, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $validFrom,
            $validUntil,
            $me['username'],
            $now,
            $id,
        ]);

        // Jika nama peran diubah (rename), sinkronkan users.tier agar akun tetap terhubung rapi
        if (strcasecmp($oldName, $name) !== 0) {
            $db->prepare('UPDATE users SET tier = ?, updated_at = ? WHERE LOWER(tier) = LOWER(?)')
               ->execute([$name, $now, $oldName]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal menyimpan perubahan peran.'], 500);
    }

    da_audit($db, $me['username'], 'Ubah peran & wewenang', $oldName . ($oldName !== $name ? ' → ' . $name : ''), [
        'id' => $id, 'base_level' => $baseLevel, 'valid_from' => $validFrom, 'valid_until' => $validUntil, 'authorities' => count($auths),
    ]);
    da_json([
        'ok'      => true,
        'roles'   => da_roles_all($db, true),
        'message' => 'Peran "' . $name . '" dan wewenangnya berhasil disimpan.',
    ]);
}

/* ---------------- 3. Reset peran bawaan ke setelan awal ---------------- */
if ($action === 'reset') {
    $id = trim((string)($in['id'] ?? ''));
    $defaults = da_default_roles();
    $def = null;
    foreach ($defaults as $d) {
        if ($d['id'] === $id) {
            $def = $d;
            break;
        }
    }
    if (!$def) {
        da_json(['ok' => false, 'message' => 'Hanya peran bawaan sistem yang bisa direset.'], 400);
    }
    $st = $db->prepare('SELECT name FROM roles WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $oldName = (string)($st->fetchColumn() ?: '');
    $now = da_now();
    $db->beginTransaction();
    try {
        $db->prepare('
            UPDATE roles
               SET name = ?, base_level = ?, description = ?, authorities_json = ?, valid_from = ?, valid_until = ?, updated_by = ?, updated_at = ?
             WHERE id = ?
        ')->execute([
            $def['name'],
            $def['base_level'],
            $def['description'],
            json_encode($def['authorities'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            '',
            '',
            $me['username'],
            $now,
            $id,
        ]);
        if ($oldName !== '' && strcasecmp($oldName, $def['name']) !== 0) {
            $db->prepare('UPDATE users SET tier = ?, updated_at = ? WHERE LOWER(tier) = LOWER(?)')
               ->execute([$def['name'], $now, $oldName]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        da_json(['ok' => false, 'message' => 'Gagal mereset peran bawaan.'], 500);
    }
    da_audit($db, $me['username'], 'Reset peran bawaan', $def['name']);
    da_json([
        'ok'      => true,
        'roles'   => da_roles_all($db, true),
        'message' => 'Peran "' . $def['name'] . '" dikembalikan ke bawaan.',
    ]);
}

/* ---------------- 4. Hapus peran kustom ---------------- */
if ($action === 'delete') {
    $id = trim((string)($in['id'] ?? ''));
    $st = $db->prepare('SELECT * FROM roles WHERE id = ? LIMIT 1');
    $st->execute([$id]);
    $cur = $st->fetch();
    if (!$cur) {
        da_json(['ok' => false, 'message' => 'Peran tidak ditemukan.'], 404);
    }
    if ((int)($cur['is_system'] ?? 0) === 1) {
        da_json(['ok' => false, 'message' => 'Peran bawaan sistem tidak dapat dihapus (Anda dapat me-rename atau mengatur wewenangnya).'], 400);
    }
    $cnt = $db->prepare('SELECT COUNT(*) FROM users WHERE LOWER(tier) = LOWER(?)');
    $cnt->execute([(string)$cur['name']]);
    $used = (int)$cnt->fetchColumn();
    if ($used > 0) {
        da_json(['ok' => false, 'message' => 'Peran ini masih dipakai oleh ' . $used . ' akun. Pindahkan akun tersebut ke peran lain terlebih dahulu.'], 409);
    }
    $db->prepare('DELETE FROM roles WHERE id = ?')->execute([$id]);
    da_audit($db, $me['username'], 'Hapus peran', (string)$cur['name']);
    da_json([
        'ok'      => true,
        'roles'   => da_roles_all($db, true),
        'message' => 'Peran "' . $cur['name'] . '" berhasil dihapus.',
    ]);
}

da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);

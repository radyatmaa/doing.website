<?php
/**
 * do/ing architecture — Master data AHSP & harga dasar (dipanggil dari data.php).
 *  - seed_master   : muat data awal database biaya do/ing (portal/data/seed/*.json.gz, dibuat _build/tools/import_cost_db.py)
 *  - patch_lib     : ubah SATU analisa / SATU baris harga di master (Head & CEO), tanpa mengirim ulang seluruh pustaka
 *  - propose_master: usulan material baru / harga baru (semua peran Staff ke atas)
 *  - review_master : setujui / tolak usulan (Team Leader, Head, CEO; Team Leader tidak boleh menyetujui usulannya sendiri)
 * Pustaka besar (AHSP) tidak ikut bootstrap; klien memuatnya dengan data.php?action=lib&key=ahsp:XXX.
 */
declare(strict_types=1);

/** Pustaka di atas batas ini dikirim sebagai penanda (__lazy) di bootstrap, lalu dimuat saat dibutuhkan. */
const DA_LIB_LAZY_BYTES = 262144;
const DA_SEED_DIR = __DIR__ . '/../data/seed';
const DA_HARGA_GROUPS = ['bahan', 'jasa', 'sewa'];

/** Jumlah entri pustaka (analisa, baris harga, atau material riil). */
function da_lib_count(string $key, mixed $data): int {
    if (!is_array($data)) {
        return 0;
    }
    if ($key === 'harga' || (str_starts_with($key, 'harga:') && $key !== 'harga:index')) {
        $n = 0;
        foreach (DA_HARGA_GROUPS as $g) {
            $n += is_array($data[$g] ?? null) ? count($data[$g]) : 0;
        }
        return $n;
    }
    if ($key === 'material:riil') {
        return is_array($data['items'] ?? null) ? count($data['items']) : 0;
    }
    if ($key === 'harga:index') {
        return is_array($data['cities'] ?? null) ? count($data['cities']) : 0;
    }
    return count($data);
}

/** Ringkasan pustaka (jumlah entri, ukuran, waktu, penyunting) di kunci khusus "libmeta" agar bootstrap tidak perlu membuka pustaka besar. */
function da_libmeta_all(PDO $db): array {
    $st = $db->prepare('SELECT data_json FROM library_data WHERE lib_key = ? LIMIT 1');
    $st->execute(['libmeta']);
    $raw = $st->fetchColumn();
    $m = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($m) ? $m : [];
}

function da_libmeta_set(PDO $db, string $key, mixed $data, string $by, string $now, array $extra = []): void {
    $m = da_libmeta_all($db);
    if ($data === null) {
        unset($m[$key]);
    } else {
        $json = is_string($data) ? $data : (string)json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $dec = is_string($data) ? json_decode($data, true) : $data;
        $m[$key] = array_merge($m[$key] ?? [], ['n' => da_lib_count($key, $dec), 'bytes' => strlen($json), 'at' => $now, 'by' => $by], $extra);
    }
    $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
       ->execute(['libmeta', json_encode($m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $by, $now]);
}

function da_lib_read(PDO $db, string $key): mixed {
    $st = $db->prepare('SELECT data_json FROM library_data WHERE lib_key = ? LIMIT 1');
    $st->execute([$key]);
    $raw = $st->fetchColumn();
    return is_string($raw) ? json_decode($raw, true) : null;
}

function da_lib_write(PDO $db, string $key, mixed $data, string $by, string $now, array $extra = []): void {
    $json = da_lib_validate($key, $data);
    $db->prepare('REPLACE INTO library_data (lib_key, data_json, updated_by, updated_at) VALUES (?, ?, ?, ?)')
       ->execute([$key, $json, $by, $now]);
    da_libmeta_set($db, $key, $json, $by, $now, $extra);
}

/** Kunci harga yang sah untuk kode kota (DEFAULT = kota bawaan). */
function da_harga_key(PDO $db, string $kode): string {
    if ($kode === '' || $kode === 'DEFAULT') {
        return 'harga';
    }
    if (!preg_match('/^[A-Z0-9_]{2,32}\z/D', $kode)) {
        throw new RuntimeException('Kode kota tidak valid.', 400);
    }
    $idx = da_lib_read($db, 'harga:index');
    foreach ((is_array($idx) ? ($idx['cities'] ?? []) : []) as $c) {
        if (is_array($c) && (string)($c['kode'] ?? '') === $kode) {
            return 'harga:' . $kode;
        }
    }
    throw new RuntimeException('Kota ' . $kode . ' belum terdaftar.', 400);
}

/** Bersihkan satu baris harga dari klien. */
function da_harga_row(array $r): array {
    $code = trim((string)($r['code'] ?? ''));
    $name = trim((string)($r['name'] ?? ''));
    $unit = trim((string)($r['unit'] ?? ''));
    $price = $r['price'] ?? null;
    if ($code === '' || strlen($code) > 40) {
        throw new RuntimeException('Kode material wajib diisi (maks. 40 karakter).', 400);
    }
    if ($name === '' || mb_strlen($name) > 200) {
        throw new RuntimeException('Nama material wajib diisi (maks. 200 karakter).', 400);
    }
    if ($unit === '' || mb_strlen($unit) > 20) {
        throw new RuntimeException('Satuan wajib diisi.', 400);
    }
    if (!is_numeric($price) || (float)$price < 0 || (float)$price > 1e12) {
        throw new RuntimeException('Harga harus angka positif.', 400);
    }
    $out = ['code' => $code, 'name' => $name, 'unit' => $unit, 'price' => round((float)$price, 2)];
    foreach (['cat' => 4, 'src' => 200, 'note' => 300] as $k => $max) {
        $v = trim((string)($r[$k] ?? ''));
        if ($v !== '') {
            $out[$k] = mb_substr($v, 0, $max);
        }
    }
    return $out;
}

/** Bersihkan satu analisa AHSP dari klien (bentuk sama dengan d3-biaya.js). */
function da_ahsp_item(array $a): array {
    $name = trim((string)($a['name'] ?? ''));
    if ($name === '' || !is_array($a['groups'] ?? null)) {
        throw new RuntimeException('Analisa harus punya uraian dan kelompok komponen.', 400);
    }
    $n = 0;
    foreach ($a['groups'] as $g) {
        if (!is_array($g) || !is_array($g['rows'] ?? null)) {
            throw new RuntimeException('Kelompok komponen analisa tidak valid.', 400);
        }
        foreach ($g['rows'] as $r) {
            if (!is_array($r) || !is_numeric($r['koef'] ?? 0) || !is_numeric($r['price'] ?? 0)) {
                throw new RuntimeException('Koefisien / harga komponen harus angka.', 400);
            }
            $n++;
        }
    }
    if ($n > 400) {
        throw new RuntimeException('Komponen analisa terlalu banyak.', 400);
    }
    return $a;
}

function da_harga_find(array $rows, string $code): int {
    foreach ($rows as $i => $r) {
        if (is_array($r) && strcasecmp((string)($r['code'] ?? ''), $code) === 0) {
            return (int)$i;
        }
    }
    return -1;
}

/** Kode material baru: <kategori>.<nomor berikutnya> di kelompok itu (dihitung dari kota bawaan agar sama di semua kota). */
function da_next_code(array $rows, string $cat): string {
    $cat = $cat !== '' ? $cat : 'V';
    $max = 0;
    foreach ($rows as $r) {
        $c = (string)($r['code'] ?? '');
        if (str_starts_with($c, $cat . '.') && preg_match('/^' . preg_quote($cat, '/') . '\.(\d+)\z/D', $c, $m)) {
            $max = max($max, (int)$m[1]);
        }
    }
    return $cat . '.' . ($max + 1);
}

/** Terapkan usulan harga (baru / ubah) ke pustaka. Mengembalikan kode material yang dipakai. */
function da_apply_harga_proposal(PDO $db, array $p, string $by, string $now): string {
    $g = (string)$p['group'];
    $row = $p['row'];
    $code = (string)($row['code'] ?? '');
    if ($p['kind'] === 'baru') {
        $base = da_lib_read($db, 'harga');
        $rows = is_array($base[$g] ?? null) ? $base[$g] : [];
        if ($code === '' || da_harga_find($rows, $code) >= 0) {
            $code = da_next_code($rows, (string)($row['cat'] ?? ''));
        }
    }
    foreach ($p['prices'] as $kode => $price) {
        $key = da_harga_key($db, (string)$kode);
        $H = da_lib_read($db, $key);
        if (!is_array($H)) {
            $H = ['basis' => '', 'bahan' => [], 'jasa' => [], 'sewa' => []];
        }
        $H[$g] = is_array($H[$g] ?? null) ? $H[$g] : [];
        $i = da_harga_find($H[$g], $code);
        $src = 'Usulan ' . $p['id'] . ' (' . $p['by'] . '), disetujui ' . $by . ' ' . substr($now, 0, 10);
        if ($i >= 0) {
            $H[$g][$i]['price'] = round((float)$price, 2);
            $H[$g][$i]['src'] = $src;
        } elseif ($p['kind'] === 'baru') {
            $H[$g][] = da_harga_row(array_merge($row, ['code' => $code, 'price' => $price, 'src' => trim(((string)($row['src'] ?? '')) . ' · ' . $src, ' ·')]));
        } else {
            continue;   // kota ini belum punya material tsb.: lewati (tidak mengarang baris)
        }
        da_lib_write($db, $key, $H, $by, $now);
    }
    return $code;
}

function da_proposal_out(array $r): array {
    $d = json_decode((string)$r['data_json'], true);
    return array_merge(is_array($d) ? $d : [], [
        'id' => (string)$r['id'], 'status' => (string)$r['status'], 'kind' => (string)$r['kind'],
        'by' => (string)$r['created_by'], 'at' => (string)$r['created_at'],
        'reviewedBy' => (string)($r['reviewed_by'] ?? ''), 'reviewedAt' => (string)($r['reviewed_at'] ?? ''), 'note' => (string)($r['note'] ?? ''),
    ]);
}

/** Usulan untuk bootstrap: semua yang menunggu + 40 keputusan terakhir. */
function da_proposals_list(PDO $db): array {
    $out = [];
    foreach ($db->query("SELECT * FROM master_proposals WHERE status = 'pending' ORDER BY created_at ASC")->fetchAll() as $r) {
        $out[] = da_proposal_out($r);
    }
    foreach ($db->query("SELECT * FROM master_proposals WHERE status <> 'pending' ORDER BY reviewed_at DESC LIMIT 40")->fetchAll() as $r) {
        $out[] = da_proposal_out($r);
    }
    return $out;
}

/** Baca satu berkas data awal (gzip) dan cocokkan sidiknya dengan manifest. */
function da_seed_read(array $f): mixed {
    $path = DA_SEED_DIR . '/' . basename((string)($f['file'] ?? ''));
    if (!is_file($path)) {
        throw new RuntimeException('Berkas data awal tidak ada: ' . basename($path), 500);
    }
    if (!function_exists('gzdecode')) {
        throw new RuntimeException('Server tidak mendukung gzip (ekstensi zlib PHP).', 500);
    }
    $raw = gzdecode((string)file_get_contents($path));
    if ($raw === false || (isset($f['sha256']) && hash('sha256', $raw) !== $f['sha256'])) {
        throw new RuntimeException('Berkas data awal rusak: ' . basename($path), 500);
    }
    return json_decode($raw, true);
}

function da_master_op(PDO $db, array $user, array $op, int $userLv, string $now): array {
    $action = (string)$op['action'];
    $me = (string)$user['username'];

    if ($action === 'seed_master') {
        if ($userLv < 4) {
            throw new RuntimeException('Hanya Head atau CEO yang dapat memuat data awal master.', 403);
        }
        $manPath = DA_SEED_DIR . '/manifest.json';
        $man = is_file($manPath) ? json_decode((string)file_get_contents($manPath), true) : null;
        if (!is_array($man) || !is_array($man['files'] ?? null)) {
            throw new RuntimeException('Manifest data awal tidak ditemukan.', 500);
        }
        $replace = ($op['mode'] ?? 'fill') === 'replace';
        $want = is_array($op['keys'] ?? null) ? array_map('strval', $op['keys']) : array_keys($man['files']);
        // daftar kota dulu, agar harga:<KODE> lolos pemeriksaan
        $idx = da_lib_read($db, 'harga:index');
        $cities = is_array($idx['cities'] ?? null) ? $idx['cities'] : [];
        $have = [];
        foreach ($cities as $c) {
            $have[(string)($c['kode'] ?? '')] = true;
        }
        foreach ((array)($man['kota'] ?? []) as $c) {
            if (is_array($c) && !isset($have[(string)$c['kode']]) && in_array('harga:' . $c['kode'], $want, true)) {
                $c['updated'] = $now;
                $cities[] = $c;
            }
        }
        da_lib_write($db, 'harga:index', ['cities' => array_values($cities)], $me, $now);
        $done = [];
        $skipped = [];
        foreach ($want as $key) {
            $f = $man['files'][$key] ?? null;
            if (!is_array($f) || !da_lib_key_ok($key)) {
                continue;
            }
            $exists = da_lib_read($db, $key);
            if (!$replace && da_lib_count($key, $exists) > 0) {
                $skipped[] = $key;
                continue;
            }
            da_lib_write($db, $key, da_seed_read($f), $me, $now, ['versi' => (string)($man['versi'] ?? ''), 'seed' => true]);
            $done[] = $key;
        }
        da_audit($db, $me, 'Muat data awal master ' . (string)($man['versi'] ?? ''), implode(', ', $done));
        return ['ok' => true, 'loaded' => $done, 'skipped' => $skipped, 'versi' => (string)($man['versi'] ?? '')];
    }

    if ($action === 'patch_lib') {
        if ($userLv < 4) {
            throw new RuntimeException('Hanya Head atau CEO yang dapat mengubah master secara langsung. Ajukan usulan harga untuk disetujui.', 403);
        }
        $key = (string)($op['key'] ?? '');
        if (!da_lib_key_ok($key) || $key === 'harga:index') {
            throw new RuntimeException('Kunci pustaka tidak valid.', 400);
        }
        $L = da_lib_read($db, $key);
        $code = trim((string)($op['code'] ?? ''));
        if ($code === '' || strlen($code) > 60) {
            throw new RuntimeException('Kode wajib diisi.', 400);
        }
        if (str_starts_with($key, 'ahsp:')) {
            $L = is_array($L) ? $L : [];
            if (($op['item'] ?? null) === null) {
                unset($L[$code]);
            } else {
                $L[$code] = da_ahsp_item((array)$op['item']);
            }
        } elseif ($key === 'material:riil') {
            $L = is_array($L) ? $L : ['items' => []];
            $items = is_array($L['items'] ?? null) ? $L['items'] : [];
            $i = da_harga_find($items, $code);
            if (($op['row'] ?? null) === null) {
                if ($i >= 0) {
                    array_splice($items, $i, 1);
                }
            } else {
                $row = (array)$op['row'];
                if ($i >= 0) {
                    $items[$i] = $row;
                } else {
                    $items[] = $row;
                }
            }
            $L['items'] = array_values($items);
        } else {   // harga / harga:<KODE>
            $g = (string)($op['group'] ?? '');
            if (!in_array($g, DA_HARGA_GROUPS, true)) {
                throw new RuntimeException('Kelompok harga harus bahan, jasa, atau sewa.', 400);
            }
            $L = is_array($L) ? $L : ['basis' => '', 'bahan' => [], 'jasa' => [], 'sewa' => []];
            $rows = is_array($L[$g] ?? null) ? $L[$g] : [];
            $i = da_harga_find($rows, $code);
            if (($op['row'] ?? null) === null) {
                if ($i >= 0) {
                    array_splice($rows, $i, 1);
                }
            } else {
                $row = da_harga_row(array_merge((array)$op['row'], ['code' => $code]));
                if ($i >= 0) {
                    $rows[$i] = array_merge($rows[$i], $row);
                } else {
                    $rows[] = $row;
                }
            }
            $L[$g] = array_values($rows);
        }
        da_lib_write($db, $key, $L, $me, $now);
        da_audit($db, $me, 'Ubah master ' . $key, $code);
        return ['ok' => true, 'key' => $key, 'code' => $code];
    }

    if ($action === 'propose_master') {
        if ($userLv < 2) {
            throw new RuntimeException('Peran Anda hanya bersifat lihat-saja.', 403);
        }
        $kind = (string)($op['kind'] ?? '') === 'ubah' ? 'ubah' : 'baru';
        $g = (string)($op['group'] ?? 'bahan');
        if (!in_array($g, DA_HARGA_GROUPS, true)) {
            throw new RuntimeException('Kelompok harus bahan, jasa (upah), atau sewa.', 400);
        }
        $row = (array)($op['row'] ?? []);
        $prices = [];
        foreach ((array)($op['prices'] ?? []) as $kode => $v) {
            if ($v === '' || $v === null) {
                continue;
            }
            if (!is_numeric($v) || (float)$v <= 0) {
                throw new RuntimeException('Harga kota ' . $kode . ' harus angka lebih dari 0.', 400);
            }
            da_harga_key($db, (string)$kode);   // kota harus terdaftar
            $prices[(string)$kode] = round((float)$v, 2);
        }
        if (!$prices) {
            throw new RuntimeException('Isi harga minimal untuk satu kota.', 400);
        }
        da_harga_row(array_merge($row, ['code' => ((string)($row['code'] ?? '')) !== '' ? $row['code'] : 'X', 'price' => reset($prices)]));   // validasi nama/satuan
        $id = 'U' . strtoupper(base_convert((string)(int)(microtime(true) * 1000), 10, 36)) . strtoupper(bin2hex(random_bytes(1)));
        $data = ['group' => $g, 'row' => $row, 'prices' => $prices, 'reason' => mb_substr(trim((string)($op['reason'] ?? '')), 0, 500), 'byName' => (string)($user['name'] ?? $me)];
        $db->prepare('INSERT INTO master_proposals (id, status, kind, data_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
           ->execute([$id, 'pending', $kind, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $me, $now]);
        da_audit($db, $me, 'Usulkan ' . ($kind === 'baru' ? 'material baru' : 'harga baru'), (string)($row['name'] ?? ''));
        $text = 'Usulan ' . ($kind === 'baru' ? 'material baru' : 'harga baru') . ': ' . mb_substr((string)($row['name'] ?? ''), 0, 80);
        foreach ($db->query('SELECT * FROM users WHERE approved = 1 AND active = 1')->fetchAll() as $row) {
            $u = da_user_public($row);
            if (da_tier_level((string)$u['tier']) >= 3) {
                if (da_user_can_deck($u, 'D3')) {
                    da_insert_notif($db, (string)$u['username'], $user, $text, 'perencanaan/harga/#usulan', 'approval', ['id' => $id, 'type' => 'HRG', 'project' => '_global']);
                } elseif (da_user_can_deck($u, 'D1')) {
                    da_insert_notif($db, (string)$u['username'], $user, $text, 'data/harga/#usulan', 'approval', ['id' => $id, 'type' => 'HRG', 'project' => '_global']);
                }
            }
        }
        return ['ok' => true, 'id' => $id, 'proposals' => da_proposals_list($db)];
    }

    if ($action === 'review_master') {
        if ($userLv < 3) {
            throw new RuntimeException('Hanya Team Leader, Head, atau CEO yang dapat menyetujui harga baru.', 403);
        }
        $id = (string)($op['id'] ?? '');
        $st = $db->prepare('SELECT * FROM master_proposals WHERE id = ? LIMIT 1');
        $st->execute([$id]);
        $r = $st->fetch();
        if (!$r || $r['status'] !== 'pending') {
            throw new RuntimeException('Usulan tidak ditemukan atau sudah diputuskan.', 404);
        }
        if (strcasecmp((string)$r['created_by'], $me) === 0 && $userLv < 4) {
            throw new RuntimeException('Usulan Anda sendiri harus disetujui Team Leader lain, Head, atau CEO.', 403);
        }
        $approve = ($op['decision'] ?? '') === 'approve';
        $note = mb_substr(trim((string)($op['note'] ?? '')), 0, 300);
        $d = json_decode((string)$r['data_json'], true);
        $code = '';
        if ($approve) {
            $code = da_apply_harga_proposal($db, ['id' => $id, 'kind' => (string)$r['kind'], 'group' => (string)$d['group'], 'row' => (array)$d['row'],
                                                  'prices' => (array)$d['prices'], 'by' => (string)$r['created_by']], $me, $now);
            $d['code'] = $code;
        }
        $db->prepare('UPDATE master_proposals SET status = ?, data_json = ?, reviewed_by = ?, reviewed_at = ?, note = ? WHERE id = ?')
           ->execute([$approve ? 'approved' : 'rejected', json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $me, $now, $note, $id]);
        da_audit($db, $me, ($approve ? 'Setujui' : 'Tolak') . ' usulan harga', $id, $note !== '' ? ['note' => $note] : []);
        $creatorSt = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
        $creatorSt->execute([(string)$r['created_by']]);
        $creatorRow = $creatorSt->fetch();
        $creatorLink = 'perencanaan/harga/#usulan';
        if ($creatorRow) {
            $cu = da_user_public($creatorRow);
            if (!da_user_can_deck($cu, 'D3') && da_user_can_deck($cu, 'D1')) {
                $creatorLink = 'data/harga/#usulan';
            }
        }
        da_insert_notif($db, (string)$r['created_by'], $user, 'Usulan harga ' . ($approve ? 'disetujui' : 'ditolak') . ': ' . mb_substr((string)($d['row']['name'] ?? ''), 0, 80),
                        $creatorLink, 'approval', ['id' => $id, 'type' => 'HRG', 'project' => '_global']);
        return ['ok' => true, 'id' => $id, 'code' => $code, 'proposals' => da_proposals_list($db)];
    }

    throw new RuntimeException('Aksi master tidak dikenal.', 400);
}

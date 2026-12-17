<?php
/**
 * do/ing architecture — Enkripsi field data sensitif (dokumen & registri klien) + migrasi sekali jalan.
 *
 * Dokumen (tabel docs, kolom data_json):
 *   KAR   data.{gajiPokok,tunjangan,npwp,ptkp,bpjsTk,bpjsKes,bank,rekening,nik}  → tiap field jadi "enc:v1:…"
 *   PKJ   data.{nik,bpjsNo}                                                        → tiap field jadi "enc:v1:…"
 *   GAJI  data.rows (daftar gaji per orang)                                        → satu blob "enc:v1:…"
 *         total, totalBersih, totalPph21, totalBpjs tetap teks biasa (dipakai laporan keuangan).
 * Nilai asli disimpan sebagai JSON sebelum dienkripsi, sehingga angka tetap angka setelah didekripsi.
 * Nilai lama tanpa awalan "enc:v1:" tetap terbaca (teks biasa) dan terenkripsi saat disimpan ulang
 * atau saat migrasi sekali jalan (sec_migrate_docs / sec_migrate_clients).
 *
 * Registri klien: kolom nik, npwp, hp, hp2, alamat, alamat_proyek dienkripsi; kolom nik_idx, npwp_idx, hp_idx
 * berisi indeks buta HMAC-SHA256 untuk pencarian sama-persis (lihat sec_blind).
 */
declare(strict_types=1);

require_once __DIR__ . '/crypto.php';

const SEC_KAR_FIELDS = ['gajiPokok', 'tunjangan', 'npwp', 'ptkp', 'bpjsTk', 'bpjsKes', 'bank', 'rekening', 'nik'];
const SEC_PKJ_FIELDS = ['nik', 'bpjsNo'];
const SEC_CLIENT_FIELDS = ['nik', 'npwp', 'hp', 'hp2', 'alamat', 'alamat_proyek'];

/** Tabel status kecil (penanda migrasi, status cadangan). Idempoten. */
function sec_ensure_state(PDO $db): void {
    if (function_exists('da_db_is_mysql') && da_db_is_mysql($db)) {
        return;
    }
    $db->exec('CREATE TABLE IF NOT EXISTS sec_state (k TEXT PRIMARY KEY, v TEXT NOT NULL DEFAULT \'\', updated_at TEXT NOT NULL DEFAULT \'\')');
}

function sec_state_get(PDO $db, string $k): ?string {
    sec_ensure_state($db);
    $st = $db->prepare('SELECT v FROM sec_state WHERE k = ?');
    $st->execute([$k]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string)$v;
}

function sec_state_set(PDO $db, string $k, string $v): void {
    sec_ensure_state($db);
    $db->prepare('REPLACE INTO sec_state (k, v, updated_at) VALUES (?, ?, ?)')->execute([$k, $v, gmdate('Y-m-d\TH:i:s\Z')]);
}

/* ---------------- Nilai tunggal ---------------- */

/** Enkripsi satu nilai (JSON-kan dulu agar tipe terjaga). Kosong/null/sudah terenkripsi dibiarkan. */
function sec_enc_val(mixed $v, string $aad): mixed {
    if ($v === null || $v === '' || (is_string($v) && da_is_encrypted($v))) {
        return $v;
    }
    $j = json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return $j === false ? $v : da_encrypt($j, $aad);
}

/** Dekripsi satu nilai. Teks/angka lama dikembalikan apa adanya; nilai rusak → '' (tidak pernah membocorkan "enc:v1:"). */
function sec_dec_val(mixed $v, string $aad): mixed {
    if (!is_string($v) || !da_is_encrypted($v)) {
        return $v;
    }
    $p = da_decrypt($v, $aad);
    if ($p === null) {
        return '';
    }
    $d = json_decode($p, true);
    return json_last_error() === JSON_ERROR_NONE ? $d : $p;
}

function sec_doc_fields(string $type): array {
    return $type === 'KAR' ? SEC_KAR_FIELDS : ($type === 'PKJ' ? SEC_PKJ_FIELDS : []);
}

/* ---------------- Dokumen ---------------- */

/** Salinan dokumen dengan field sensitif terenkripsi (siap ditulis ke DB). Idempoten. */
function sec_doc_encrypt(array $doc): array {
    $type = strtoupper((string)($doc['type'] ?? ''));
    if (!is_array($doc['data'] ?? null)) {
        return $doc;
    }
    foreach (sec_doc_fields($type) as $f) {
        if (array_key_exists($f, $doc['data'])) {
            $doc['data'][$f] = sec_enc_val($doc['data'][$f], 'doc:' . $type . ':' . $f);
        }
    }
    if ($type === 'GAJI' && is_array($doc['data']['rows'] ?? null) && $doc['data']['rows']) {
        $doc['data']['rows'] = sec_enc_val($doc['data']['rows'], 'doc:GAJI:rows');
    }
    return $doc;
}

/** Salinan dokumen dengan semua field sensitif didekripsi. */
function sec_doc_decrypt(array $doc): array {
    $type = strtoupper((string)($doc['type'] ?? ''));
    if (!is_array($doc['data'] ?? null)) {
        return $doc;
    }
    foreach (sec_doc_fields($type) as $f) {
        if (array_key_exists($f, $doc['data'])) {
            $doc['data'][$f] = sec_dec_val($doc['data'][$f], 'doc:' . $type . ':' . $f);
        }
    }
    if ($type === 'GAJI' && array_key_exists('rows', $doc['data'])) {
        $r = sec_dec_val($doc['data']['rows'], 'doc:GAJI:rows');
        $doc['data']['rows'] = is_array($r) ? $r : [];
    }
    return $doc;
}

/**
 * Dokumen untuk dikirim ke klien (bootstrap, save_doc, transition_doc).
 * KAR: rahasia didekripsi bila lolos aturan penggajian, selain itu dibuang.
 * GAJI: rows didekripsi bila lolos aturan penggajian, selain itu dikosongkan.
 * PKJ: didekripsi (pemegang akses proyek memang berhak, sama seperti sebelumnya).
 */
function sec_doc_out(array $doc, array $u): array {
    $type = strtoupper((string)($doc['type'] ?? ''));
    if (!in_array($type, ['KAR', 'GAJI', 'PKJ'], true) || !is_array($doc['data'] ?? null)) {
        return $doc;
    }
    if ($type === 'PKJ') {
        return sec_doc_decrypt($doc);
    }
    if (da_user_can_payroll($u)) {
        return sec_doc_decrypt($doc);
    }
    if ($type === 'KAR') {
        foreach (SEC_KAR_FIELDS as $f) {
            unset($doc['data'][$f]);
        }
    } else {
        $doc['data']['rows'] = [];
    }
    return $doc;
}

/** Enkripsi data_json mentah (string) → string. Dipakai migrasi. */
function sec_json_encrypt_doc(string $json): ?string {
    $d = json_decode($json, true);
    if (!is_array($d)) {
        return null;
    }
    $e = sec_doc_encrypt($d);
    $out = json_encode($e, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return $out === false ? null : $out;
}

/** Migrasi sekali jalan (idempoten): enkripsi dokumen KAR/PKJ/GAJI lama yang masih teks biasa. Mengembalikan jumlah baris diubah. */
function sec_migrate_docs(PDO $db, bool $force = false): int {
    sec_ensure_state($db);
    if (!$force && sec_state_get($db, 'enc_docs_v1') !== null) {
        return 0;
    }
    $n = 0;
    da_tx_begin($db);
    try {
        if (!$force && sec_state_get($db, 'enc_docs_v1') !== null) {
            da_tx_commit($db);
            return 0;
        }
        $rows = $db->query("SELECT id, data_json FROM docs WHERE doc_type IN ('KAR','PKJ','GAJI')")->fetchAll();
        $up = $db->prepare('UPDATE docs SET data_json = ? WHERE id = ?');
        foreach ($rows as $r) {
            $new = sec_json_encrypt_doc((string)$r['data_json']);
            if ($new !== null && $new !== (string)$r['data_json']) {
                $up->execute([$new, (string)$r['id']]);
                $n++;
            }
        }
        sec_state_set($db, 'enc_docs_v1', gmdate('Y-m-d\TH:i:s\Z') . ' rows=' . $n);
        da_tx_commit($db);
    } catch (Throwable $e) {
        da_tx_rollback($db);
        throw $e;
    }
    return $n;
}

/* ---------------- Registri klien ---------------- */

/** Kunci HMAC terpisah (turunan kunci utama) untuk indeks buta. */
function sec_blind_key(): string {
    return hash_hmac('sha256', 'da-blind-index-v1', da_secret_key(), true);
}

/**
 * Indeks buta: HMAC-SHA256 dari nilai ternormalisasi (hanya digit/huruf, huruf kecil). Dipakai untuk
 * pencarian SAMA-PERSIS (dedupe/lookup NIK, NPWP, HP). Tidak mendukung pencarian sebagian/LIKE.
 */
function sec_blind(string $v): string {
    $n = strtolower(preg_replace('/[^0-9A-Za-z]/', '', $v) ?? '');
    return $n === '' ? '' : hash_hmac('sha256', $n, sec_blind_key());
}

/** Tambah kolom indeks buta ke tabel clients bila belum ada (dipanggil setelah tabel dibuat). */
function sec_ensure_client_columns(PDO $db): void {
    if (function_exists('da_db_is_mysql') && da_db_is_mysql($db)) {
        return; // sudah dibuat oleh da_ensure_schema_mysql
    }
    $have = array_flip(da_table_columns($db, 'clients'));
    foreach (['nik_idx', 'npwp_idx', 'hp_idx'] as $c) {
        if (!isset($have[$c])) {
            try {
                $db->exec("ALTER TABLE clients ADD COLUMN $c TEXT NOT NULL DEFAULT ''");
            } catch (Throwable $e) {
                if (stripos($e->getMessage(), 'duplicate column') === false) {
                    throw $e;
                }
            }
        }
    }
    $db->exec('CREATE INDEX IF NOT EXISTS idx_clients_nik_idx ON clients(nik_idx)');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_clients_npwp_idx ON clients(npwp_idx)');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_clients_hp_idx ON clients(hp_idx)');
}

/** Enkripsi satu nilai kolom klien (teks biasa; kosong dibiarkan). */
function sec_client_enc(string $v, string $col): string {
    return da_encrypt($v, 'client:' . $col);
}

function sec_client_dec(mixed $v, string $col): string {
    if (!is_string($v)) {
        return '';
    }
    if (!da_is_encrypted($v)) {
        return $v;
    }
    return da_decrypt($v, 'client:' . $col) ?? '';
}

/** Migrasi sekali jalan klien lama: enkripsi kolom + isi indeks buta. */
function sec_migrate_clients(PDO $db, bool $force = false): int {
    sec_ensure_state($db);
    if (!$force && sec_state_get($db, 'enc_clients_v1') !== null) {
        return 0;
    }
    if (!da_table_exists($db, 'clients')) {
        return 0;   // tabel belum ada: tidak ada data lama; klien baru langsung terenkripsi
    }
    sec_ensure_client_columns($db);
    $n = 0;
    da_tx_begin($db);
    try {
        if (!$force && sec_state_get($db, 'enc_clients_v1') !== null) {
            da_tx_commit($db);
            return 0;
        }
        $up = $db->prepare('UPDATE clients SET nik=?, npwp=?, hp=?, hp2=?, alamat=?, alamat_proyek=?, nik_idx=?, npwp_idx=?, hp_idx=? WHERE id=?');
        foreach ($db->query('SELECT * FROM clients')->fetchAll() as $r) {
            $pl = [];
            foreach (SEC_CLIENT_FIELDS as $c) {
                $pl[$c] = sec_client_dec($r[$c] ?? '', $c);
            }
            $up->execute([
                sec_client_enc($pl['nik'], 'nik'), sec_client_enc($pl['npwp'], 'npwp'), sec_client_enc($pl['hp'], 'hp'),
                sec_client_enc($pl['hp2'], 'hp2'), sec_client_enc($pl['alamat'], 'alamat'), sec_client_enc($pl['alamat_proyek'], 'alamat_proyek'),
                sec_blind($pl['nik']), sec_blind($pl['npwp']), sec_blind($pl['hp']), (string)$r['id'],
            ]);
            $n++;
        }
        sec_state_set($db, 'enc_clients_v1', gmdate('Y-m-d\TH:i:s\Z') . ' rows=' . $n);
        da_tx_commit($db);
    } catch (Throwable $e) {
        da_tx_rollback($db);
        throw $e;
    }
    return $n;
}

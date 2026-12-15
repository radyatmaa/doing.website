<?php
/**
 * do/ing architecture — Ringkasan lintas proyek (roll-up perusahaan), hanya-baca.
 * GET ?action=company|finance|hr|pengadaan|administrasi|lapkeu
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function sm_num(mixed $v): float {
    return is_numeric($v) ? (float)$v : 0.0;
}

function sm_str(mixed $v): string {
    return is_scalar($v) ? trim((string)$v) : '';
}

function sm_date(mixed $v): string {
    $s = sm_str($v);
    return preg_match('/^\d{4}-\d{2}-\d{2}/', $s) ? substr($s, 0, 10) : '';
}

function sm_norm(mixed $v): string {
    return mb_strtolower(sm_str($v));
}

function sm_days(string $from, string $to): int {
    return (int)round((strtotime($to . ' 00:00:00 UTC') - strtotime($from . ' 00:00:00 UTC')) / 86400);
}

function sm_approved(array $d): bool {
    return in_array($d['status'] ?? '', ['disetujui', 'aktif'], true);
}

function sm_live(array $d): bool {
    return ($d['status'] ?? '') !== 'dikembalikan';
}

/** Akses deck per divisi: satu aturan dengan da_user_can_deck (db.php). Divisi kosong (non-CEO) = hanya D0. */
function sm_can_deck(array $user, string $deck): bool {
    return da_user_can_deck($user, $deck);
}

/** Proyek yang boleh diakses: kode => data proyek. */
function sm_projects(PDO $db, array $user): array {
    $out = [];
    foreach ($db->query('SELECT code, data_json FROM projects ORDER BY code')->fetchAll() as $r) {
        $p = json_decode((string)$r['data_json'], true);
        $p = is_array($p) ? $p : [];
        $code = (string)($p['code'] ?? $r['code']);
        $isCreator = strcasecmp((string)($p['createdBy'] ?? ''), (string)($user['username'] ?? '')) === 0;
        if (!$isCreator && !da_user_has_project($user, $code)) {
            continue;
        }
        $out[$code] = $p;
    }
    return $out;
}

/** Satu SELECT untuk semua jenis dokumen yang diminta; hasil dikelompokkan per jenis. */
function sm_docs(PDO $db, array $types, array $codes): array {
    $by = array_fill_keys($types, []);
    if (!$types) {
        return $by;
    }
    $ph = implode(',', array_fill(0, count($types), '?'));
    $st = $db->prepare("SELECT id, code, project_code, doc_type, status, data_json FROM docs WHERE doc_type IN ($ph)");
    $st->execute($types);
    $allow = array_flip($codes);
    while ($r = $st->fetch()) {
        $pc = (string)$r['project_code'];
        if ($pc !== '_global' && !isset($allow[$pc])) {
            continue;
        }
        $j = json_decode((string)$r['data_json'], true);
        $data = is_array($j) && is_array($j['data'] ?? null) ? $j['data'] : [];
        $by[(string)$r['doc_type']][] = [
            'id' => (string)$r['id'], 'no' => (string)($j['no'] ?? $r['code']), 'project' => $pc,
            'status' => (string)$r['status'], 'data' => $data,
        ];
    }
    return $by;
}

/** Tagihan dari INV / BIL: [project, no, type, net, paid, outstanding, due, paidDate]. */
function sm_bills(array $inv, array $bil): array {
    $rows = [];
    foreach ($inv as $d) {
        if (!sm_approved($d)) { continue; }
        $x = $d['data'];
        $nilai = sm_num($x['nilai'] ?? 0);
        $tagihan = $nilai + round($nilai * sm_num($x['ppnPct'] ?? 0) / 100);
        $net = $tagihan - round($nilai * sm_num($x['pphPct'] ?? 0) / 100);
        $rows[] = sm_bill_row($d, 'INV', $tagihan, $net);
    }
    foreach ($bil as $d) {
        if (!sm_approved($d)) { continue; }
        $x = $d['data'];
        $net = sm_num($x['neto'] ?? 0);
        $rows[] = sm_bill_row($d, 'BIL', sm_num($x['tagihan'] ?? $net), $net);
    }
    return $rows;
}

function sm_bill_row(array $d, string $type, float $tagihan, float $net): array {
    $x = $d['data'];
    $sb = sm_str($x['statusBayar'] ?? 'Belum');
    $paid = $sb === 'Lunas' ? $net : ($sb === 'Sebagian' ? min($net, sm_num($x['diterima'] ?? 0)) : 0.0);
    return [
        'project' => $d['project'], 'no' => $d['no'], 'type' => $type,
        'tagihan' => $tagihan, 'net' => $net, 'paid' => $paid, 'outstanding' => max(0.0, $net - $paid),
        'due' => sm_date($x['jatuhTempo'] ?? ''), 'paidDate' => sm_date($x['tglBayar'] ?? '') ?: sm_date($x['date'] ?? ''),
        'statusBayar' => $sb,
    ];
}

function sm_cost_by_project(array $byr, array $kas, array $mdr, array $lbr, array $byt = []): array {
    $c = [];
    $add = function (array $docs, string $key) use (&$c) {
        foreach ($docs as $d) {
            if (sm_approved($d)) {
                $c[$d['project']] = ($c[$d['project']] ?? 0) + sm_num($d['data'][$key] ?? 0);
            }
        }
    };
    $add($byr, 'nilai'); $add($kas, 'keluar'); $add($mdr, 'bruto'); $add($lbr, 'total');
    foreach ($byt as $d) {
        if (sm_approved($d)) {
            $v = sm_num($d['data']['bruto'] ?? 0) > 0 ? sm_num($d['data']['bruto']) : sm_num($d['data']['nilai'] ?? 0);
            $c[$d['project']] = ($c[$d['project']] ?? 0) + $v;
        }
    }
    return $c;
}

function sm_proj_meta(string $code, array $p): array {
    return [
        'code' => $code, 'name' => sm_str($p['name'] ?? $code), 'location' => sm_str($p['location'] ?? ''),
        'status' => sm_str($p['status'] ?? 'aktif'), 'stage' => sm_str($p['stage'] ?? ''),
        'start' => sm_date($p['start'] ?? '') ?: null, 'weeks' => (int)sm_num($p['weeks'] ?? 0), 'value' => sm_num($p['value'] ?? 0),
        'archived' => sm_str($p['status'] ?? '') === 'arsip',
    ];
}

/** Tahap tiap jenis izin (nama), salinan IZN_JENIS plus-teknik.js. */
function sm_izn_names(): array {
    return [
        'PBG baru (SIMBG)' => ['Persiapan dokumen (KRK/KKPR, gambar, perhitungan struktur)', 'Permohonan di SIMBG', 'Verifikasi kelengkapan', 'Konsultasi TPA / TPT', 'Pernyataan pemenuhan standar teknis', 'Penetapan retribusi', 'Pembayaran retribusi', 'PBG terbit'],
        'PBG perubahan / renovasi (SIMBG)' => ['Persiapan dokumen (PBG/IMB lama, gambar perubahan)', 'Permohonan di SIMBG', 'Verifikasi kelengkapan', 'Konsultasi TPA / TPT', 'Pernyataan pemenuhan standar teknis', 'Penetapan retribusi', 'Pembayaran retribusi', 'PBG terbit'],
        'SLF (Sertifikat Laik Fungsi)' => ['Pemeriksaan kelaikan oleh pengkaji teknis', 'Surat pernyataan kelaikan', 'Permohonan SLF di SIMBG', 'Verifikasi dinas', 'SLF terbit'],
        'Izin renovasi pengelola cluster / estate' => ['Pengajuan gambar ke pengelola', 'Review & revisi gambar', 'Deposit & jaminan kebersihan', 'Izin kerja / ID pekerja terbit', 'Pengembalian deposit'],
        'Izin lingkungan RT/RW & tetangga' => ['Surat pemberitahuan tetangga', 'Tanda tangan persetujuan', 'Izin RT/RW', 'Selesai'],
        'Izin pemakaian jalan / bongkar muat' => ['Permohonan', 'Survei', 'Izin terbit'],
    ];
}

function sm_izn_row(array $d, string $today): array {
    $x = $d['data'];
    $names = sm_izn_names()[sm_str($x['jenis'] ?? '')] ?? ['Proses', 'Selesai'];
    $total = count($names);
    $idx = array_search($x['tahap'] ?? '', $names, true);
    $idx = $idx === false ? 0 : $idx + 1;
    $done = $idx === $total;
    $target = sm_date($x['target'] ?? '');
    return [
        'project' => $d['project'], 'no' => $d['no'], 'jenis' => sm_str($x['jenis'] ?? ''), 'tahap' => sm_str($x['tahap'] ?? ''),
        'stageIndex' => $idx, 'stageTotal' => $total, 'target' => $target ?: null, 'noReg' => sm_str($x['noReg'] ?? ''),
        'done' => $done, 'overdue' => !$done && $target !== '' && $target < $today,
    ];
}

function sm_action_company(PDO $db, array $user, array $projects): array {
    $today = da_today();
    $fin = sm_can_deck($user, 'D6');
    $tek = sm_can_deck($user, 'D3') || sm_can_deck($user, 'D4');
    $adm = sm_can_deck($user, 'D8');
    $types = ['OPN', 'LH'];
    if ($fin) { array_push($types, 'INV', 'BIL', 'BYR', 'BYT', 'KAS', 'MDR', 'LBR'); }
    if ($tek) { array_push($types, 'RFI', 'HP'); }
    if ($adm) { $types[] = 'IZN'; }
    $docs = sm_docs($db, $types, array_keys($projects));

    // pending: semua dokumen berstatus diajukan / diperiksa
    $pending = [];
    $st = $db->query("SELECT project_code, COUNT(*) AS n FROM docs WHERE status IN ('diajukan','diperiksa') GROUP BY project_code");
    foreach ($st->fetchAll() as $r) { $pending[(string)$r['project_code']] = (int)$r['n']; }

    $bills = $fin ? sm_bills($docs['INV'], $docs['BIL']) : [];
    $billAgg = [];
    foreach ($bills as $b) {
        $a = &$billAgg[$b['project']];
        $a['billed'] = ($a['billed'] ?? 0) + $b['net'];
        $a['paid'] = ($a['paid'] ?? 0) + $b['paid'];
        $a['out'] = ($a['out'] ?? 0) + $b['outstanding'];
        if ($b['due'] !== '' && $b['due'] < $today) { $a['over'] = ($a['over'] ?? 0) + $b['outstanding']; }
        unset($a);
    }
    $cost = $fin ? sm_cost_by_project($docs['BYR'], $docs['KAS'], $docs['MDR'], $docs['LBR'], $docs['BYT']) : [];

    // klien: nama dari registri (hanya Team Leader ke atas), selain itu isian bebas proyek
    $regName = [];
    if (da_tier_level((string)($user['tier'] ?? '')) >= 3) {
        try {
            $has = $db->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='clients'")->fetchColumn();
            if ($has) {
                foreach ($db->query('SELECT nama, projects_json FROM clients ORDER BY nama COLLATE NOCASE')->fetchAll() as $c) {
                    $cp = json_decode((string)$c['projects_json'], true);
                    foreach (is_array($cp) ? $cp : [] as $pc) {
                        $pc = (string)$pc;
                        if (isset($projects[$pc])) { $regName[$pc][] = (string)$c['nama']; }
                    }
                }
            }
        } catch (Throwable $e) { $regName = []; }
    }

    $list = [];
    $tot = ['projects' => 0, 'value' => 0.0, 'billed' => 0.0, 'paid' => 0.0, 'outstanding' => 0.0, 'overdue' => 0.0, 'cost' => 0.0, 'pending' => 0];
    foreach ($projects as $code => $p) {
        $m = sm_proj_meta($code, $p);
        $opn = null;
        foreach ($docs['OPN'] as $d) {
            if ($d['project'] === $code && sm_approved($d)) {
                $dt = sm_date($d['data']['date'] ?? '');
                if ($opn === null || $dt > $opn['date']) { $opn = ['date' => $dt, 'p' => sm_num($d['data']['progress'] ?? 0)]; }
            }
        }
        $lh = null;
        foreach ($docs['LH'] as $d) {
            $dt = sm_date($d['data']['date'] ?? '');
            if ($d['project'] === $code && sm_live($d) && $dt !== '' && ($lh === null || $dt > $lh)) { $lh = $dt; }
        }
        $ba = $billAgg[$code] ?? [];
        $row = $m + [
            'client' => isset($regName[$code]) ? implode(', ', array_slice($regName[$code], 0, 3)) : sm_str($p['client'] ?? ''),
            'progress' => $opn ? $opn['p'] : null,
            'lastOpn' => $opn && $opn['date'] !== '' ? $opn['date'] : null,
            'billed' => $fin ? (float)($ba['billed'] ?? 0) : null,
            'paid' => $fin ? (float)($ba['paid'] ?? 0) : null,
            'outstanding' => $fin ? (float)($ba['out'] ?? 0) : null,
            'overdue' => $fin ? (float)($ba['over'] ?? 0) : null,
            'cost' => $fin ? (float)($cost[$code] ?? 0) : null,
            'pending' => (int)($pending[$code] ?? 0),
            'rfiOpen' => null, 'holdActive' => null, 'permits' => null,
            'lastReport' => $lh,
        ];
        if ($tek) {
            $row['rfiOpen'] = count(array_filter($docs['RFI'], fn($d) => $d['project'] === $code && sm_live($d) && sm_str($d['data']['jawaban'] ?? '') === ''));
            $row['holdActive'] = count(array_filter($docs['HP'], fn($d) => $d['project'] === $code && sm_live($d)
                && !(sm_str($d['data']['hasil'] ?? '') === 'Lolos' && $d['status'] === 'disetujui')));
        }
        if ($adm) {
            $iz = array_values(array_filter($docs['IZN'], fn($d) => $d['project'] === $code && sm_live($d)));
            $row['permits'] = ['total' => count($iz), 'done' => count(array_filter($iz, fn($d) => sm_izn_row($d, $today)['done']))];
        }
        $list[] = $row;
        $tot['projects']++;
        $tot['pending'] += $row['pending'];
        $tot['value'] += $row['value'];
        foreach (['billed', 'paid', 'outstanding', 'overdue', 'cost'] as $k) { $tot[$k] += (float)($row[$k] ?? 0); }
    }
    if (!$fin) { foreach (['billed', 'paid', 'outstanding', 'overdue', 'cost'] as $k) { $tot[$k] = null; } }   // tanpa D6: jangan tampilkan 0 palsu
    return ['ok' => true, 'generated' => da_now(), 'projects' => $list, 'totals' => $tot];
}

function sm_action_finance(PDO $db, array $user, array $projects): array {
    $today = da_today();
    $docs = sm_docs($db, ['INV', 'BIL', 'BYR', 'BYT', 'KAS', 'MDR', 'LBR'], array_keys($projects));
    $bills = sm_bills($docs['INV'], $docs['BIL']);
    $cost = sm_cost_by_project($docs['BYR'], $docs['KAS'], $docs['MDR'], $docs['LBR'], $docs['BYT']);

    $recv = [];
    $per = [];
    foreach ($projects as $code => $p) {
        $per[$code] = sm_proj_meta($code, $p) + ['billed' => 0.0, 'paid' => 0.0, 'outstanding' => 0.0, 'overdue' => 0.0, 'cost' => (float)($cost[$code] ?? 0)];
    }
    $months = [];
    for ($i = 11; $i >= 0; $i--) {
        $months[gmdate('Y-m', strtotime(gmdate('Y-m-01') . " -$i month"))] = ['month' => '', 'in' => 0.0, 'out' => 0.0];
    }
    foreach ($months as $k => &$mm) { $mm['month'] = $k; }
    unset($mm);

    foreach ($bills as $b) {
        $pc = $b['project'];
        if (!isset($per[$pc])) { continue; }
        $overdue = $b['outstanding'] > 0 && $b['due'] !== '' && $b['due'] < $today;
        $per[$pc]['billed'] += $b['net'];
        $per[$pc]['paid'] += $b['paid'];
        $per[$pc]['outstanding'] += $b['outstanding'];
        if ($overdue) { $per[$pc]['overdue'] += $b['outstanding']; }
        if ($b['outstanding'] > 0) {
            $recv[] = [
                'project' => $pc, 'projectName' => $per[$pc]['name'], 'no' => $b['no'], 'type' => $b['type'],
                'net' => $b['net'], 'paid' => $b['paid'], 'outstanding' => $b['outstanding'], 'due' => $b['due'] ?: null,
                'overdue' => $overdue, 'daysLate' => $overdue ? sm_days($b['due'], $today) : 0,
            ];
        }
        $mk = substr($b['paidDate'], 0, 7);
        if ($b['paid'] > 0 && isset($months[$mk])) { $months[$mk]['in'] += $b['paid']; }
    }
    foreach ($docs['BYR'] as $d) {
        $mk = substr(sm_date($d['data']['date'] ?? ''), 0, 7);
        if (sm_approved($d) && isset($months[$mk])) { $months[$mk]['out'] += sm_num($d['data']['nilai'] ?? 0); }
    }
    foreach ($docs['BYT'] as $d) {
        $mk = substr(sm_date($d['data']['date'] ?? ''), 0, 7);
        if (sm_approved($d) && isset($months[$mk])) { $months[$mk]['out'] += sm_num($d['data']['nilai'] ?? 0); }
    }
    foreach ($docs['KAS'] as $d) {
        $mk = substr(sm_date($d['data']['sampai'] ?? ($d['data']['dari'] ?? ($d['data']['date'] ?? ''))), 0, 7);
        if (sm_approved($d) && isset($months[$mk])) { $months[$mk]['out'] += sm_num($d['data']['keluar'] ?? 0); }
    }
    foreach ($docs['MDR'] as $d) {
        $mk = substr(sm_date($d['data']['date'] ?? ''), 0, 7);
        if (sm_approved($d) && isset($months[$mk])) {
            $bayar = array_key_exists('bayar', $d['data']) ? sm_num($d['data']['bayar']) : sm_num($d['data']['bruto'] ?? 0);
            $months[$mk]['out'] += $bayar;
        }
    }
    foreach ($docs['LBR'] as $d) {
        $mk = substr(sm_date($d['data']['date'] ?? ''), 0, 7);
        if (sm_approved($d) && isset($months[$mk])) { $months[$mk]['out'] += sm_num($d['data']['total'] ?? 0); }
    }
    usort($recv, fn($a, $b) => [$b['overdue'], $a['due'] ?? '9999'] <=> [$a['overdue'], $b['due'] ?? '9999']);
    $tot = ['billed' => 0.0, 'paid' => 0.0, 'outstanding' => 0.0, 'overdue' => 0.0, 'cost' => 0.0];
    foreach ($per as $r) { foreach ($tot as $k => $_) { $tot[$k] += $r[$k]; } }
    return ['ok' => true, 'generated' => da_now(), 'receivables' => $recv, 'monthly' => array_values($months),
            'projects' => array_values($per), 'totals' => $tot];
}

function sm_action_hr(PDO $db, array $user, array $projects): array {
    $docs = sm_docs($db, ['KRY', 'PKJ', 'UPH', 'BYT', 'MDR', 'KSB', 'LBR'], array_keys($projects));
    // PKJ = pekerja proyek (per proyek, sudah difilter akses); KRY = registri global lama
    $pkj = array_values(array_filter($docs['PKJ'], fn($d) => sm_live($d) && $d['project'] !== '_global'));
    $kry = array_merge(array_values(array_filter($docs['KRY'], 'sm_live')), $pkj);
    $aktif = 0;
    $byJenis = [];
    foreach ($kry as $d) {
        $st = sm_str($d['data']['statusKerja'] ?? '') ?: 'Aktif';
        if ($st === 'Aktif') { $aktif++; }
        $j = sm_str($d['data']['jenis'] ?? '') ?: 'Lainnya';
        $byJenis[$j] = ($byJenis[$j] ?? 0) + ($st === 'Aktif' ? 1 : 0);
    }
    // kasbon yang sudah dipakai MDR atau BYT (di semua proyek, bukan yang dikembalikan)
    $used = [];
    foreach (array_merge($docs['MDR'], $docs['BYT']) as $d) {
        if (sm_live($d)) { foreach ((array)($d['data']['kasbonIds'] ?? []) as $id) { $used[(string)$id] = true; } }
    }
    $per = [];
    foreach ($projects as $code => $p) {
        $per[$code] = sm_proj_meta($code, $p) + ['uph' => 0.0, 'byt' => 0.0, 'mandorBayar' => 0.0, 'kasbonOpenCount' => 0, 'kasbonOpen' => 0.0, 'lembur' => 0.0, 'workers' => 0];
    }
    foreach ($pkj as $d) {
        if (isset($per[$d['project']]) && (sm_str($d['data']['statusKerja'] ?? '') ?: 'Aktif') === 'Aktif') { $per[$d['project']]['workers']++; }
    }
    foreach ($docs['UPH'] as $d) { if (sm_approved($d) && isset($per[$d['project']])) { $per[$d['project']]['uph'] += sm_num($d['data']['total'] ?? ($d['data']['totalUpah'] ?? 0)); } }
    foreach ($docs['BYT'] as $d) {
        if (sm_approved($d) && isset($per[$d['project']])) {
            $v = sm_num($d['data']['bruto'] ?? 0) > 0 ? sm_num($d['data']['bruto']) : sm_num($d['data']['nilai'] ?? 0);
            $per[$d['project']]['byt'] += $v;
        }
    }
    foreach ($docs['MDR'] as $d) { if (sm_approved($d) && isset($per[$d['project']])) { $per[$d['project']]['mandorBayar'] += sm_num($d['data']['bayar'] ?? 0); } }
    foreach ($docs['LBR'] as $d) { if (sm_approved($d) && isset($per[$d['project']])) { $per[$d['project']]['lembur'] += sm_num($d['data']['total'] ?? 0); } }
    foreach ($docs['KSB'] as $d) {
        if (sm_approved($d) && isset($per[$d['project']]) && !isset($used[$d['id']])) {
            $per[$d['project']]['kasbonOpenCount']++;
            $per[$d['project']]['kasbonOpen'] += sm_num($d['data']['nilai'] ?? 0);
        }
    }
    $tot = ['uph' => 0.0, 'byt' => 0.0, 'mandorBayar' => 0.0, 'kasbonOpenCount' => 0, 'kasbonOpen' => 0.0, 'lembur' => 0.0, 'workers' => 0];
    foreach ($per as $r) { foreach ($tot as $k => $_) { $tot[$k] += $r[$k]; } }
    return ['ok' => true, 'generated' => da_now(),
            'employees' => ['total' => count($kry), 'active' => $aktif, 'byJenis' => (object)$byJenis],
            'projects' => array_values($per), 'totals' => $tot];
}

function sm_action_pengadaan(PDO $db, array $user, array $projects): array {
    $today = da_today();
    $docs = sm_docs($db, ['PO', 'PNR'], array_keys($projects));
    $recvByPo = [];
    foreach ($docs['PNR'] as $d) {
        if (!sm_approved($d)) { continue; }
        $po = sm_str($d['data']['po'] ?? '');
        foreach ((array)($d['data']['items'] ?? []) as $it) {
            $recvByPo[$po][sm_norm($it['nama'] ?? '')] = ($recvByPo[$po][sm_norm($it['nama'] ?? '')] ?? 0) + sm_num($it['volTerima'] ?? 0);
        }
    }
    $per = [];
    foreach ($projects as $code => $p) { $per[$code] = sm_proj_meta($code, $p) + ['count' => 0, 'total' => 0.0]; }
    $ven = [];
    $recv = [];
    $late = [];
    foreach ($docs['PO'] as $d) {
        if (!sm_approved($d) || !isset($per[$d['project']])) { continue; }
        $x = $d['data'];
        $tot = sm_num($x['total'] ?? 0);
        $per[$d['project']]['count']++;
        $per[$d['project']]['total'] += $tot;
        $v = sm_str($x['vendor'] ?? '') ?: '(tanpa vendor)';
        $ven[$v] = ($ven[$v] ?? ['vendor' => $v, 'count' => 0, 'total' => 0.0]);
        $ven[$v]['count']++;
        $ven[$v]['total'] += $tot;
        $ordered = 0.0; $got = 0.0;
        foreach ((array)($x['items'] ?? []) as $it) {
            $q = sm_num($it['vol'] ?? 0);
            $ordered += $q;
            $got += min($q, $recvByPo[$d['id']][sm_norm($it['nama'] ?? '')] ?? 0);
        }
        $kirim = sm_date($x['kirim'] ?? '');
        $full = $ordered > 0 && $got + 1e-9 >= $ordered;
        $row = [
            'project' => $d['project'], 'projectName' => $per[$d['project']]['name'], 'no' => $d['no'], 'vendor' => $v, 'total' => $tot,
            'ordered' => $ordered, 'received' => $got, 'pct' => $ordered > 0 ? round($got / $ordered * 100, 1) : 0.0,
            'kirim' => $kirim ?: null, 'full' => $full,
            'late' => !$full && $kirim !== '' && $kirim < $today,
            'daysLate' => (!$full && $kirim !== '' && $kirim < $today) ? sm_days($kirim, $today) : 0,
        ];
        $recv[] = $row;
        if ($row['late']) { $late[] = $row; }
    }
    usort($ven, fn($a, $b) => $b['total'] <=> $a['total']);
    usort($late, fn($a, $b) => $b['daysLate'] <=> $a['daysLate']);
    $totals = ['count' => 0, 'total' => 0.0, 'late' => count($late)];
    foreach ($per as $r) { $totals['count'] += $r['count']; $totals['total'] += $r['total']; }
    return ['ok' => true, 'generated' => da_now(), 'projects' => array_values($per), 'vendors' => array_values($ven),
            'receiving' => $recv, 'late' => $late, 'totals' => $totals];
}

function sm_action_administrasi(PDO $db, array $user, array $projects): array {
    $today = da_today();
    $docs = sm_docs($db, ['LGL', 'IZN', 'SRT'], array_keys($projects));
    $lgl = [];
    foreach ($docs['LGL'] as $d) {
        $b = sm_date($d['data']['berlaku'] ?? '');
        if (!sm_live($d) || $b === '' || !isset($projects[$d['project']])) { continue; }
        $n = sm_days($today, $b);
        if ($n > 60) { continue; }
        $lgl[] = [
            'project' => $d['project'], 'projectName' => sm_str($projects[$d['project']]['name'] ?? $d['project']), 'no' => $d['no'],
            'jenis' => sm_str($d['data']['jenis'] ?? ''), 'nomor' => sm_str($d['data']['nomor'] ?? ''), 'berlaku' => $b,
            'days' => $n, 'expired' => $n < 0,
        ];
    }
    usort($lgl, fn($a, $b) => $a['days'] <=> $b['days']);
    $per = [];
    foreach ($projects as $code => $p) { $per[$code] = sm_proj_meta($code, $p) + ['permits' => [], 'permitTotal' => 0, 'permitDone' => 0, 'srt' => 0]; }
    foreach ($docs['IZN'] as $d) {
        if (!sm_live($d) || !isset($per[$d['project']])) { continue; }
        $r = sm_izn_row($d, $today);
        $per[$d['project']]['permits'][] = $r;
        $per[$d['project']]['permitTotal']++;
        if ($r['done']) { $per[$d['project']]['permitDone']++; }
    }
    foreach ($docs['SRT'] as $d) { if (sm_live($d) && isset($per[$d['project']])) { $per[$d['project']]['srt']++; } }
    $tot = ['legalAlert' => count($lgl), 'legalExpired' => count(array_filter($lgl, fn($r) => $r['expired'])), 'permitTotal' => 0, 'permitDone' => 0, 'srt' => 0];
    foreach ($per as $r) { $tot['permitTotal'] += $r['permitTotal']; $tot['permitDone'] += $r['permitDone']; $tot['srt'] += $r['srt']; }
    return ['ok' => true, 'generated' => da_now(), 'legal' => $lgl, 'projects' => array_values($per), 'totals' => $tot];
}

/**
 * Laporan keuangan (lapkeu.js): dokumen sumber per proyek yang sudah disetujui, dalam bentuk ringkas
 * (hanya field yang dipakai untuk jurnal otomatis). Pemetaan ke akun dilakukan di lapkeu.js supaya laporan
 * perusahaan dan laporan proyek memakai satu aturan yang sama. Dokumen bertanggal setelah `to` tidak dikirim
 * (PO dan KTR tetap dikirim: tanpa tanggal posting sendiri, dipakai sebagai acuan harga/nilai kontrak).
 * GET ?action=lapkeu&from=YYYY-MM-DD&to=YYYY-MM-DD   (from hanya dikembalikan untuk label; saldo neraca butuh data sejak awal)
 */
function sm_lk_pick(array $x, array $keys): array {
    $o = [];
    foreach ($keys as $k) {
        if (array_key_exists($k, $x)) { $o[$k] = $x[$k]; }
    }
    return $o;
}

function sm_lk_rows(mixed $rows, array $keys): array {
    $out = [];
    foreach (is_array($rows) ? $rows : [] as $r) {
        if (is_array($r)) { $out[] = sm_lk_pick($r, $keys); }
    }
    return $out;
}

function sm_action_lapkeu(PDO $db, array $user, array $projects): array {
    $to = sm_date($_GET['to'] ?? '') ?: da_today();
    $from = sm_date($_GET['from'] ?? '');
    $spec = [   // jenis => [field yang dikirim, field tanggal posting ('' = tanpa filter tanggal)]
        'INV' => [['date', 'nilai', 'ppnPct', 'pphPct', 'statusBayar', 'diterima', 'tglBayar'], 'date'],
        'BIL' => [['mode', 'date', 'bruto', 'potDp', 'potRet', 'dpp', 'ppn', 'tagihan', 'pph', 'neto', 'statusBayar', 'diterima', 'tglBayar', 'tax'], 'date'],
        'BYR' => [['date', 'kategori', 'po', 'uph', 'nilai'], 'date'],
        'BYT' => [['date', 'skema', 'seksi', 'uph', 'bruto', 'potKasbon', 'potRetensi', 'nilai'], 'date'],
        'KAS' => [['dari', 'sampai', 'isi', 'rows'], 'dari'],
        'MDR' => [['date', 'bruto', 'ret', 'kasbon', 'bayar'], 'date'],
        'LBR' => [['date', 'total'], 'date'],
        'KSB' => [['date', 'nilai'], 'date'],
        'UPH' => [['date', 'week', 'total'], 'date'],
        'PO'  => [['date', 'subtotal', 'total', 'items'], ''],
        'PNR' => [['date', 'po', 'items'], 'date'],
        'KTR' => [['nilai', 'tanggal'], ''],
        'CCO' => [['date', 'total'], 'date'],
        'OPN' => [['date', 'progress'], 'date'],
        'BA'  => [['date', 'jenis'], 'date'],
    ];
    $docs = sm_docs($db, array_keys($spec), array_keys($projects));
    $per = [];
    foreach ($projects as $code => $p) {
        $per[$code] = sm_proj_meta($code, $p) + ['scope' => sm_str($p['scope'] ?? ''), 'docs' => (object)[]];
    }
    $count = 0;
    foreach ($spec as $type => [$keys, $dateKey]) {
        foreach ($docs[$type] as $d) {
            if (!isset($per[$d['project']]) || !sm_approved($d)) { continue; }
            $x = $d['data'];
            if ($dateKey !== '') {
                $dt = sm_date($x[$dateKey] ?? '');
                if ($dt !== '' && $dt > $to) { continue; }
            }
            $o = sm_lk_pick($x, $keys);
            if (isset($o['rows'])) { $o['rows'] = sm_lk_rows($o['rows'], ['tgl', 'kategori', 'nilai']); }
            if (isset($o['items'])) { $o['items'] = sm_lk_rows($o['items'], ['nama', 'vol', 'harga', 'jumlah', 'volTerima']); }
            if (isset($o['tax'])) { $o['tax'] = is_array($o['tax']) ? sm_lk_pick($o['tax'], ['pengguna']) : []; }
            $bucket = (array)$per[$d['project']]['docs'];
            $bucket[$type][] = ['id' => $d['id'], 'no' => $d['no'], 'type' => $type, 'status' => $d['status'], 'data' => $o];
            $per[$d['project']]['docs'] = (object)$bucket;
            $count++;
        }
    }
    return ['ok' => true, 'generated' => da_now(), 'from' => $from ?: null, 'to' => $to, 'docCount' => $count, 'projects' => array_values($per)];
}

/* ---------------- entry ---------------- */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    da_json(['ok' => false, 'message' => 'Metode tidak didukung.'], 405);
}
$user = da_require_auth();
$action = (string)($_GET['action'] ?? 'company');
$decks = ['company' => 'D0', 'finance' => 'D6', 'hr' => 'D7', 'pengadaan' => 'D5', 'administrasi' => 'D8', 'lapkeu' => 'D6'];
if (!isset($decks[$action])) {
    da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}
if (!sm_can_deck($user, $decks[$action])) {
    da_json(['ok' => false, 'message' => 'Anda tidak memiliki akses ke ringkasan ini.'], 403);
}
try {
    $db = da_db();
    $projects = sm_projects($db, $user);
    $fn = 'sm_action_' . $action;
    da_json($fn($db, $user, $projects));
} catch (Throwable $e) {
    error_log('summary.php: ' . $e->getMessage());
    da_json(['ok' => false, 'message' => 'Gagal menyusun ringkasan.'], 500);
}

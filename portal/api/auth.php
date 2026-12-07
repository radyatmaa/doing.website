<?php
/**
 * do/ing architecture — Server-side Portal Auth & User Management API (SQLite WAL + Argon2id)
 * Sesi HttpOnly/SameSite=Lax/Secure, CSRF token, GD CAPTCHA HMAC, rate-limit brute-force,
 * serta manajemen akun & sinkron Tim Studio (/studio/).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';

da_api_headers('application/json; charset=utf-8');
da_session_start();

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $sessUser = $_SESSION['da_user'] ?? null;
    $exp = (int)($_SESSION['da_exp'] ?? 0);
    if (is_array($sessUser) && !empty($sessUser['username']) && $exp > time()) {
        $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
        $st->execute([(string)$sessUser['username']]);
        $row = $st->fetch();
        if ($row && (int)$row['approved'] === 1 && (int)$row['active'] === 1) {
            $pub = da_user_public($row);
            $_SESSION['da_user'] = $pub;
            da_json([
                'ok'         => true,
                'serverMode' => true,
                'user'       => $pub,
                'csrf'       => da_csrf_token(),
            ]);
        }
    }
    da_json(['ok' => false, 'serverMode' => true]);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
$action = (string)($in['action'] ?? 'login');

/* ---------------- 1. Login (tidak butuh sesi sebelumnya) ---------------- */
if ($action === 'login') {
    if (trim((string)($in['website'] ?? '')) !== '') {
        da_json(['ok' => false, 'message' => 'Permintaan ditolak.'], 400);
    }

    $ip = da_client_ip();
    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');

    $waitIp = da_login_rate_check($db, 'login_ip:' . $ip);
    $waitUser = $username !== '' ? da_login_rate_check($db, 'login:' . $ip . ':' . strtolower($username)) : null;
    $wait = max((int)$waitIp, (int)$waitUser);
    if ($wait > 0) {
        da_json([
            'ok'         => false,
            'locked'     => true,
            'retryAfter' => $wait,
            'message'    => 'Terlalu banyak percobaan gagal. Coba lagi dalam ' . ceil($wait / 60) . ' menit.',
        ], 429);
    }

    // Verifikasi CAPTCHA sekali pakai (HMAC-signed di $_SESSION['da_captchas'])
    $capAns = trim((string)($in['captcha'] ?? ''));
    $capTok = (string)($in['captchaToken'] ?? '');
    $capStore = ($capTok !== '' && isset($_SESSION['da_captchas'][$capTok])) ? $_SESSION['da_captchas'][$capTok] : null;
    if ($capTok !== '') {
        unset($_SESSION['da_captchas'][$capTok]);
    }
    $capSecret = (string)($_SESSION['da_cap_secret'] ?? '');

    if (!is_array($capStore) || (int)($capStore['exp'] ?? 0) < time() || $capSecret === '') {
        da_json([
            'ok'           => false,
            'captchaError' => true,
            'message'      => 'Kode verifikasi kedaluwarsa. Muat ulang kode lalu coba lagi.',
        ], 400);
    }

    $expectedHash = (string)($capStore['hash'] ?? '');
    $nonce = (string)($capStore['nonce'] ?? '');
    $calcHash = hash_hmac('sha256', strtoupper($capAns) . '|' . $nonce . '|' . $capTok, $capSecret);
    if ($capAns === '' || $expectedHash === '' || !hash_equals($expectedHash, $calcHash)) {
        da_json([
            'ok'           => false,
            'captchaError' => true,
            'message'      => 'Kode verifikasi (CAPTCHA) salah. Silakan coba lagi.',
        ], 400);
    }

    if ($username === '' || $password === '') {
        da_json(['ok' => false, 'message' => 'Nama pengguna dan kata sandi wajib diisi.'], 400);
    }

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$username]);
    $match = $st->fetch();

    $hashToVerify = $match ? (string)$match['pass_hash'] : da_dummy_hash();
    $pwOk = password_verify($password, $hashToVerify);

    if (!$match || !$pwOk) {
        $l1 = da_login_rate_record($db, 'login_ip:' . $ip, false, 25, 900);
        $l2 = da_login_rate_record($db, 'login:' . $ip . ':' . strtolower($username), false, 10, 900);
        $lock = max((int)$l1, (int)$l2);
        da_audit($db, $username, 'Login gagal', $username);
        if ($lock > 0) {
            da_json([
                'ok'         => false,
                'locked'     => true,
                'retryAfter' => $lock,
                'message'    => 'Terlalu banyak percobaan gagal. Akun dikunci sementara selama ' . ceil($lock / 60) . ' menit.',
            ], 429);
        }
        da_json(['ok' => false, 'message' => 'Nama pengguna atau kata sandi salah.'], 401);
    }

    $status = (string)($match['status'] ?? '');
    if ((int)$match['approved'] === 0) {
        if ($status === 'rejected') {
            da_json(['ok' => false, 'message' => 'Pengajuan akun ini ditolak oleh CEO.'], 403);
        }
        da_json(['ok' => false, 'pending' => true, 'message' => 'Akun ini masih menunggu persetujuan CEO.'], 403);
    }
    if ((int)$match['active'] !== 1) {
        da_json(['ok' => false, 'message' => 'Akun ini dinonaktifkan. Hubungi CEO atau Head divisi.'], 403);
    }

    if (password_needs_rehash((string)$match['pass_hash'], da_password_algo())) {
        $db->prepare('UPDATE users SET pass_hash = ?, updated_at = ? WHERE username = ?')
           ->execute([da_hash_password($password), da_now(), $match['username']]);
    }

    da_login_rate_record($db, 'login_ip:' . $ip, true);
    da_login_rate_record($db, 'login:' . $ip . ':' . strtolower($username), true);

    session_regenerate_id(true);
    $pub = da_user_public($match);
    $csrf = bin2hex(random_bytes(24));
    $_SESSION['da_user'] = $pub;
    $_SESSION['da_csrf'] = $csrf;
    $_SESSION['da_exp']  = time() + 28800;

    da_audit($db, $pub['username'], 'Masuk', 'Login server berhasil');

    da_json([
        'ok'         => true,
        'serverMode' => true,
        'user'       => $pub,
        'csrf'       => $csrf,
    ]);
}

/* ---------------- Semua aksi lain wajib terautentikasi + CSRF ---------------- */
$me = da_require_auth();
da_verify_csrf(isset($in['csrf']) ? (string)$in['csrf'] : null);

function da_can_manage_user(array $actor, array $target): bool {
    if (strcasecmp((string)$actor['username'], (string)$target['username']) === 0) {
        return false;
    }
    $actorLv = da_tier_level((string)$actor['tier']);
    if ($actorLv >= 5) {
        return true;
    }
    if ($actorLv === 4) {
        $targetLv = da_tier_level((string)$target['tier']);
        if ($targetLv >= 4) {
            return false;
        }
        $aDiv = trim((string)($actor['division'] ?? ''));
        $tDiv = trim((string)($target['division'] ?? ''));
        return $aDiv === '' || strcasecmp($aDiv, $tDiv) === 0;
    }
    return false;
}

function da_active_ceo_count(PDO $db): int {
    return (int)$db->query("SELECT COUNT(*) FROM users WHERE LOWER(tier) = 'ceo' AND approved = 1 AND active = 1")->fetchColumn();
}

/* ---------------- 2. Logout ---------------- */
if ($action === 'logout') {
    da_audit($db, $me['username'], 'Keluar', '');
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    da_json(['ok' => true]);
}

/* ---------------- 3. Ganti kata sandi mandiri ---------------- */
if ($action === 'change_password') {
    $curPw = (string)($in['currentPassword'] ?? '');
    $newPw = (string)($in['newPassword'] ?? '');
    if (strlen($newPw) < 8) {
        da_json(['ok' => false, 'message' => 'Kata sandi baru minimal 8 karakter.'], 400);
    }
    if (strcasecmp($newPw, $me['username']) === 0) {
        da_json(['ok' => false, 'message' => 'Kata sandi baru tidak boleh sama dengan nama pengguna.'], 400);
    }

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$me['username']]);
    $row = $st->fetch();
    if (!$row || !password_verify($curPw, (string)$row['pass_hash'])) {
        da_json(['ok' => false, 'message' => 'Kata sandi saat ini salah.'], 403);
    }

    $now = da_now();
    $db->prepare('UPDATE users SET pass_hash = ?, must_change_pass = 0, updated_at = ? WHERE username = ?')
       ->execute([da_hash_password($newPw), $now, $row['username']]);

    $st->execute([$row['username']]);
    $updated = da_user_public($st->fetch());
    $_SESSION['da_user'] = $updated;
    da_audit($db, $me['username'], 'Ganti kata sandi', 'Pembaruan kata sandi mandiri');

    da_json([
        'ok'      => true,
        'user'    => $updated,
        'message' => 'Kata sandi berhasil diperbarui.',
    ]);
}

/* ---------------- 4. Daftar pengguna ---------------- */
if ($action === 'list_users') {
    da_json([
        'ok'    => true,
        'users' => da_all_users($db, $me),
    ]);
}

/* ---------------- 5. Buat / ajukan akun baru ---------------- */
if ($action === 'create_user') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh membuat akun.'], 403);
    }

    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');
    $name = trim((string)($in['name'] ?? $in['fullname'] ?? ''));
    $tier = trim((string)($in['tier'] ?? 'Staff'));
    $division = trim((string)($in['division'] ?? ''));
    $showOnStudio = !empty($in['showOnStudio']) ? 1 : 0;
    $studioRole = trim((string)($in['studioRole'] ?? ''));
    $studioBio = trim((string)($in['studioBio'] ?? ''));
    $rawStudioPhoto = trim((string)($in['studioPhoto'] ?? ''));
    $studioPhoto = ($rawStudioPhoto !== '' && da_safe_img_url($rawStudioPhoto)) ? $rawStudioPhoto : '';

    if (!preg_match('/^[A-Za-z0-9_.-]{3,32}$/', $username)) {
        da_json(['ok' => false, 'message' => 'Nama pengguna harus 3–32 karakter (huruf, angka, titik, minus, garis bawah).'], 400);
    }
    if (strlen($password) < 8) {
        da_json(['ok' => false, 'message' => 'Kata sandi minimal 8 karakter.'], 400);
    }
    $targetLv = da_tier_level($tier);
    if ($targetLv < 1) {
        da_json(['ok' => false, 'message' => 'Tingkat (tier) akun tidak dikenal.'], 400);
    }

    if ($actorLv === 4) {
        if ($targetLv >= 4) {
            da_json(['ok' => false, 'message' => 'Head tidak boleh membuat akun tingkat CEO atau Head.'], 403);
        }
        $myDiv = trim((string)($me['division'] ?? ''));
        if ($myDiv !== '' && strcasecmp($myDiv, $division) !== 0) {
            da_json(['ok' => false, 'message' => 'Head hanya boleh mengajukan akun di divisinya sendiri (' . $myDiv . ').'], 403);
        }
        $division = $myDiv !== '' ? $myDiv : $division;
    }

    if (strtolower($tier) === 'ceo') {
        $division = '';
        $projects = ['*'];
    } else {
        $rawProj = $in['projects'] ?? ['*'];
        $projects = is_array($rawProj) ? array_values(array_unique(array_filter(array_map('strval', $rawProj), static fn($v) => $v !== ''))) : ['*'];
        if (empty($projects)) {
            $projects = [];
        }
    }

    $chk = $db->prepare('SELECT 1 FROM users WHERE username = ? LIMIT 1');
    $chk->execute([$username]);
    if ($chk->fetchColumn()) {
        da_json(['ok' => false, 'message' => 'Nama pengguna sudah dipakai.'], 409);
    }

    $isCEO = $actorLv >= 5;
    $approved = $isCEO ? (array_key_exists('approved', $in) && !$in['approved'] ? 0 : 1) : 0;
    $active = $approved === 1 ? 1 : 0;
    $status = $approved === 1 ? 'active' : 'pending';
    $now = da_now();

    $db->prepare('
        INSERT INTO users (
            username, name, pass_hash, tier, division, projects_json,
            approved, active, must_change_pass, show_on_studio,
            studio_role, studio_bio, studio_photo, status, created_by, approved_by,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $username,
        $name !== '' ? $name : $username,
        da_hash_password($password),
        $tier,
        $division,
        json_encode($projects, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        $approved,
        $active,
        $showOnStudio,
        $studioRole,
        $studioBio,
        $studioPhoto,
        $status,
        $me['username'],
        $approved === 1 ? $me['username'] : '',
        $now,
        $now,
    ]);

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$username]);
    $createdRow = $st->fetch();

    if ($approved === 1 && $active === 1 && $showOnStudio === 1) {
        da_sync_user_to_studio($db, $createdRow, $me['username'], true);
    }

    if ($status === 'pending') {
        $ceos = $db->query("SELECT username FROM users WHERE LOWER(tier) = 'ceo' AND approved = 1 AND active = 1")->fetchAll();
        $nIns = $db->prepare('
            INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $label = $tier . ($division !== '' ? ' · ' . $division : '');
        foreach ($ceos as $c) {
            $nid = 'n-' . bin2hex(random_bytes(8));
            $txt = $me['name'] . ' mengajukan akun ' . $username . ' (' . $label . '), menunggu persetujuan Anda';
            $meta = json_encode([
                'from'     => $me['username'],
                'fromName' => $me['name'],
                'type'     => 'akun',
                'project'  => '_global',
            ], JSON_UNESCAPED_UNICODE);
            $nIns->execute([$nid, (string)$c['username'], $txt, '', 'akses/#persetujuan', '[]', $meta, $now]);
        }
    }

    da_audit($db, $me['username'], $status === 'pending' ? 'Ajukan akun' : 'Buat akun', $username, ['tier' => $tier, 'division' => $division]);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($createdRow),
        'users'   => da_all_users($db, $me),
        'message' => $status === 'pending'
            ? "Pengajuan akun {$username} terkirim. Akun aktif setelah disetujui CEO."
            : "Akun {$username} berhasil dibuat dan langsung aktif.",
    ]);
}

/* ---------------- 6. Setujui / tolak pengajuan akun (CEO) ---------------- */
if ($action === 'approve_user') {
    if (da_tier_level((string)$me['tier']) < 5) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat menyetujui atau menolak akun.'], 403);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $approve = !array_key_exists('approve', $in) || (bool)$in['approve'];

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }

    $now = da_now();
    if ($approve) {
        $db->prepare("UPDATE users SET approved = 1, active = 1, status = 'active', approved_by = ?, updated_at = ? WHERE username = ?")
           ->execute([$me['username'], $now, $row['username']]);
    } else {
        $db->prepare("UPDATE users SET approved = 0, active = 0, status = 'rejected', show_on_studio = 0, approved_by = ?, updated_at = ? WHERE username = ?")
           ->execute([$me['username'], $now, $row['username']]);
    }

    $st->execute([$row['username']]);
    $updatedRow = $st->fetch();

    if ($approve && (int)$updatedRow['show_on_studio'] === 1) {
        da_sync_user_to_studio($db, $updatedRow, $me['username'], true);
    } elseif (!$approve) {
        da_remove_user_from_studio($db, (string)$updatedRow['username'], $me['username']);
    }

    if (!empty($row['created_by']) && strcasecmp((string)$row['created_by'], $me['username']) !== 0 && $row['created_by'] !== 'sistem') {
        $nid = 'n-' . bin2hex(random_bytes(8));
        $txt = 'Pengajuan akun ' . $row['username'] . ($approve ? ' disetujui ' : ' ditolak ') . $me['name'];
        $meta = json_encode(['from' => $me['username'], 'fromName' => $me['name'], 'type' => 'akun', 'project' => '_global'], JSON_UNESCAPED_UNICODE);
        $db->prepare('INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
           ->execute([$nid, (string)$row['created_by'], $txt, '', 'akses/', '[]', $meta, $now]);
    }

    da_audit($db, $me['username'], $approve ? 'Setujui akun' : 'Tolak akun', (string)$row['username']);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($updatedRow),
        'users'   => da_all_users($db, $me),
        'message' => 'Akun ' . $row['username'] . ($approve ? ' disetujui.' : ' ditolak.'),
    ]);
}

/* ---------------- 7. Aktifkan / nonaktifkan akun ---------------- */
if ($action === 'toggle_user') {
    if (da_tier_level((string)$me['tier']) < 4) {
        da_json(['ok' => false, 'message' => 'Tidak berwenang mengelola akun.'], 403);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if (!da_can_manage_user($me, $row)) {
        da_json(['ok' => false, 'message' => 'Anda tidak berwenang mengubah status akun ini.'], 403);
    }

    $nextActive = array_key_exists('active', $in) ? ((bool)$in['active'] ? 1 : 0) : ((int)$row['active'] === 1 ? 0 : 1);
    if ($nextActive === 0 && strtolower((string)$row['tier']) === 'ceo' && da_active_ceo_count($db) <= 1) {
        da_json(['ok' => false, 'message' => 'Harus ada minimal satu CEO aktif.'], 400);
    }

    $now = da_now();
    $nextStatus = $nextActive === 1 ? 'active' : 'inactive';
    $nextStudio = $nextActive === 0 ? 0 : (int)$row['show_on_studio'];

    $db->prepare('UPDATE users SET active = ?, status = ?, show_on_studio = ?, updated_at = ? WHERE username = ?')
       ->execute([$nextActive, $nextStatus, $nextStudio, $now, $row['username']]);

    $st->execute([$row['username']]);
    $updatedRow = $st->fetch();

    if ($nextActive === 0 && (int)$row['show_on_studio'] === 1) {
        da_sync_user_to_studio($db, $updatedRow, $me['username'], false);
    }

    da_audit($db, $me['username'], $nextActive === 1 ? 'Aktifkan akun' : 'Nonaktifkan akun', (string)$row['username']);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($updatedRow),
        'users'   => da_all_users($db, $me),
        'message' => 'Akun ' . $row['username'] . ($nextActive === 1 ? ' diaktifkan.' : ' dinonaktifkan.'),
    ]);
}

/* ---------------- 8. Reset kata sandi pengguna lain ---------------- */
if ($action === 'reset_password') {
    if (da_tier_level((string)$me['tier']) < 4) {
        da_json(['ok' => false, 'message' => 'Tidak berwenang mereset kata sandi.'], 403);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $newPw = (string)($in['newPassword'] ?? $in['password'] ?? '');
    if (strlen($newPw) < 8) {
        da_json(['ok' => false, 'message' => 'Kata sandi baru minimal 8 karakter.'], 400);
    }

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if (!da_can_manage_user($me, $row)) {
        da_json(['ok' => false, 'message' => 'Anda tidak berwenang mereset kata sandi akun ini.'], 403);
    }

    $now = da_now();
    $db->prepare('UPDATE users SET pass_hash = ?, must_change_pass = 1, updated_at = ? WHERE username = ?')
       ->execute([da_hash_password($newPw), $now, $row['username']]);

    $st->execute([$row['username']]);
    $updatedRow = $st->fetch();
    da_audit($db, $me['username'], 'Reset kata sandi', (string)$row['username']);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($updatedRow),
        'users'   => da_all_users($db, $me),
        'message' => 'Kata sandi ' . $row['username'] . ' berhasil direset.',
    ]);
}

/* ---------------- 9. Hapus akun ---------------- */
if ($action === 'delete_user') {
    if (da_tier_level((string)$me['tier']) < 4) {
        da_json(['ok' => false, 'message' => 'Tidak berwenang menghapus akun.'], 403);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if (!da_can_manage_user($me, $row)) {
        da_json(['ok' => false, 'message' => 'Anda tidak berwenang menghapus akun ini.'], 403);
    }
    if (strtolower((string)$row['tier']) === 'ceo' && (int)$row['active'] === 1 && (int)$row['approved'] === 1 && da_active_ceo_count($db) <= 1) {
        da_json(['ok' => false, 'message' => 'Harus ada minimal satu CEO aktif.'], 400);
    }

    $db->prepare('DELETE FROM users WHERE username = ?')->execute([$row['username']]);
    da_remove_user_from_studio($db, (string)$row['username'], $me['username']);
    da_audit($db, $me['username'], 'Hapus akun', (string)$row['username']);

    da_json([
        'ok'      => true,
        'users'   => da_all_users($db, $me),
        'message' => 'Akun ' . $row['username'] . ' dihapus.',
    ]);
}

/* ---------------- 10. Tampilkan / sembunyikan karyawan di halaman Studio publik ---------------- */
if ($action === 'toggle_studio') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh mengatur tampilan tim di Studio.'], 403);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if ((int)$row['active'] !== 1 || (int)$row['approved'] !== 1) {
        da_json(['ok' => false, 'message' => 'Hanya akun aktif yang dapat ditampilkan di halaman Studio.'], 400);
    }
    if ($actorLv === 4) {
        $isSelf = strcasecmp((string)$me['username'], (string)$row['username']) === 0;
        $sameDiv = trim((string)($me['division'] ?? '')) === '' || strcasecmp((string)$me['division'], (string)($row['division'] ?? '')) === 0;
        if (!$isSelf && !$sameDiv) {
            da_json(['ok' => false, 'message' => 'Head hanya boleh mengatur profil anggota divisinya sendiri.'], 403);
        }
    }

    $show = array_key_exists('showOnStudio', $in) ? (bool)$in['showOnStudio'] : ((int)$row['show_on_studio'] !== 1);
    $studioRole = array_key_exists('studioRole', $in) ? trim((string)$in['studioRole']) : (string)$row['studio_role'];
    $studioBio  = array_key_exists('studioBio', $in)  ? trim((string)$in['studioBio'])  : (string)$row['studio_bio'];
    $studioPhoto = array_key_exists('studioPhoto', $in) ? trim((string)$in['studioPhoto']) : (string)$row['studio_photo'];
    if (!da_safe_img_url($studioPhoto)) {
        da_json(['ok' => false, 'message' => 'Format URL foto profil tidak valid.'], 400);
    }

    $now = da_now();
    $db->prepare('UPDATE users SET show_on_studio = ?, studio_role = ?, studio_bio = ?, studio_photo = ?, updated_at = ? WHERE username = ?')
       ->execute([$show ? 1 : 0, $studioRole, $studioBio, $studioPhoto, $now, $row['username']]);

    $st->execute([$row['username']]);
    $updatedRow = $st->fetch();
    da_sync_user_to_studio($db, $updatedRow, $me['username'], $show);
    da_audit($db, $me['username'], $show ? 'Tampilkan di Studio' : 'Sembunyikan dari Studio', (string)$row['username']);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($updatedRow),
        'users'   => da_all_users($db, $me),
        'message' => $updatedRow['name'] . ($show ? ' ditampilkan di halaman /studio/.' : ' disembunyikan dari halaman /studio/.'),
    ]);
}

/* ---------------- 11. Simpan urutan menu sidebar per pengguna ---------------- */
if ($action === 'save_nav_order') {
    $raw = $in['navOrder'] ?? null;
    if (!is_array($raw)) {
        da_json(['ok' => false, 'message' => 'Format urutan menu tidak valid.'], 400);
    }
    $cleanList = function ($arr): array {
        if (!is_array($arr)) return [];
        $out = [];
        $seen = [];
        foreach ($arr as $item) {
            if (!is_string($item)) continue;
            $k = trim($item);
            if ($k === '' || strlen($k) > 80 || !preg_match('/^[a-zA-Z0-9._:\/-]+$/', $k)) continue;
            if (isset($seen[$k])) continue;
            $seen[$k] = true;
            $out[] = $k;
            if (count($out) >= 48) break;
        }
        return $out;
    };
    $clean = [
        'co'        => $cleanList($raw['co'] ?? []),
        'proj'      => $cleanList($raw['proj'] ?? []),
        'projects'  => $cleanList($raw['projects'] ?? []),
        'updatedAt' => is_numeric($raw['updatedAt'] ?? null) ? (int)$raw['updatedAt'] : (int)round(microtime(true) * 1000),
    ];
    if (empty($clean['co']) && empty($clean['proj']) && empty($clean['projects'])) {
        $clean = [];
    }
    $now = da_now();
    $db->prepare('UPDATE users SET nav_order_json = ?, updated_at = ? WHERE username = ?')
       ->execute([json_encode($clean, JSON_UNESCAPED_SLASHES), $now, $me['username']]);

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$me['username']]);
    $updated = da_user_public($st->fetch());
    $_SESSION['da_user'] = $updated;

    da_json([
        'ok'       => true,
        'navOrder' => $clean,
        'user'     => $updated,
    ]);
}

da_json(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);

<?php
/**
 * do/ing architecture — Server-side Portal Auth & User Management API (SQLite WAL + Argon2id)
 * Sesi HttpOnly/SameSite=Lax/Secure, CSRF token, GD CAPTCHA HMAC, batas percobaan per IP & per akun,
 * 2FA TOTP (RFC 6238) + kode cadangan, versi sesi (keluarkan sesi lain), kebijakan kata sandi,
 * serta manajemen akun & sinkron Tim Studio (/studio/).
 */
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/crypto.php';

da_api_headers('application/json; charset=utf-8');
da_session_start();

$db = da_db();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

/** Opsi organisasi dinamis (divisi, pemetaan dek per divisi, & daftar role pekerjaan). */
function da_org_options_payload(PDO $db): array {
    return [
        'divisions'     => da_divisions_all($db),
        'divisionDecks' => da_division_decks_map($db),
        'jobRoles'      => da_job_roles_all($db),
    ];
}

/** Data akun untuk klien: profil publik + keadaan terbatas (wajib ganti sandi / pasang 2FA). */
function da_me_payload(PDO $db, array $row): array {
    $pub = da_user_public($row);
    if (($pub['studioPhoto'] ?? '') === '') {
        $unLow = strtolower((string)($row['username'] ?? ''));
        $specialId = $unLow === 'bonaventura' ? 'tim-1' : ($unLow === 'radyaadyatma' ? 'tim-2' : '');
        try {
            foreach ($db->query("SELECT id, data_json FROM cms_items WHERE kind = 'tim'")->fetchAll() as $tr) {
                $td = json_decode((string)$tr['data_json'], true);
                if (!is_array($td) || empty($td['photo']) || !is_string($td['photo'])) {
                    continue;
                }
                $acc = strtolower(trim((string)($td['accountUsername'] ?? '')));
                $tid = strtolower((string)$tr['id']);
                if ($acc === $unLow || ($specialId !== '' && $tid === $specialId) || $tid === 'emp-' . $unLow || $tid === 'tim-acc-' . $unLow) {
                    $pub['studioPhoto'] = $td['photo'];
                    break;
                }
            }
        } catch (Throwable $e) {
        }
    }
    $pub['needsProfilePhoto'] = trim((string)($pub['studioPhoto'] ?? '')) === '';
    $r = da_restriction($db, $row);
    $pub['mustChangePass'] = $r['mustChangePass'];
    $pub['need2faSetup'] = $r['need2faSetup'];
    $pub['twofaRequired'] = da_twofa_required($db, $row);
    return $pub;
}

function da_user_row(PDO $db, string $username): ?array {
    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$username]);
    $row = $st->fetch();
    return $row ?: null;
}

if ($method === 'GET') {
    [$row, $why, $code] = da_session_row($db);
    if ($row) {
        $pub = da_me_payload($db, $row);
        $_SESSION['da_user'] = da_user_public($row);
        da_json([
            'ok'         => true,
            'serverMode' => true,
            'user'       => $pub,
            'restricted' => $pub['mustChangePass'] || $pub['need2faSetup'],
            'csrf'       => da_csrf_token(),
            'orgOptions' => da_org_options_payload($db),
        ]);
    }
    $hadSession = is_array($_SESSION['da_user'] ?? null);
    if ($hadSession) {
        da_session_kill();
    }
    $out = [
        'ok'         => false,
        'serverMode' => true,
        'orgOptions' => da_org_options_payload($db),
    ];
    if ($hadSession) {
        $out['authError'] = true;
        $out['reason'] = $code;
        $out['message'] = $why;
    }
    da_json($out);
}

if ($method !== 'POST') {
    da_json(['ok' => false, 'message' => 'Metode tidak diizinkan.'], 405);
}

$in = da_read_json();
$action = (string)($in['action'] ?? 'login');

/** Buat sesi setelah semua faktor lolos (sandi + CAPTCHA, lalu 2FA bila aktif). */
function da_complete_login(PDO $db, array $row, string $how): never {
    $ip = da_client_ip();
    $uLow = strtolower((string)$row['username']);
    da_login_rate_record($db, 'login_ip:' . $ip, true);
    da_login_rate_record($db, 'login:' . $ip . ':' . $uLow, true);
    da_acct_success($db, (string)$row['username']);

    unset($_SESSION['da_2fa_pending']);
    session_regenerate_id(true);
    $csrf = bin2hex(random_bytes(24));
    $now = time();
    $_SESSION['da_user'] = da_user_public($row);
    $_SESSION['da_csrf'] = $csrf;
    $_SESSION['da_exp']  = $now + DA_SESSION_MAX;
    $_SESSION['da_last'] = $now;
    $_SESSION['da_sv']   = (int)($row['session_ver'] ?? 1);

    da_audit($db, (string)$row['username'], 'Masuk', $how);

    $pub = da_me_payload($db, $row);
    da_json([
        'ok'         => true,
        'serverMode' => true,
        'user'       => $pub,
        'restricted' => $pub['mustChangePass'] || $pub['need2faSetup'],
        'csrf'       => $csrf,
        'orgOptions' => da_org_options_payload($db),
    ]);
}

function da_locked_response(int $sec): never {
    da_json([
        'ok'         => false,
        'locked'     => true,
        'retryAfter' => $sec,
        'message'    => da_lock_message($sec),
    ], 429);
}

/* ---------------- 1. Login (tidak butuh sesi sebelumnya) ---------------- */
if ($action === 'login') {
    if (trim((string)($in['website'] ?? '')) !== '') {
        da_json(['ok' => false, 'message' => 'Permintaan ditolak.'], 400);
    }

    $ip = da_client_ip();
    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');
    unset($_SESSION['da_2fa_pending'], $_SESSION['da_trust_id']);

    // Batas per IP, per IP+nama, dan per akun (lintas IP). Nama yang tidak ada diperlakukan sama.
    $waitIp = da_login_rate_check($db, 'login_ip:' . $ip);
    $waitUser = $username !== '' ? da_login_rate_check($db, 'login:' . $ip . ':' . strtolower($username)) : null;
    $waitAcct = da_acct_locked($db, $username);
    $wait = max((int)$waitIp, (int)$waitUser, $waitAcct);
    if ($wait > 0) {
        da_locked_response($wait);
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

    $match = da_user_row($db, $username);
    $hashToVerify = $match ? (string)$match['pass_hash'] : da_dummy_hash();
    $pwOk = password_verify($password, $hashToVerify);

    if (!$match || !$pwOk) {
        $l1 = da_login_rate_record($db, 'login_ip:' . $ip, false, 25, 900);
        $l2 = da_login_rate_record($db, 'login:' . $ip . ':' . strtolower($username), false, 10, 900);
        $l3 = da_acct_fail($db, $username, 'Kata sandi salah');
        da_audit($db, $username, 'Login gagal', $username);
        $lock = max((int)$l1, (int)$l2, $l3);
        if ($lock > 0) {
            da_locked_response($lock);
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
    $roleValid = da_role_validity_for_tier($db, (string)$match['tier']);
    if (!$roleValid['ok']) {
        da_json(['ok' => false, 'message' => $roleValid['message']], 403);
    }

    if (password_needs_rehash((string)$match['pass_hash'], da_password_algo())) {
        $db->prepare('UPDATE users SET pass_hash = ?, updated_at = ? WHERE username = ?')
           ->execute([da_hash_password($password), da_now(), $match['username']]);
    }

    // 2FA aktif di perangkat yang sudah pernah lolos 2FA (cookie tepercaya sah): cukup sandi + CAPTCHA.
    if ((int)($match['totp_enabled'] ?? 0) === 1) {
        $trustId = da_trust_check($db, (string)$match['username']);
        if ($trustId !== '') {
            $_SESSION['da_trust_id'] = $trustId;
            da_complete_login($db, $match, 'Login dari perangkat tepercaya (2FA dilewati)');
        }
    }

    // 2FA aktif di perangkat baru: sesi BELUM dibuat. Simpan status tertunda 5 menit, minta kode.
    if ((int)($match['totp_enabled'] ?? 0) === 1) {
        $_SESSION['da_2fa_pending'] = [
            'u'     => (string)$match['username'],
            'exp'   => time() + 300,
            'tries' => 0,
        ];
        da_json([
            'ok'      => false,
            'need2fa' => true,
            'message' => 'Masukkan kode 6 digit dari aplikasi autentikator.',
        ]);
    }

    da_complete_login($db, $match, 'Login server berhasil');
}

/* ---------------- 1b. Login langkah 2: kode TOTP atau kode cadangan ---------------- */
if ($action === 'login_2fa') {
    $pend = $_SESSION['da_2fa_pending'] ?? null;
    if (!is_array($pend) || empty($pend['u']) || (int)($pend['exp'] ?? 0) < time()) {
        unset($_SESSION['da_2fa_pending']);
        da_json(['ok' => false, 'restart' => true, 'message' => 'Waktu verifikasi habis. Silakan masuk ulang.'], 401);
    }
    $username = (string)$pend['u'];
    $ip = da_client_ip();
    $wait = max((int)da_login_rate_check($db, 'login_ip:' . $ip), da_acct_locked($db, $username));
    if ($wait > 0) {
        unset($_SESSION['da_2fa_pending']);
        da_locked_response($wait);
    }

    $row = da_user_row($db, $username);
    if (!$row || (int)$row['approved'] !== 1 || (int)$row['active'] !== 1 || (int)($row['totp_enabled'] ?? 0) !== 1) {
        unset($_SESSION['da_2fa_pending']);
        da_json(['ok' => false, 'restart' => true, 'message' => 'Silakan masuk ulang.'], 401);
    }

    $code = (string)($in['code'] ?? '');
    $used = da_twofa_consume($db, $row, $code);
    if ($used === null) {
        $totpBroken = da_totp_secret($row) === '';
        $tries = (int)($pend['tries'] ?? 0) + 1;
        $l1 = da_login_rate_record($db, 'login_ip:' . $ip, false, 25, 900);
        $l3 = da_acct_fail($db, $username, $totpBroken ? 'Kunci enkripsi 2FA tidak cocok' : 'Kode 2FA salah');
        da_audit($db, $username, $totpBroken ? 'Gagal dekripsi rahasia 2FA (cek da.key)' : 'Kode 2FA salah', $username);
        $lock = max((int)$l1, $l3);
        if ($lock > 0) {
            unset($_SESSION['da_2fa_pending']);
            da_locked_response($lock);
        }
        if ($tries >= 5) {
            unset($_SESSION['da_2fa_pending']);
            da_json(['ok' => false, 'restart' => true, 'message' => 'Terlalu banyak kode salah. Silakan masuk ulang.'], 401);
        }
        $_SESSION['da_2fa_pending']['tries'] = $tries;
        $errMsg = $totpBroken
            ? 'Kunci enkripsi server (da.key) tidak cocok dengan data 2FA. Masuklah menggunakan salah satu Kode Cadangan 2FA, lalu pulihkan file da.key.'
            : 'Kode salah. Sisa ' . (5 - $tries) . ' percobaan.';
        da_json(['ok' => false, 'need2fa' => true, 'message' => $errMsg], 401);
    }

    $row = da_user_row($db, $username) ?? $row;
    // Perangkat ini diingat: masuk berikutnya dari browser ini tidak perlu kode 2FA lagi.
    da_trust_remember($db, (string)$row['username']);
    if ($used === 'recovery') {
        da_audit($db, $username, 'Pakai kode cadangan 2FA', $username, ['sisa' => da_recovery_left($row)]);
    }
    da_complete_login($db, $row, $used === 'recovery' ? 'Login dengan kode cadangan' : 'Login dengan 2FA');
}

if ($action === 'login_2fa_cancel') {
    unset($_SESSION['da_2fa_pending']);
    da_json(['ok' => true]);
}

/* ---------------- 2c. Pendaftaran akun mandiri (menunggu persetujuan CEO / Head) ---------------- */
if ($action === 'register') {
    if (trim((string)($in['website'] ?? '')) !== '') {
        da_json(['ok' => false, 'message' => 'Permintaan ditolak.'], 400);
    }

    $ip = da_client_ip();
    $wait = da_login_rate_check($db, 'register_ip:' . $ip);
    if ($wait > 0) {
        da_locked_response($wait);
    }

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

    da_login_rate_record($db, 'register_ip:' . $ip, false, 10, 1800);

    $name = trim((string)($in['name'] ?? $in['fullname'] ?? ''));
    $username = trim((string)($in['username'] ?? ''));
    $password = (string)($in['password'] ?? '');
    $division = da_division_norm((string)($in['division'] ?? ''), $db);
    $studioRole = trim((string)($in['studioRole'] ?? $in['roleNote'] ?? ''));
    if (mb_strlen($studioRole) > 80) {
        $studioRole = mb_substr($studioRole, 0, 80);
    }
    $rawStudioPhoto = trim((string)($in['studioPhoto'] ?? ''));
    $studioPhoto = ($rawStudioPhoto !== '' && da_safe_img_url($rawStudioPhoto)) ? $rawStudioPhoto : '';

    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 80) {
        da_json(['ok' => false, 'message' => 'Nama lengkap wajib diisi (2–80 karakter).'], 400);
    }
    if (!preg_match('/^[A-Za-z0-9_.-]{3,32}$/', $username)) {
        da_json(['ok' => false, 'message' => 'Nama pengguna harus 3–32 karakter (huruf, angka, titik, minus, garis bawah).'], 400);
    }
    if ($division === '') {
        da_json(['ok' => false, 'message' => 'Pilih divisi Anda: ' . implode(', ', da_divisions_all($db)) . '.'], 400);
    }
    if ($studioPhoto === '') {
        da_json(['ok' => false, 'message' => 'Foto profil 1:1 wajib diunggah saat mendaftar akun.'], 400);
    }
    $problems = da_password_problems($password, $username);
    if ($problems) {
        da_json(['ok' => false, 'problems' => $problems, 'message' => da_password_message($problems)], 400);
    }

    $chk = $db->prepare('SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1');
    $chk->execute([$username]);
    if ($chk->fetchColumn()) {
        da_json(['ok' => false, 'message' => 'Nama pengguna "' . $username . '" sudah dipakai. Pilih nama pengguna lain.'], 409);
    }

    $now = da_now();
    $db->prepare('
        INSERT INTO users (
            username, name, pass_hash, tier, division, divisions_json, projects_json,
            approved, active, status, must_change_pass,
            show_on_studio, studio_role, studio_bio, studio_photo,
            created_by, approved_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $username,
        $name,
        da_hash_password($password),
        'Staff',
        $division,
        json_encode([$division], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        '[]',
        'pending',
        $studioRole,
        '',
        $studioPhoto,
        'daftar_mandiri',
        '',
        $now,
        $now,
    ]);

    // Notifikasi ke semua CEO aktif & Head divisi terkait (termasuk Head multi-divisi)
    $allHeads = $db->query("
        SELECT username, tier, division, divisions_json FROM users
         WHERE approved = 1 AND active = 1
           AND (LOWER(tier) = 'ceo' OR LOWER(tier) = 'head')
    ")->fetchAll();
    $meta = json_encode(['from' => $username, 'fromName' => $name, 'type' => 'akun', 'project' => '_global'], JSON_UNESCAPED_UNICODE);
    $stNotif = $db->prepare('INSERT INTO notifications (id, target_user, title, body, link, read_by_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    foreach ($allHeads as $rev) {
        $isCeoRev = strtolower((string)$rev['tier']) === 'ceo';
        $matchesDiv = false;
        if (!$isCeoRev) {
            foreach (da_user_divisions($rev) as $hd) {
                if (strcasecmp($hd, $division) === 0) {
                    $matchesDiv = true;
                    break;
                }
            }
        }
        if (!$isCeoRev && !$matchesDiv) {
            continue;
        }
        $nid = 'n-' . bin2hex(random_bytes(8));
        $title = "Pendaftaran akun baru: {$name} ({$username}) · Divisi {$division}";
        $bodyTxt = $studioRole !== '' ? "Jabatan: {$studioRole}. Menunggu persetujuan CEO atau Head." : 'Menunggu persetujuan CEO atau Head.';
        $stNotif->execute([$nid, (string)$rev['username'], $title, $bodyTxt, 'akses/', '[]', $meta, $now]);
    }

    da_audit($db, $username, 'Daftar akun mandiri', $username, ['division' => $division, 'role' => $studioRole]);

    da_json([
        'ok'      => true,
        'pending' => true,
        'message' => 'Pendaftaran berhasil dikirim! Akun Anda akan aktif setelah disetujui oleh CEO atau Head divisi ' . $division . '.',
    ], 201);
}

/* ---------------- Semua aksi lain wajib terautentikasi + CSRF ----------------
   Akun yang wajib ganti kata sandi / wajib pasang 2FA hanya boleh memakai aksi di bawah ini. */
const DA_RESTRICTED_OK = ['logout', 'change_password', 'totp_begin', 'totp_enable', 'security_status', 'update_self_profile'];
$me = da_require_auth(in_array($action, DA_RESTRICTED_OK, true));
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
        $aDivs = da_user_divisions($actor);
        $tDivs = da_user_divisions($target);
        if (empty($aDivs) || empty($tDivs)) {
            return false;
        }
        foreach ($aDivs as $ad) {
            foreach ($tDivs as $td) {
                if (strcasecmp($ad, $td) === 0) {
                    return true;
                }
            }
        }
        return false;
    }
    return false;
}

function da_active_ceo_count(PDO $db): int {
    return (int)$db->query("SELECT COUNT(*) FROM users WHERE LOWER(tier) = 'ceo' AND approved = 1 AND active = 1")->fetchColumn();
}

/** Head tanpa divisi: tolak semua pengelolaan akun sampai CEO mengisi divisinya. */
function da_head_needs_division(array $me): void {
    if (da_tier_level((string)$me['tier']) === 4 && empty(da_user_divisions($me))) {
        da_json(['ok' => false, 'message' => 'Divisi akun Anda belum diisi. Minta CEO mengisi divisi Anda dulu di D11.'], 403);
    }
}

/** Kata sandi akun saat ini wajib benar (dibatasi 10 percobaan / 15 menit per akun). */
function da_require_current_password(PDO $db, array $row, string $pw): void {
    if (!da_rate_limit($db, 'curpw:' . strtolower((string)$row['username']), 10, 900)) {
        da_json(['ok' => false, 'message' => 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'], 429);
    }
    if ($pw === '' || !password_verify($pw, (string)$row['pass_hash'])) {
        da_json(['ok' => false, 'message' => 'Kata sandi saat ini salah.'], 403);
    }
}

/** Kode 2FA wajib benar untuk aksi sensitif (dibatasi 10 percobaan / 15 menit per akun). */
function da_require_twofa_code(PDO $db, array $row, string $code): string {
    if (!da_rate_limit($db, 'totpact:' . strtolower((string)$row['username']), 10, 900)) {
        da_json(['ok' => false, 'message' => 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'], 429);
    }
    $used = da_twofa_consume($db, $row, $code);
    if ($used === null) {
        da_json(['ok' => false, 'message' => 'Kode 2FA salah atau sudah dipakai.'], 403);
    }
    return $used;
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

    $row = da_user_row($db, $me['username']);
    if (!$row) {
        da_json(['ok' => false, 'authError' => true, 'message' => 'Akun tidak ditemukan.'], 401);
    }
    da_require_current_password($db, $row, $curPw);
    $problems = da_password_problems($newPw, (string)$row['username'], (string)$row['pass_hash']);
    if ($problems) {
        da_json(['ok' => false, 'problems' => $problems, 'message' => da_password_message($problems)], 400);
    }
    // 2FA aktif: ganti kata sandi wajib kode dari aplikasi (atau kode cadangan).
    if ((int)($row['totp_enabled'] ?? 0) === 1) {
        if (trim((string)($in['code'] ?? '')) === '') {
            da_json(['ok' => false, 'need2fa' => true, 'message' => 'Masukkan kode 2FA untuk mengganti kata sandi.'], 400);
        }
        da_require_twofa_code($db, $row, (string)$in['code']);
    }

    $now = da_now();
    $db->prepare('UPDATE users SET pass_hash = ?, must_change_pass = 0, updated_at = ? WHERE username = ?')
       ->execute([da_hash_password($newPw), $now, $row['username']]);
    // Sesi lain akun ini keluar; sesi ini tetap sah.
    da_bump_session($db, (string)$row['username'], true);

    $row = da_user_row($db, (string)$row['username']);
    $_SESSION['da_user'] = da_user_public($row);
    da_audit($db, $me['username'], 'Ganti kata sandi', 'Pembaruan kata sandi mandiri · sesi lain dikeluarkan');

    da_json([
        'ok'      => true,
        'user'    => da_me_payload($db, $row),
        'message' => 'Kata sandi berhasil diperbarui. Sesi di perangkat lain sudah dikeluarkan.',
    ]);
}

/* ---------------- 3b. Status keamanan akun sendiri ---------------- */
if ($action === 'security_status') {
    $row = da_user_row($db, $me['username']);
    da_json([
        'ok'     => true,
        'user'    => da_me_payload($db, $row),
        'policy'  => da_twofa_policy($db),
        'devices' => da_trust_list($db, (string)$row['username']),
    ]);
}

/* ---------------- 3b2. Lupakan perangkat tepercaya (satu atau semua) ---------------- */
if ($action === 'trusted_forget') {
    $id = (string)($in['id'] ?? '');
    $uname = (string)$me['username'];
    if ($id === 'all') {
        da_trust_revoke($db, $uname);
        da_audit($db, $uname, 'Lupakan semua perangkat tepercaya', $uname);
    } else {
        $db->prepare('DELETE FROM trusted_devices WHERE id = ? AND username = ?')->execute([$id, $uname]);
        da_audit($db, $uname, 'Lupakan perangkat tepercaya', $uname, ['id' => $id]);
    }
    if ($id === 'all' || $id === (string)($_SESSION['da_trust_id'] ?? '')) {
        unset($_SESSION['da_trust_id']);
        da_trust_cookie_set($uname, '', time() - 3600);
    }
    da_json(['ok' => true, 'devices' => da_trust_list($db, $uname), 'message' => 'Perangkat dilupakan. Masuk berikutnya dari perangkat itu wajib kode 2FA.']);
}

/* ---------------- 3c. Pasang 2FA: buat rahasia (belum aktif sampai kode pertama benar) ---------------- */
if ($action === 'totp_begin') {
    $row = da_user_row($db, $me['username']);
    if ((int)($row['totp_enabled'] ?? 0) === 1) {
        da_json(['ok' => false, 'message' => '2FA sudah aktif untuk akun ini.'], 400);
    }
    $secret = da_base32_encode(random_bytes(20));
    $_SESSION['da_totp_setup'] = [
        's'   => da_encrypt($secret, 'totp-setup:' . strtolower((string)$row['username'])),
        'exp' => time() + 900,
    ];
    da_json([
        'ok'      => true,
        'secret'  => $secret,
        'uri'     => da_totp_uri($secret, (string)$row['username']),
        'issuer'  => 'do/ing architecture',
        'account' => (string)$row['username'],
    ]);
}

/* ---------------- 3d. Aktifkan 2FA: kode pertama harus benar, lalu tampilkan kode cadangan sekali ---------------- */
if ($action === 'totp_enable') {
    $row = da_user_row($db, $me['username']);
    $setup = $_SESSION['da_totp_setup'] ?? null;
    if ((int)($row['totp_enabled'] ?? 0) === 1) {
        da_json(['ok' => false, 'message' => '2FA sudah aktif untuk akun ini.'], 400);
    }
    if (!is_array($setup) || (int)($setup['exp'] ?? 0) < time()) {
        unset($_SESSION['da_totp_setup']);
        da_json(['ok' => false, 'restart' => true, 'message' => 'Waktu pemasangan habis. Mulai lagi.'], 400);
    }
    if (!da_rate_limit($db, 'totpact:' . strtolower((string)$row['username']), 10, 900)) {
        da_json(['ok' => false, 'message' => 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'], 429);
    }
    $secret = (string)da_decrypt((string)$setup['s'], 'totp-setup:' . strtolower((string)$row['username']));
    $step = da_totp_match($secret, (string)($in['code'] ?? ''), 0);
    if ($secret === '' || $step === null) {
        da_json(['ok' => false, 'message' => 'Kode salah. Pastikan jam ponsel tepat, lalu masukkan kode terbaru.'], 400);
    }
    [$codes, $hashJson] = da_recovery_generate();
    $db->prepare('UPDATE users SET totp_secret = ?, totp_enabled = 1, totp_recovery_json = ?, totp_last_step = ?, updated_at = ? WHERE username = ?')
       ->execute([da_encrypt($secret, 'totp:' . strtolower((string)$row['username'])), $hashJson, $step, da_now(), $row['username']]);
    unset($_SESSION['da_totp_setup']);
    da_bump_session($db, (string)$row['username'], true);
    da_trust_remember($db, (string)$row['username']);   // perangkat pemasang 2FA langsung tepercaya
    da_audit($db, $me['username'], 'Aktifkan 2FA', (string)$row['username']);

    $row = da_user_row($db, (string)$row['username']);
    $_SESSION['da_user'] = da_user_public($row);
    da_json([
        'ok'            => true,
        'recoveryCodes' => $codes,
        'user'          => da_me_payload($db, $row),
        'message'       => '2FA aktif. Simpan kode cadangan di tempat aman.',
    ]);
}

/* ---------------- 3e. Matikan 2FA: wajib kata sandi + kode ---------------- */
if ($action === 'totp_disable') {
    $row = da_user_row($db, $me['username']);
    if ((int)($row['totp_enabled'] ?? 0) !== 1) {
        da_json(['ok' => false, 'message' => '2FA belum aktif.'], 400);
    }
    da_require_current_password($db, $row, (string)($in['password'] ?? ''));
    da_require_twofa_code($db, $row, (string)($in['code'] ?? ''));
    $db->prepare("UPDATE users SET totp_secret = '', totp_enabled = 0, totp_recovery_json = '[]', totp_last_step = 0, updated_at = ? WHERE username = ?")
       ->execute([da_now(), $row['username']]);
    da_bump_session($db, (string)$row['username'], true);
    da_audit($db, $me['username'], 'Matikan 2FA', (string)$row['username']);
    $row = da_user_row($db, (string)$row['username']);
    $_SESSION['da_user'] = da_user_public($row);
    da_json([
        'ok'      => true,
        'user'    => da_me_payload($db, $row),
        'message' => da_twofa_required($db, $row)
            ? '2FA dimatikan. Peran Anda wajib memakai 2FA, jadi pasang lagi dengan perangkat baru.'
            : '2FA dimatikan.',
    ]);
}

/* ---------------- 3f. Buat ulang kode cadangan: wajib kata sandi + kode ---------------- */
if ($action === 'totp_regen_codes') {
    $row = da_user_row($db, $me['username']);
    if ((int)($row['totp_enabled'] ?? 0) !== 1) {
        da_json(['ok' => false, 'message' => '2FA belum aktif.'], 400);
    }
    da_require_current_password($db, $row, (string)($in['password'] ?? ''));
    da_require_twofa_code($db, $row, (string)($in['code'] ?? ''));
    [$codes, $hashJson] = da_recovery_generate();
    $db->prepare('UPDATE users SET totp_recovery_json = ?, updated_at = ? WHERE username = ?')
       ->execute([$hashJson, da_now(), $row['username']]);
    da_audit($db, $me['username'], 'Buat ulang kode cadangan 2FA', (string)$row['username']);
    $row = da_user_row($db, (string)$row['username']);
    da_json([
        'ok'            => true,
        'recoveryCodes' => $codes,
        'user'          => da_me_payload($db, $row),
        'message'       => 'Kode cadangan baru dibuat. Kode lama tidak berlaku lagi.',
    ]);
}

/* ---------------- 3g. Keluarkan semua sesi lain akun sendiri ---------------- */
if ($action === 'logout_others') {
    da_bump_session($db, (string)$me['username'], true);
    da_audit($db, $me['username'], 'Keluarkan sesi lain', (string)$me['username']);
    da_json(['ok' => true, 'message' => 'Semua sesi lain sudah dikeluarkan.']);
}

/* ---------------- 3h. CEO: reset 2FA akun lain ---------------- */
if ($action === 'reset_2fa') {
    if (da_tier_level((string)$me['tier']) < 5) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mereset 2FA.'], 403);
    }
    $row = da_user_row($db, trim((string)($in['username'] ?? '')));
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if (!da_can_manage_user($me, $row)) {
        da_json(['ok' => false, 'message' => 'Reset 2FA akun sendiri lewat menu Keamanan akun.'], 403);
    }
    $db->prepare("UPDATE users SET totp_secret = '', totp_enabled = 0, totp_recovery_json = '[]', totp_last_step = 0, updated_at = ? WHERE username = ?")
       ->execute([da_now(), $row['username']]);
    da_bump_session($db, (string)$row['username']);
    da_audit($db, $me['username'], 'Reset 2FA', (string)$row['username']);
    da_json([
        'ok'      => true,
        'users'   => da_all_users($db, $me),
        'message' => '2FA ' . $row['username'] . ' direset. Semua sesinya dikeluarkan.',
    ]);
}

/* ---------------- 3i. CEO: kebijakan wajib 2FA ---------------- */
if ($action === 'set_twofa_policy') {
    if (da_tier_level((string)$me['tier']) < 5) {
        da_json(['ok' => false, 'message' => 'Hanya CEO yang dapat mengubah kebijakan 2FA.'], 403);
    }
    $policy = (string)($in['policy'] ?? '');
    if (!in_array($policy, ['off', 'leaders', 'all'], true)) {
        da_json(['ok' => false, 'message' => 'Pilihan kebijakan tidak dikenal.'], 400);
    }
    $old = da_twofa_policy($db);
    da_setting_set($db, 'twofa_policy', $policy, (string)$me['username']);
    da_audit($db, $me['username'], 'Ubah kebijakan 2FA', '', ['dari' => $old, 'ke' => $policy]);
    $labels = ['off' => 'tidak wajib', 'leaders' => 'wajib untuk CEO & Head', 'all' => 'wajib untuk semua akun'];
    da_json(['ok' => true, 'policy' => $policy, 'message' => '2FA kini ' . $labels[$policy] . '.']);
}

/* ---------------- 4. Daftar pengguna ---------------- */
if ($action === 'list_users') {
    da_json([
        'ok'     => true,
        'users'  => da_all_users($db, $me),
        'policy' => da_twofa_policy($db),
    ]);
}

/* ---------------- 5. Buat / ajukan akun baru ---------------- */
if ($action === 'create_user') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang boleh membuat akun.'], 403);
    }
    da_head_needs_division($me);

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
    if ($studioPhoto === '') {
        da_json(['ok' => false, 'message' => 'Foto profil 1:1 wajib diisi untuk setiap jenjang akun.'], 400);
    }
    $problems = da_password_problems($password, $username);
    if ($problems) {
        da_json(['ok' => false, 'problems' => $problems, 'message' => da_password_message($problems)], 400);
    }
    $roleRec = da_role_find($db, $tier);
    if ($roleRec) {
        $tier = (string)$roleRec['name'];
        $targetLv = (int)$roleRec['baseLevel'];
    } else {
        $targetLv = da_tier_level($tier);
    }
    if ($targetLv < 1) {
        da_json(['ok' => false, 'message' => 'Peran (role) akun tidak dikenal.'], 400);
    }

    // Normalisasi multi-divisi (lintas divisi)
    $rawDivs = is_array($in['divisions'] ?? null) ? $in['divisions'] : [];
    $normDivs = [];
    $seenDiv = [];
    if ($division !== '') {
        array_unshift($rawDivs, $division);
    }
    foreach ($rawDivs as $rd) {
        $nd = da_division_norm((string)$rd, $db);
        if ($nd !== '' && !isset($seenDiv[strtolower($nd)])) {
            $seenDiv[strtolower($nd)] = true;
            $normDivs[] = $nd;
        }
    }

    if ($actorLv === 4) {
        if ($targetLv >= 4) {
            da_json(['ok' => false, 'message' => 'Head tidak boleh membuat akun tingkat CEO atau Head.'], 403);
        }
        $myDivs = da_user_divisions($me);
        $hasOwn = false;
        foreach ($normDivs as $nd) {
            foreach ($myDivs as $md) {
                if (strcasecmp($nd, $md) === 0) {
                    $hasOwn = true;
                    break 2;
                }
            }
        }
        if (!$hasOwn) {
            da_json(['ok' => false, 'message' => 'Head wajib mencantumkan minimal satu divisinya sendiri (' . implode(', ', $myDivs) . ').'], 403);
        }
    }

    if ($targetLv >= 5) {
        $division = '';
        $normDivs = [];
        $projects = ['*'];
    } else {
        if (empty($normDivs)) {
            da_json(['ok' => false, 'message' => 'Pilih minimal satu divisi akun: ' . implode(', ', da_divisions_all($db)) . '.'], 400);
        }
        $division = $normDivs[0];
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
            username, name, pass_hash, tier, division, divisions_json, projects_json,
            approved, active, must_change_pass, show_on_studio,
            studio_role, studio_bio, studio_photo, status, created_by, approved_by,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        $username,
        $name !== '' ? $name : $username,
        da_hash_password($password),
        $tier,
        $division,
        json_encode($normDivs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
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

    if ($approved === 1 && $active === 1 && ($showOnStudio === 1 || $studioPhoto !== '')) {
        da_sync_user_to_studio($db, $createdRow, $me['username'], $showOnStudio === 1);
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

/* ---------------- 6. Setujui / tolak pengajuan & pendaftaran akun (CEO & Head) ---------------- */
if ($action === 'approve_user') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head divisi yang dapat menyetujui atau menolak akun.'], 403);
    }
    if ($actorLv === 4) {
        da_head_needs_division($me);
    }
    $targetUser = trim((string)($in['username'] ?? ''));
    $approve = !array_key_exists('approve', $in) || (bool)$in['approve'];

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if ($actorLv === 4) {
        $targetLv = da_tier_level((string)$row['tier']);
        $myDiv = trim((string)($me['division'] ?? ''));
        $tDiv = trim((string)($row['division'] ?? ''));
        if ($targetLv >= 4 || strcasecmp($myDiv, $tDiv) !== 0) {
            da_json(['ok' => false, 'message' => 'Head hanya dapat menyetujui atau menolak akun di bawahnya pada divisi ' . $myDiv . '.'], 403);
        }
    }

    if ($approve && da_tier_level((string)$row['tier']) < 5 && da_division_norm((string)$row['division']) === '') {
        da_json(['ok' => false, 'message' => 'Isi divisi akun ini dulu (tombol Ubah) sebelum menyetujuinya.'], 400);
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

    if (!empty($row['created_by']) && strcasecmp((string)$row['created_by'], $me['username']) !== 0 && !in_array((string)$row['created_by'], ['sistem', 'daftar_mandiri'], true)) {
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
    da_head_needs_division($me);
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
    if ($nextActive === 0) {
        da_bump_session($db, (string)$row['username']);
    }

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
    da_head_needs_division($me);
    $targetUser = trim((string)($in['username'] ?? ''));
    $newPw = (string)($in['newPassword'] ?? $in['password'] ?? '');

    $st = $db->prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
    $st->execute([$targetUser]);
    $row = $st->fetch();
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    if (!da_can_manage_user($me, $row)) {
        da_json(['ok' => false, 'message' => 'Anda tidak berwenang mereset kata sandi akun ini.'], 403);
    }
    $problems = da_password_problems($newPw, (string)$row['username'], (string)$row['pass_hash']);
    if ($problems) {
        da_json(['ok' => false, 'problems' => $problems, 'message' => da_password_message($problems)], 400);
    }
    // Reset sandi akun lain juga wajib kode 2FA milik yang mereset (bila 2FA-nya aktif).
    $actorRow = da_user_row($db, (string)$me['username']);
    if ($actorRow && (int)($actorRow['totp_enabled'] ?? 0) === 1) {
        if (trim((string)($in['code'] ?? '')) === '') {
            da_json(['ok' => false, 'need2fa' => true, 'message' => 'Masukkan kode 2FA Anda untuk mereset kata sandi.'], 400);
        }
        da_require_twofa_code($db, $actorRow, (string)$in['code']);
    }

    $now = da_now();
    $db->prepare('UPDATE users SET pass_hash = ?, must_change_pass = 1, updated_at = ? WHERE username = ?')
       ->execute([da_hash_password($newPw), $now, $row['username']]);
    da_bump_session($db, (string)$row['username']);

    $st->execute([$row['username']]);
    $updatedRow = $st->fetch();
    da_audit($db, $me['username'], 'Reset kata sandi', (string)$row['username']);

    da_json([
        'ok'      => true,
        'user'    => da_user_public($updatedRow),
        'users'   => da_all_users($db, $me),
        'message' => 'Kata sandi ' . $row['username'] . ' direset. Semua sesinya dikeluarkan; ia wajib menggantinya saat masuk.',
    ]);
}

/* ---------------- 9. Hapus akun ---------------- */
if ($action === 'delete_user') {
    if (da_tier_level((string)$me['tier']) < 4) {
        da_json(['ok' => false, 'message' => 'Tidak berwenang menghapus akun.'], 403);
    }
    da_head_needs_division($me);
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
        $sameDiv = trim((string)($me['division'] ?? '')) !== '' && strcasecmp((string)$me['division'], (string)($row['division'] ?? '')) === 0;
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

/* ---------------- 10b. CEO & Head: ubah tingkat, multi-divisi, jabatan, proyek, dan nama akun ---------------- */
if ($action === 'update_user') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang dapat mengubah divisi dan data akun.'], 403);
    }
    $row = da_user_row($db, trim((string)($in['username'] ?? '')));
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    $isSelf = strcasecmp((string)$row['username'], (string)$me['username']) === 0;
    if ($actorLv === 4) {
        da_head_needs_division($me);
        if (!da_can_manage_user($me, $row)) {
            da_json(['ok' => false, 'message' => 'Head hanya dapat mengatur akun bawahan di divisinya.'], 403);
        }
    }
    $tier = ($actorLv >= 5 && array_key_exists('tier', $in)) ? trim((string)$in['tier']) : (string)$row['tier'];
    $roleRec = da_role_find($db, $tier);
    if ($roleRec) {
        $tier = (string)$roleRec['name'];
        $targetLv = (int)$roleRec['baseLevel'];
    } else {
        $canon = ['ceo' => 'CEO', 'head' => 'Head', 'team leader' => 'Team Leader', 'staff' => 'Staff'];
        if (!isset($canon[strtolower($tier)])) {
            da_json(['ok' => false, 'message' => 'Peran akun tidak dikenal.'], 400);
        }
        $tier = $canon[strtolower($tier)];
        $targetLv = da_tier_level($tier);
    }
    if ($isSelf && strcasecmp($tier, (string)$row['tier']) !== 0) {
        da_json(['ok' => false, 'message' => 'Peran akun sendiri tidak bisa diubah.'], 400);
    }
    $wasCeo = da_tier_level((string)$row['tier']) >= 5;
    if ($wasCeo && $targetLv < 5 && (int)$row['active'] === 1 && (int)$row['approved'] === 1 && da_active_ceo_count($db) <= 1) {
        da_json(['ok' => false, 'message' => 'Harus ada minimal satu CEO aktif.'], 400);
    }

    // Multi-divisi
    $oldDivs = da_user_divisions($row);
    $rawDivs = null;
    if (array_key_exists('divisions', $in) && is_array($in['divisions'])) {
        $rawDivs = $in['divisions'];
    } elseif (array_key_exists('division', $in)) {
        $rawDivs = [(string)$in['division']];
    } else {
        $rawDivs = $oldDivs;
    }
    $normDivs = [];
    $seenDiv = [];
    foreach ($rawDivs as $rd) {
        $nd = da_division_norm((string)$rd, $db);
        if ($nd !== '' && !isset($seenDiv[strtolower($nd)])) {
            $seenDiv[strtolower($nd)] = true;
            $normDivs[] = $nd;
        }
    }

    if ($targetLv >= 5) {
        $division = '';
        $normDivs = [];
        $projects = ['*'];
    } else {
        if (empty($normDivs)) {
            da_json(['ok' => false, 'message' => 'Pilih minimal satu divisi akun: ' . implode(', ', da_divisions_all($db)) . '.'], 400);
        }
        $division = $normDivs[0];
        $projects = json_decode((string)$row['projects_json'], true);
        if (array_key_exists('projects', $in) && is_array($in['projects'])) {
            $projects = array_values(array_unique(array_filter(array_map('strval', $in['projects']), static fn($v) => $v !== '' && strlen($v) <= 40)));
        }
        if (!is_array($projects)) {
            $projects = [];
        }
    }
    $name = array_key_exists('name', $in) ? trim((string)$in['name']) : (string)$row['name'];
    if ($name === '' || mb_strlen($name) > 80) {
        da_json(['ok' => false, 'message' => 'Nama lengkap wajib diisi (maks. 80 karakter).'], 400);
    }
    $studioRole = array_key_exists('studioRole', $in) ? trim((string)$in['studioRole']) : (string)($row['studio_role'] ?? '');
    if (mb_strlen($studioRole) > 80) {
        $studioRole = mb_substr($studioRole, 0, 80);
    }
    $divsChanged = json_encode($oldDivs, JSON_UNESCAPED_UNICODE) !== json_encode($normDivs, JSON_UNESCAPED_UNICODE);
    $roleChanged = $tier !== (string)$row['tier'] || $division !== (string)$row['division'] || $divsChanged;
    $db->prepare('UPDATE users SET name = ?, tier = ?, division = ?, divisions_json = ?, studio_role = ?, projects_json = ?, updated_at = ? WHERE username = ?')
       ->execute([
           $name,
           $tier,
           $division,
           json_encode($normDivs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
           $studioRole,
           json_encode($projects, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
           da_now(),
           $row['username'],
       ]);
    if ($roleChanged && !$isSelf) {
        da_bump_session($db, (string)$row['username']);
    }
    da_audit($db, $me['username'], 'Ubah akun', (string)$row['username'], [
        'tier' => [(string)$row['tier'], $tier], 'divisions' => [$oldDivs, $normDivs], 'role' => $studioRole,
    ]);
    $updated = da_user_row($db, (string)$row['username']);
    if ((int)$updated['show_on_studio'] === 1 && (int)$updated['active'] === 1) {
        da_sync_user_to_studio($db, $updated, $me['username']);
    }
    da_json([
        'ok'      => true,
        'user'    => da_user_public($updated),
        'users'   => da_all_users($db, $me),
        'message' => 'Akun ' . $row['username'] . ' diperbarui.' . ($roleChanged && !$isSelf ? ' Sesinya dikeluarkan agar hak akses baru berlaku.' : ''),
    ]);
}

/* ---------------- 10c. Sunting profil & data karyawan sendiri (semua pengguna terautentikasi) ---------------- */
if ($action === 'update_self_profile') {
    $row = da_user_row($db, (string)$me['username']);
    if (!$row) {
        da_json(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);
    }
    $name = array_key_exists('name', $in) ? trim((string)$in['name']) : (string)$row['name'];
    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 80) {
        da_json(['ok' => false, 'message' => 'Nama lengkap wajib diisi (2–80 karakter).'], 400);
    }
    $studioPhoto = (string)($row['studio_photo'] ?? '');
    if (array_key_exists('studioPhoto', $in)) {
        $rawPhoto = trim((string)$in['studioPhoto']);
        if ($rawPhoto !== '') {
            if (!da_safe_img_url($rawPhoto)) {
                da_json(['ok' => false, 'message' => 'Format foto profil tidak valid.'], 400);
            }
            $studioPhoto = $rawPhoto;
        }
    }
    if ($studioPhoto === '') {
        da_json(['ok' => false, 'message' => 'Foto profil 1:1 wajib diisi untuk melengkapi profil akun.'], 400);
    }
    $studioRole = array_key_exists('studioRole', $in) ? trim((string)$in['studioRole']) : (string)($row['studio_role'] ?? '');
    $studioBio = array_key_exists('studioBio', $in) ? trim((string)$in['studioBio']) : (string)($row['studio_bio'] ?? '');
    $phone = array_key_exists('phone', $in) ? trim((string)$in['phone']) : (string)($row['phone'] ?? '');
    $email = array_key_exists('email', $in) ? trim((string)$in['email']) : (string)($row['email'] ?? '');
    $address = array_key_exists('address', $in) ? trim((string)$in['address']) : (string)($row['address'] ?? '');
    $joinDate = array_key_exists('joinDate', $in) ? trim((string)$in['joinDate']) : (string)($row['join_date'] ?? '');
    $empStatus = array_key_exists('empStatus', $in) ? trim((string)$in['empStatus']) : (string)($row['emp_status'] ?? '');

    if (mb_strlen($studioRole) > 80) $studioRole = mb_substr($studioRole, 0, 80);
    if (mb_strlen($studioBio) > 600) $studioBio = mb_substr($studioBio, 0, 600);
    if (mb_strlen($phone) > 40) $phone = mb_substr($phone, 0, 40);
    if (mb_strlen($email) > 120) $email = mb_substr($email, 0, 120);
    if (mb_strlen($address) > 250) $address = mb_substr($address, 0, 250);
    if (mb_strlen($joinDate) > 20) $joinDate = mb_substr($joinDate, 0, 20);
    if (mb_strlen($empStatus) > 30) $empStatus = mb_substr($empStatus, 0, 30);

    $now = da_now();
    $db->prepare('
        UPDATE users
           SET name = ?, studio_photo = ?, studio_role = ?, studio_bio = ?,
               phone = ?, email = ?, address = ?, join_date = ?, emp_status = ?, updated_at = ?
         WHERE username = ?
    ')->execute([$name, $studioPhoto, $studioRole, $studioBio, $phone, $email, $address, $joinDate, $empStatus, $now, $row['username']]);

    $updated = da_user_row($db, (string)$row['username']);
    // Sinkronkan ke Tim Studio (tetap menjaga status tampil/sembunyi saat ini)
    da_sync_user_to_studio($db, $updated, (string)$row['username'], (int)($updated['show_on_studio'] ?? 0) === 1);

    // Sinkronkan ke data karyawan (KAR) di _global tanpa menimpa field rahasia HR
    try {
        $unLow = strtolower((string)$row['username']);
        $nmLow = strtolower($name);
        $oldNmLow = strtolower((string)$row['name']);
        $karRows = $db->query("SELECT id, doc_no, data_json FROM docs WHERE project_code = '_global' AND doc_type = 'KAR'")->fetchAll();
        $foundKar = null;
        foreach ($karRows as $kr) {
            $kd = json_decode((string)$kr['data_json'], true);
            if (!is_array($kd)) continue;
            $d = is_array($kd['data'] ?? null) ? $kd['data'] : [];
            $kAkun = strtolower(trim((string)($d['akun'] ?? '')));
            $kNama = strtolower(trim((string)($d['nama'] ?? '')));
            if ($kAkun === $unLow || ($kNama !== '' && ($kNama === $nmLow || $kNama === $oldNmLow))) {
                $foundKar = ['row' => $kr, 'doc' => $kd];
                break;
            }
        }
        $divs = da_user_divisions($updated);
        $divLabel = !empty($divs) ? $divs[0] : ((string)$updated['tier'] === 'CEO' ? 'Manajemen' : '');
        if ($foundKar) {
            $doc = $foundKar['doc'];
            $d = is_array($doc['data'] ?? null) ? $doc['data'] : [];
            $d['akun'] = (string)$row['username'];
            $d['nama'] = $name;
            if ($studioRole !== '') $d['jabatan'] = $studioRole;
            if ($divLabel !== '' && empty($d['divisi'])) $d['divisi'] = $divLabel;
            if ($phone !== '') $d['telp'] = $phone;
            if ($email !== '') $d['email'] = $email;
            if ($address !== '') $d['alamat'] = $address;
            if ($joinDate !== '') $d['masuk'] = $joinDate;
            if ($empStatus !== '') $d['kepegawaian'] = $empStatus;
            $doc['data'] = $d;
            $doc['updated'] = $now;
            $db->prepare('UPDATE docs SET data_json = ?, updated_at = ? WHERE id = ?')
               ->execute([json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $now, (string)$foundKar['row']['id']]);
        } else {
            $karId = 'kar-' . preg_replace('/[^a-z0-9]/', '', $unLow) . '-' . substr(bin2hex(random_bytes(3)), 0, 6);
            $karNo = 'KAR-' . strtoupper(substr(preg_replace('/[^a-z0-9]/i', '', (string)$row['username']), 0, 6)) . '-' . date('ym');
            $doc = [
                'id'      => $karId,
                'no'      => $karNo,
                'type'    => 'KAR',
                'project' => '_global',
                'status'  => 'Disetujui',
                'author'  => (string)$row['username'],
                'created' => $now,
                'updated' => $now,
                'data'    => [
                    'akun'        => (string)$row['username'],
                    'nama'        => $name,
                    'jabatan'     => $studioRole !== '' ? $studioRole : (string)$updated['tier'],
                    'divisi'      => $divLabel !== '' ? $divLabel : 'Umum',
                    'telp'        => $phone,
                    'email'       => $email,
                    'alamat'      => $address,
                    'masuk'       => $joinDate !== '' ? $joinDate : date('Y-m-d'),
                    'kepegawaian' => $empStatus !== '' ? $empStatus : 'Tetap',
                    'status'      => 'Aktif',
                ],
                'sigs'    => [],
                'files'   => [],
                'history' => [['at' => $now, 'by' => (string)$row['username'], 'act' => 'Dibuat dari lengkapi profil akun']],
            ];
            $db->prepare('
                INSERT INTO docs (id, project_code, doc_type, doc_no, status, data_json, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ')->execute([$karId, '_global', 'KAR', $karNo, 'Disetujui', json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (string)$row['username'], $now, $now]);
        }
    } catch (Throwable $e) {
    }

    $pub = da_me_payload($db, $updated);
    $_SESSION['da_user'] = da_user_public($updated);
    da_audit($db, (string)$row['username'], 'Sunting profil sendiri', (string)$row['username'], ['role' => $studioRole]);

    da_json([
        'ok'      => true,
        'user'    => $pub,
        'message' => 'Profil & data karyawan berhasil diperbarui.',
    ]);
}

/* ---------------- 10d. CEO & Head: tambah divisi kustom / role pekerjaan kustom ---------------- */
if ($action === 'save_org_options') {
    $actorLv = da_tier_level((string)$me['tier']);
    if ($actorLv < 4) {
        da_json(['ok' => false, 'message' => 'Hanya CEO atau Head yang dapat menambah divisi atau role pekerjaan.'], 403);
    }
    $kind = trim((string)($in['kind'] ?? ''));
    $name = trim((string)($in['name'] ?? ''));
    if ($name === '' || mb_strlen($name) < 2 || mb_strlen($name) > 60) {
        da_json(['ok' => false, 'message' => 'Nama wajib diisi (2–60 karakter).'], 400);
    }

    if ($kind === 'division') {
        $existing = da_divisions_all($db);
        foreach ($existing as $ex) {
            if (strcasecmp($ex, $name) === 0) {
                da_json(['ok' => false, 'message' => 'Divisi "' . $ex . '" sudah ada.'], 409);
            }
        }
        $validDecks = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'];
        $rawDecks = is_array($in['decks'] ?? null) ? $in['decks'] : ['D0', 'D10'];
        $decks = ['D0'];
        foreach ($rawDecks as $dk) {
            $dk = strtoupper(trim((string)$dk));
            if (in_array($dk, $validDecks, true) && !in_array($dk, $decks, true)) {
                $decks[] = $dk;
            }
        }
        $custom = da_custom_divisions_raw($db);
        $custom[] = ['name' => $name, 'decks' => $decks];
        da_setting_set($db, 'org_divisions_json', json_encode($custom, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (string)$me['username']);
        da_audit($db, (string)$me['username'], 'Tambah divisi', $name, ['decks' => $decks]);
        da_json([
            'ok'         => true,
            'orgOptions' => da_org_options_payload($db),
            'message'    => 'Divisi "' . $name . '" berhasil ditambahkan.',
        ]);
    }

    if ($kind === 'job_role') {
        $existing = da_job_roles_all($db);
        foreach ($existing as $ex) {
            if (strcasecmp($ex, $name) === 0) {
                da_json(['ok' => false, 'message' => 'Role pekerjaan "' . $ex . '" sudah ada.'], 409);
            }
        }
        $raw = da_setting($db, 'org_job_roles_json', '[]');
        $arr = json_decode($raw, true);
        if (!is_array($arr)) $arr = [];
        $arr[] = $name;
        da_setting_set($db, 'org_job_roles_json', json_encode($arr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (string)$me['username']);
        da_audit($db, (string)$me['username'], 'Tambah role pekerjaan', $name);
        da_json([
            'ok'         => true,
            'orgOptions' => da_org_options_payload($db),
            'message'    => 'Role pekerjaan "' . $name . '" berhasil ditambahkan.',
        ]);
    }

    da_json(['ok' => false, 'message' => 'Jenis opsi organisasi tidak dikenal.'], 400);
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

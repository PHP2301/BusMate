<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 86400 * 7,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

$cfg = require __DIR__ . '/config.php';

function json_out(mixed $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_err(string $message, int $status = 400): never {
    json_out(['error' => $message], $status);
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function uuidv4(): string {
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function clamp_buffer(?int $val): int {
    if ($val === null) return 10;
    return max(5, min(20, $val));
}

function parse_time_min(?string $t): ?int {
    if (!$t) return null;
    $parts = explode(':', $t);
    if (count($parts) < 2) return null;
    return ((int)$parts[0]) * 60 + (int)$parts[1];
}

function min_to_time(?int $total): ?string {
    if ($total === null || $total < 0) return null;
    $hh = str_pad((string)intdiv($total, 60), 2, '0', STR_PAD_LEFT);
    $mm = str_pad((string)($total % 60), 2, '0', STR_PAD_LEFT);
    return "{$hh}:{$mm}:00";
}

function haversine_meters(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $dLat = deg2rad($lat2 - $lat1);
    $dLng = deg2rad($lng2 - $lng1);
    $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
    return 2 * 6371000.0 * asin(min(1.0, sqrt($a)));
}

function require_user(): array {
    if (empty($_SESSION['busmate_user'])) {
        json_err('Vui lòng đăng nhập để thực hiện thao tác này.', 401);
    }
    return $_SESSION['busmate_user'];
}

try {
    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $cfg['db_host'],
        $cfg['db_port'],
        $cfg['db_name']
    );
    $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (Throwable $e) {
    json_err('Không thể kết nối cơ sở dữ liệu MySQL (XAMPP): ' . $e->getMessage(), 500);
}

$action = $_GET['action'] ?? '';
$body = read_json_body();

try {
    switch ($action) {
        case 'health':
            json_out(['ok' => true, 'backend' => 'xampp_mysql', 'db' => $cfg['db_name']]);

        case 'sync_state': {
            $user = $_SESSION['busmate_user'] ?? null;
            $pub = $pdo->query(
                "SELECT
                    (SELECT COUNT(*) FROM campuses) AS c_cnt,
                    (SELECT COUNT(*) FROM bus_routes) AS r_cnt,
                    (SELECT COUNT(*) FROM bus_stops) AS s_cnt,
                    (SELECT COALESCE(GROUP_CONCAT(CONCAT(route_code,':',headway_minutes) ORDER BY route_code SEPARATOR '|'), '') FROM bus_routes) AS r_sig"
            )->fetch();

            $privSig = 'guest';
            if ($user) {
                $stmt = $pdo->prepare(
                    "SELECT
                        (SELECT COALESCE(GROUP_CONCAT(CONCAT(id,':',day_of_week,':',start_time,':',end_time,':',campus_id,':',COALESCE(room,''),':',subject_name) ORDER BY id SEPARATOR '|'), '') FROM class_schedule WHERE user_id = ?) AS sch_sig,
                        (SELECT COALESCE(GROUP_CONCAT(CONCAT(id,':',label,':',lat,':',lng,':',is_default) ORDER BY id SEPARATOR '|'), '') FROM saved_places WHERE user_id = ?) AS plc_sig,
                        (SELECT COALESCE(GROUP_CONCAT(route_id ORDER BY route_id SEPARATOR '|'), '') FROM favorite_routes WHERE user_id = ?) AS fav_sig,
                        (SELECT COALESCE(CONCAT(full_name,':',phone,':',student_code,':',buffer_minutes,':',dark_mode), '') FROM profiles WHERE id = ?) AS prf_sig"
                );
                $stmt->execute([$user['id'], $user['id'], $user['id'], $user['id']]);
                $p = $stmt->fetch();
                $privSig = json_encode($p, JSON_UNESCAPED_UNICODE);
            }

            $fingerprint = sha1(json_encode($pub, JSON_UNESCAPED_UNICODE) . '||' . $privSig);
            json_out([
                'ok' => true,
                'fingerprint' => $fingerprint,
                'server_time' => date('H:i:s'),
                'authenticated' => (bool)$user,
            ]);
        }

        case 'session':
            $user = $_SESSION['busmate_user'] ?? null;
            json_out(['session' => $user ? ['user' => $user] : null]);

        case 'signup': {
            $email = strtolower(trim((string)($body['email'] ?? '')));
            $password = (string)($body['password'] ?? '');
            $fullName = trim((string)($body['full_name'] ?? ''));

            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                json_err('Email không hợp lệ.');
            }
            if (strlen($password) < 6) {
                json_err('Mật khẩu cần tối thiểu 6 ký tự.');
            }

            $chk = $pdo->prepare('SELECT id FROM users WHERE email = ?');
            $chk->execute([$email]);
            if ($chk->fetch()) {
                json_err('Email này đã được đăng ký.', 409);
            }

            $uid = uuidv4();
            $hash = password_hash($password, PASSWORD_DEFAULT);

            $pdo->beginTransaction();
            $pdo->prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)')
                ->execute([$uid, $email, $hash]);
            $pdo->prepare('INSERT INTO profiles (id, full_name, student_code, buffer_minutes, dark_mode) VALUES (?, ?, ?, 10, 0)')
                ->execute([$uid, $fullName !== '' ? $fullName : 'Sinh viên HUTECH', '']);
            $pdo->commit();

            $user = ['id' => $uid, 'email' => $email];
            $_SESSION['busmate_user'] = $user;
            json_out(['user' => $user, 'session' => ['user' => $user]]);
        }

        case 'signin': {
            $email = strtolower(trim((string)($body['email'] ?? '')));
            $password = (string)($body['password'] ?? '');

            // Hardcoded admin account: user = admin, pass = 1
            if ($email === 'admin' && $password === '1') {
                $adm = $pdo->query("SELECT id, email, role FROM users WHERE role = 'admin' OR email = 'phamphuoclk23012005@gmail.com' LIMIT 1")->fetch();
                $user = [
                    'id' => $adm ? $adm['id'] : '4d6f57e6-19e5-4bf0-a271-a553014a8532',
                    'email' => $adm ? $adm['email'] : 'admin',
                    'role' => 'admin',
                ];
                $_SESSION['busmate_user'] = $user;
                json_out(['user' => $user, 'session' => ['user' => $user]]);
            }

            $stmt = $pdo->prepare('SELECT id, email, password_hash, role FROM users WHERE email = ?');
            $stmt->execute([$email]);
            $row = $stmt->fetch();
            if (!$row || !password_verify($password, $row['password_hash'])) {
                json_err('Tên đăng nhập hoặc mật khẩu không đúng.', 401);
            }

            $user = ['id' => $row['id'], 'email' => $row['email'], 'role' => $row['role'] ?? 'student'];
            $_SESSION['busmate_user'] = $user;
            json_out(['user' => $user, 'session' => ['user' => $user]]);
        }

        case 'signout':
            unset($_SESSION['busmate_user']);
            json_out(['ok' => true]);

        case 'profile': {
            $user = require_user();
            $stmt = $pdo->prepare('SELECT id, full_name, phone, student_code, role, buffer_minutes, dark_mode FROM profiles WHERE id = ?');
            $stmt->execute([$user['id']]);
            $p = $stmt->fetch();
            if (!$p) {
                $pdo->prepare('INSERT INTO profiles (id, full_name, phone, student_code, buffer_minutes, dark_mode) VALUES (?, ?, ?, ?, 10, 0)')
                    ->execute([$user['id'], 'Sinh viên HUTECH', '', '']);
                $p = ['id' => $user['id'], 'full_name' => 'Sinh viên HUTECH', 'phone' => '', 'student_code' => '', 'role' => 'student', 'buffer_minutes' => 10, 'dark_mode' => 0];
            }
            $p['buffer_minutes'] = (int)$p['buffer_minutes'];
            $p['dark_mode'] = (bool)$p['dark_mode'];
            json_out($p);
        }

        case 'profile_update': {
            $user = require_user();
            $fields = [];
            $params = [];
            if (array_key_exists('full_name', $body)) {
                $fields[] = 'full_name = ?';
                $params[] = trim((string)$body['full_name']);
            }
            if (array_key_exists('phone', $body)) {
                $fields[] = 'phone = ?';
                $params[] = trim((string)$body['phone']);
            }
            if (array_key_exists('student_code', $body)) {
                $fields[] = 'student_code = ?';
                $params[] = trim((string)$body['student_code']);
            }
            if (array_key_exists('buffer_minutes', $body)) {
                $fields[] = 'buffer_minutes = ?';
                $params[] = clamp_buffer((int)$body['buffer_minutes']);
            }
            if (array_key_exists('dark_mode', $body)) {
                $fields[] = 'dark_mode = ?';
                $params[] = !empty($body['dark_mode']) ? 1 : 0;
            }
            if ($fields) {
                $params[] = $user['id'];
                $pdo->prepare('UPDATE profiles SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
            }
            $stmt = $pdo->prepare('SELECT id, full_name, phone, student_code, role, buffer_minutes, dark_mode FROM profiles WHERE id = ?');
            $stmt->execute([$user['id']]);
            $p = $stmt->fetch();
            $p['buffer_minutes'] = (int)$p['buffer_minutes'];
            $p['dark_mode'] = (bool)$p['dark_mode'];
            json_out($p);
        }

        case 'campuses': {
            $rows = $pdo->query('SELECT id, code, name, address, lat, lng, is_verified FROM campuses ORDER BY code ASC')->fetchAll();
            foreach ($rows as &$r) {
                $r['lat'] = (float)$r['lat'];
                $r['lng'] = (float)$r['lng'];
                $r['is_verified'] = (bool)$r['is_verified'];
            }
            json_out($rows);
        }

        case 'bus_routes': {
            $rows = $pdo->query('SELECT id, route_code, name, first_trip_time, last_trip_time, headway_minutes, source_note FROM bus_routes ORDER BY route_code ASC')->fetchAll();
            foreach ($rows as &$r) {
                $r['headway_minutes'] = (int)$r['headway_minutes'];
            }
            json_out($rows);
        }

        case 'bus_stops': {
            require_user();
            $rows = $pdo->query('SELECT id, route_id, stop_order, name, lat, lng, is_verified FROM bus_stops ORDER BY route_id, stop_order')->fetchAll();
            foreach ($rows as &$r) {
                $r['stop_order'] = (int)$r['stop_order'];
                $r['lat'] = (float)$r['lat'];
                $r['lng'] = (float)$r['lng'];
                $r['is_verified'] = (bool)$r['is_verified'];
            }
            json_out($rows);
        }

        case 'saved_places': {
            $user = require_user();
            $stmt = $pdo->prepare('SELECT id, user_id, label, address, lat, lng, is_default, created_at FROM saved_places WHERE user_id = ? ORDER BY is_default DESC, created_at DESC');
            $stmt->execute([$user['id']]);
            $rows = $stmt->fetchAll();
            foreach ($rows as &$r) {
                $r['lat'] = (float)$r['lat'];
                $r['lng'] = (float)$r['lng'];
                $r['is_default'] = (bool)$r['is_default'];
            }
            json_out($rows);
        }

        case 'saved_places_save': {
            $user = require_user();
            $label = trim((string)($body['label'] ?? ''));
            $address = trim((string)($body['address'] ?? ''));
            $lat = (float)($body['lat'] ?? 0);
            $lng = (float)($body['lng'] ?? 0);
            $isDefault = !empty($body['is_default']) ? 1 : 0;
            if ($label === '') json_err('Tên địa điểm không được để trống.');

            $pdo->beginTransaction();
            if ($isDefault) {
                $pdo->prepare('UPDATE saved_places SET is_default = 0 WHERE user_id = ? AND is_default = 1')
                    ->execute([$user['id']]);
            }
            $id = uuidv4();
            $pdo->prepare('INSERT INTO saved_places (id, user_id, label, address, lat, lng, is_default) VALUES (?, ?, ?, ?, ?, ?, ?)')
                ->execute([$id, $user['id'], $label, $address, $lat, $lng, $isDefault]);
            $pdo->commit();

            json_out([
                'id' => $id,
                'user_id' => $user['id'],
                'label' => $label,
                'address' => $address,
                'lat' => $lat,
                'lng' => $lng,
                'is_default' => (bool)$isDefault,
            ]);
        }

        case 'saved_places_delete': {
            $user = require_user();
            $id = (string)($body['id'] ?? '');
            $pdo->prepare('DELETE FROM saved_places WHERE id = ? AND user_id = ?')->execute([$id, $user['id']]);
            json_out(['ok' => true]);
        }

        case 'schedule': {
            $user = require_user();
            $day = isset($_GET['day']) && $_GET['day'] !== '' ? (int)$_GET['day'] : null;
            $sql = 'SELECT s.id, s.user_id, s.subject_name, s.day_of_week, s.start_time, s.end_time, s.campus_id, s.room,
                           c.id AS c_id, c.code AS c_code, c.name AS c_name, c.address AS c_address, c.lat AS c_lat, c.lng AS c_lng, c.is_verified AS c_verified
                    FROM class_schedule s
                    LEFT JOIN campuses c ON c.id = s.campus_id
                    WHERE s.user_id = ?';
            $params = [$user['id']];
            if ($day !== null) {
                $sql .= ' AND s.day_of_week = ?';
                $params[] = $day;
            }
            $sql .= ' ORDER BY s.day_of_week ASC, s.start_time ASC';
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $out = [];
            foreach ($stmt->fetchAll() as $r) {
                $out[] = [
                    'id' => $r['id'],
                    'user_id' => $r['user_id'],
                    'subject_name' => $r['subject_name'],
                    'day_of_week' => (int)$r['day_of_week'],
                    'start_time' => $r['start_time'],
                    'end_time' => $r['end_time'],
                    'campus_id' => $r['campus_id'],
                    'room' => $r['room'],
                    'campuses' => $r['c_id'] ? [
                        'id' => $r['c_id'],
                        'code' => $r['c_code'],
                        'name' => $r['c_name'],
                        'address' => $r['c_address'],
                        'lat' => (float)$r['c_lat'],
                        'lng' => (float)$r['c_lng'],
                        'is_verified' => (bool)$r['c_verified'],
                    ] : null,
                ];
            }
            json_out($out);
        }

        case 'schedule_upsert': {
            $user = require_user();
            $id = !empty($body['id']) ? (string)$body['id'] : null;
            $subject = trim((string)($body['subject_name'] ?? ''));
            $day = (int)($body['day_of_week'] ?? 1);
            $start = (string)($body['start_time'] ?? '');
            $end = (string)($body['end_time'] ?? '');
            $campusId = (string)($body['campus_id'] ?? '');
            $room = isset($body['room']) && trim((string)$body['room']) !== '' ? trim((string)$body['room']) : null;

            if ($subject === '' || $start === '' || $end === '' || $campusId === '') {
                json_err('Thiếu thông tin buổi học bắt buộc.');
            }

            if ($id) {
                $pdo->prepare('UPDATE class_schedule SET subject_name=?, day_of_week=?, start_time=?, end_time=?, campus_id=?, room=? WHERE id=? AND user_id=?')
                    ->execute([$subject, $day, $start, $end, $campusId, $room, $id, $user['id']]);
            } else {
                $id = uuidv4();
                $pdo->prepare('INSERT INTO class_schedule (id, user_id, subject_name, day_of_week, start_time, end_time, campus_id, room) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                    ->execute([$id, $user['id'], $subject, $day, $start, $end, $campusId, $room]);
            }
            json_out([
                'id' => $id,
                'user_id' => $user['id'],
                'subject_name' => $subject,
                'day_of_week' => $day,
                'start_time' => $start,
                'end_time' => $end,
                'campus_id' => $campusId,
                'room' => $room,
            ]);
        }

        case 'schedule_import': {
            $user = require_user();
            $rows = $body['rows'] ?? [];
            if (!is_array($rows) || count($rows) === 0) {
                json_out(['inserted' => 0]);
            }
            $pdo->beginTransaction();
            $stmt = $pdo->prepare('INSERT INTO class_schedule (id, user_id, subject_name, day_of_week, start_time, end_time, campus_id, room) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $count = 0;
            foreach ($rows as $item) {
                $stmt->execute([
                    uuidv4(),
                    $user['id'],
                    trim((string)$item['subject_name']),
                    (int)$item['day_of_week'],
                    (string)$item['start_time'],
                    (string)$item['end_time'],
                    (string)$item['campus_id'],
                    isset($item['room']) && trim((string)$item['room']) !== '' ? trim((string)$item['room']) : null,
                ]);
                $count++;
            }
            $pdo->commit();
            json_out(['inserted' => $count]);
        }

        case 'schedule_delete': {
            $user = require_user();
            $id = (string)($body['id'] ?? '');
            $pdo->prepare('DELETE FROM class_schedule WHERE id = ? AND user_id = ?')->execute([$id, $user['id']]);
            json_out(['ok' => true]);
        }

        case 'favorites': {
            $user = require_user();
            $stmt = $pdo->prepare(
                'SELECT f.id, f.user_id, f.route_id, f.created_at,
                        r.id AS r_id, r.route_code, r.name, r.first_trip_time, r.last_trip_time, r.headway_minutes, r.source_note
                 FROM favorite_routes f
                 JOIN bus_routes r ON r.id = f.route_id
                 WHERE f.user_id = ?
                 ORDER BY f.created_at DESC'
            );
            $stmt->execute([$user['id']]);
            $out = [];
            foreach ($stmt->fetchAll() as $r) {
                $out[] = [
                    'id' => $r['id'],
                    'user_id' => $r['user_id'],
                    'route_id' => $r['route_id'],
                    'created_at' => $r['created_at'],
                    'bus_routes' => [
                        'id' => $r['r_id'],
                        'route_code' => $r['route_code'],
                        'name' => $r['name'],
                        'first_trip_time' => $r['first_trip_time'],
                        'last_trip_time' => $r['last_trip_time'],
                        'headway_minutes' => (int)$r['headway_minutes'],
                        'source_note' => $r['source_note'],
                    ],
                ];
            }
            json_out($out);
        }

        case 'favorites_toggle': {
            $user = require_user();
            $routeId = (string)($body['route_id'] ?? '');
            $chk = $pdo->prepare('SELECT id FROM favorite_routes WHERE user_id = ? AND route_id = ?');
            $chk->execute([$user['id'], $routeId]);
            $ex = $chk->fetch();
            if ($ex) {
                $pdo->prepare('DELETE FROM favorite_routes WHERE id = ? AND user_id = ?')->execute([$ex['id'], $user['id']]);
                json_out(['favorited' => false]);
            }
            $pdo->prepare('INSERT INTO favorite_routes (id, user_id, route_id) VALUES (?, ?, ?)')->execute([uuidv4(), $user['id'], $routeId]);
            json_out(['favorited' => true]);
        }

        case 'recommend_routes': {
            $user = require_user();
            $dayOfWeek = (int)($_GET['day'] ?? 1);
            $bufParam = isset($_GET['buffer']) && $_GET['buffer'] !== '' ? (int)$_GET['buffer'] : null;

            $profStmt = $pdo->prepare('SELECT buffer_minutes FROM profiles WHERE id = ?');
            $profStmt->execute([$user['id']]);
            $profRow = $profStmt->fetch();
            $effectiveBuffer = clamp_buffer($bufParam !== null ? $bufParam : ($profRow ? (int)$profRow['buffer_minutes'] : 10));

            $homeStmt = $pdo->prepare('SELECT * FROM saved_places WHERE user_id = ? AND is_default = 1 ORDER BY created_at DESC LIMIT 1');
            $homeStmt->execute([$user['id']]);
            $defaultHome = $homeStmt->fetch() ?: null;

            $campusRows = $pdo->query('SELECT id, code, name, address, lat, lng, is_verified FROM campuses')->fetchAll();
            $campusById = [];
            foreach ($campusRows as $c) {
                $c['lat'] = (float)$c['lat'];
                $c['lng'] = (float)$c['lng'];
                $c['is_verified'] = (bool)$c['is_verified'];
                $campusById[$c['id']] = $c;
            }

            $routes = $pdo->query('SELECT * FROM bus_routes ORDER BY route_code ASC')->fetchAll();
            $stopRows = $pdo->query('SELECT * FROM bus_stops ORDER BY route_id ASC, stop_order ASC')->fetchAll();
            $stopsByRoute = [];
            foreach ($stopRows as $s) {
                $s['stop_order'] = (int)$s['stop_order'];
                $s['lat'] = (float)$s['lat'];
                $s['lng'] = (float)$s['lng'];
                $s['is_verified'] = (bool)$s['is_verified'];
                $stopsByRoute[$s['route_id']][] = $s;
            }

            $schedStmt = $pdo->prepare('SELECT * FROM class_schedule WHERE user_id = ? AND day_of_week = ? ORDER BY start_time ASC, end_time ASC');
            $schedStmt->execute([$user['id'], $dayOfWeek]);
            $dayClasses = $schedStmt->fetchAll();

            $WALK_SPEED_KMH = 4.5;
            $DETOUR_FACTOR = 1.3;
            $BUS_SPEED_KMH = 18.0;
            $MAX_WALK_METERS = 800.0;
            $SAME_CAMPUS_WALK_MIN = 5;

            $sessions = [];
            $prevCampus = null;
            $prevEndMin = null;

            foreach ($dayClasses as $cls) {
                $destCampus = $campusById[$cls['campus_id']] ?? null;
                if (!$destCampus) continue;

                $classStartMin = parse_time_min($cls['start_time']);
                $classEndMin = parse_time_min($cls['end_time']);

                if (!$prevCampus && !$defaultHome) {
                    $sessions[] = [
                        'schedule_id' => $cls['id'],
                        'subject_name' => $cls['subject_name'],
                        'start_time' => $cls['start_time'],
                        'end_time' => $cls['end_time'],
                        'room' => $cls['room'],
                        'origin' => null,
                        'destination_campus' => $destCampus,
                        'same_campus' => false,
                        'best_option' => null,
                        'backup_options' => [],
                        'latest_departure_time' => null,
                        'late_risk_warning' => false,
                        'gap_minutes' => null,
                        'required_minutes' => null,
                        'reason' => 'no_default_home',
                    ];
                    $prevCampus = $destCampus;
                    $prevEndMin = $classEndMin;
                    continue;
                }

                $origin = $prevCampus
                    ? [
                        'type' => 'previous_campus',
                        'label' => $prevCampus['name'],
                        'lat' => $prevCampus['lat'],
                        'lng' => $prevCampus['lng'],
                        'is_verified' => $prevCampus['is_verified'],
                    ]
                    : [
                        'type' => 'home',
                        'label' => $defaultHome['label'],
                        'lat' => (float)$defaultHome['lat'],
                        'lng' => (float)$defaultHome['lng'],
                        'is_verified' => true,
                    ];

                $gapMinutes = $prevCampus ? ($classStartMin - $prevEndMin) : null;
                $sameCampus = $prevCampus && $prevCampus['id'] === $destCampus['id'];

                if ($sameCampus) {
                    $sessions[] = [
                        'schedule_id' => $cls['id'],
                        'subject_name' => $cls['subject_name'],
                        'start_time' => $cls['start_time'],
                        'end_time' => $cls['end_time'],
                        'room' => $cls['room'],
                        'origin' => $origin,
                        'destination_campus' => $destCampus,
                        'same_campus' => true,
                        'best_option' => [
                            'mode' => 'walk_only',
                            'route_id' => null,
                            'route_code' => null,
                            'route_name' => null,
                            'source_note' => null,
                            'board_stop' => null,
                            'alight_stop' => null,
                            'walk_to_stop_minutes' => 0,
                            'wait_minutes' => 0,
                            'in_vehicle_minutes' => 0,
                            'walk_to_campus_minutes' => $SAME_CAMPUS_WALK_MIN,
                            'buffer_minutes' => 0,
                            'total_walk_minutes' => $SAME_CAMPUS_WALK_MIN,
                            'total_minutes' => $SAME_CAMPUS_WALK_MIN,
                            'is_sample_data' => !$destCampus['is_verified'],
                        ],
                        'backup_options' => [],
                        'latest_departure_time' => min_to_time($classStartMin - $SAME_CAMPUS_WALK_MIN),
                        'late_risk_warning' => false,
                        'gap_minutes' => $gapMinutes,
                        'required_minutes' => $SAME_CAMPUS_WALK_MIN,
                        'reason' => null,
                    ];
                    $prevCampus = $destCampus;
                    $prevEndMin = $classEndMin;
                    continue;
                }

                $nearbyCandidateCount = 0;
                $bestPerRoute = [];

                foreach ($routes as $route) {
                    $stops = $stopsByRoute[$route['id']] ?? [];
                    $firstTripMin = parse_time_min($route['first_trip_time']);
                    $lastTripMin = parse_time_min($route['last_trip_time']);
                    $waitMin = (int)ceil(((int)$route['headway_minutes']) / 2);
                    $bestPair = null;

                    $stopCount = count($stops);
                    for ($i = 0; $i < $stopCount; $i++) {
                        $bs = $stops[$i];
                        $walkToStopM = haversine_meters($origin['lat'], $origin['lng'], $bs['lat'], $bs['lng']);
                        if ($walkToStopM > $MAX_WALK_METERS) continue;

                        $busMeters = 0.0;
                        for ($j = $i + 1; $j < $stopCount; $j++) {
                            $busMeters += haversine_meters($stops[$j - 1]['lat'], $stops[$j - 1]['lng'], $stops[$j]['lat'], $stops[$j]['lng']);
                            $as = $stops[$j];
                            $walkToCampusM = haversine_meters($as['lat'], $as['lng'], $destCampus['lat'], $destCampus['lng']);
                            if ($walkToCampusM > $MAX_WALK_METERS) continue;

                            $nearbyCandidateCount++;

                            $walkToStopMin = max(0, (int)ceil((($walkToStopM * $DETOUR_FACTOR) / 1000.0 / $WALK_SPEED_KMH) * 60.0));
                            $walkToCampusMin = max(0, (int)ceil((($walkToCampusM * $DETOUR_FACTOR) / 1000.0 / $WALK_SPEED_KMH) * 60.0));
                            $inVehicleMin = max(1, (int)ceil((($busMeters * $DETOUR_FACTOR) / 1000.0 / $BUS_SPEED_KMH) * 60.0));
                            $totalWalkMin = $walkToStopMin + $walkToCampusMin;
                            $totalMin = $walkToStopMin + $waitMin + $inVehicleMin + $walkToCampusMin + $effectiveBuffer;
                            $depMin = $classStartMin - $totalMin;
                            $estBoardMin = $depMin + $walkToStopMin;

                            if ($depMin < 0 || $estBoardMin < $firstTripMin || $estBoardMin > $lastTripMin) {
                                continue;
                            }

                            $cand = [
                                'mode' => 'bus',
                                'route_id' => $route['id'],
                                'route_code' => $route['route_code'],
                                'route_name' => $route['name'],
                                'source_note' => $route['source_note'],
                                'board_stop' => array_merge($bs, ['distance_meters' => round($walkToStopM, 1)]),
                                'alight_stop' => array_merge($as, ['distance_meters' => round($walkToCampusM, 1)]),
                                'intermediate_stops' => array_slice($stops, $i, $j - $i + 1),
                                'walk_to_stop_minutes' => $walkToStopMin,
                                'wait_minutes' => $waitMin,
                                'in_vehicle_minutes' => $inVehicleMin,
                                'walk_to_campus_minutes' => $walkToCampusMin,
                                'buffer_minutes' => $effectiveBuffer,
                                'total_walk_minutes' => $totalWalkMin,
                                'total_minutes' => $totalMin,
                                'is_sample_data' => (!$bs['is_verified'] || !$as['is_verified'] || !$destCampus['is_verified'] || !$origin['is_verified']),
                                '_walkMetersSum' => $walkToStopM + $walkToCampusM,
                            ];

                            if (
                                !$bestPair ||
                                $cand['total_minutes'] < $bestPair['total_minutes'] ||
                                ($cand['total_minutes'] === $bestPair['total_minutes'] && $cand['total_walk_minutes'] < $bestPair['total_walk_minutes']) ||
                                ($cand['total_minutes'] === $bestPair['total_minutes'] && $cand['total_walk_minutes'] === $bestPair['total_walk_minutes'] && $cand['_walkMetersSum'] < $bestPair['_walkMetersSum'])
                            ) {
                                $bestPair = $cand;
                            }
                        }
                    }

                    if ($bestPair) {
                        $bestPerRoute[] = $bestPair;
                    }
                }

                usort($bestPerRoute, function ($a, $b) {
                    return ($a['total_minutes'] <=> $b['total_minutes'])
                        ?: ($a['total_walk_minutes'] <=> $b['total_walk_minutes'])
                        ?: ($a['_walkMetersSum'] <=> $b['_walkMetersSum'])
                        ?: strcmp($a['route_code'], $b['route_code']);
                });

                $top3 = array_map(function ($x) {
                    unset($x['_walkMetersSum']);
                    return $x;
                }, array_slice($bestPerRoute, 0, 3));

                $bestOption = $top3[0] ?? null;
                $backupOptions = array_slice($top3, 1);
                $requiredMinutes = $bestOption ? $bestOption['total_minutes'] : null;
                $latestDepartureTime = $bestOption ? min_to_time($classStartMin - $bestOption['total_minutes']) : null;
                $lateRiskWarning = $origin['type'] === 'previous_campus'
                    ? ($bestOption ? ($gapMinutes < $requiredMinutes) : true)
                    : false;
                $reason = $bestOption
                    ? null
                    : ($nearbyCandidateCount > 0 ? 'outside_operating_hours' : 'no_route_found');

                $sessions[] = [
                    'schedule_id' => $cls['id'],
                    'subject_name' => $cls['subject_name'],
                    'start_time' => $cls['start_time'],
                    'end_time' => $cls['end_time'],
                    'room' => $cls['room'],
                    'origin' => $origin,
                    'destination_campus' => $destCampus,
                    'same_campus' => false,
                    'best_option' => $bestOption,
                    'backup_options' => $backupOptions,
                    'latest_departure_time' => $latestDepartureTime,
                    'late_risk_warning' => $lateRiskWarning,
                    'gap_minutes' => $gapMinutes,
                    'required_minutes' => $requiredMinutes,
                    'reason' => $reason,
                ];

                $prevCampus = $destCampus;
                $prevEndMin = $classEndMin;
            }

            json_out([
                'day_of_week' => $dayOfWeek,
                'timezone' => 'Asia/Ho_Chi_Minh',
                'effective_buffer_minutes' => $effectiveBuffer,
                'has_default_home' => (bool)$defaultHome,
                'direct_routes_only' => true,
                'sessions' => $sessions,
            ]);
        }

        default:
            json_err('Unknown API action.', 404);
    }
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_err('Lỗi máy chủ PHP/MySQL: ' . $e->getMessage(), 500);
}

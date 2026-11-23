import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SUPABASE_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(SUPABASE_DIR, 'migrations');

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';

let db;
let campusesByCode = {};
let routesByCode = {};

/**
 * Runs a callback inside a transaction as a specific Supabase role and JWT subject.
 * Always commits or rolls back cleanly so role settings never leak across queries.
 */
async function asRole(role, userId, fn) {
  return db.transaction(async (tx) => {
    if (userId) {
      await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    } else {
      await tx.query("SELECT set_config('request.jwt.claim.sub', '', true)");
    }
    await tx.exec(`SET LOCAL ROLE ${role};`);
    return fn(tx);
  });
}

describe('HUTECH BusMate Backend: Migrations, RLS & recommend_routes RPC', () => {
  before(async () => {
    db = new PGlite();

    // 1. Load test-only Supabase auth shim
    const shimSql = await fs.readFile(path.join(__dirname, 'auth_shim.sql'), 'utf8');
    await db.exec(shimSql);

    // 2. Run numbered migrations in strict ascending order
    const migrationFiles = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort();
    assert.ok(migrationFiles.length >= 4, 'Expected at least 4 numbered migration files');

    for (const file of migrationFiles) {
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      await db.exec(sql);
    }

    // 3. Load sample seed.sql
    const seedSql = await fs.readFile(path.join(SUPABASE_DIR, 'seed.sql'), 'utf8');
    await db.exec(seedSql);

    // 4. Create two test users in auth.users (triggers auto-create profiles)
    await db.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data)
       VALUES
         ($1, 'student.a@hutech.edu.vn', '{"full_name":"Nguyen Van A"}'::jsonb),
         ($2, 'student.b@hutech.edu.vn', '{"full_name":"Tran Thi B"}'::jsonb)`,
      [USER_A_ID, USER_B_ID]
    );

    const campusRes = await db.query('SELECT id, code, is_verified FROM public.campuses');
    for (const row of campusRes.rows) {
      campusesByCode[row.code] = row;
    }

    const routeRes = await db.query('SELECT id, route_code, source_note FROM public.bus_routes');
    for (const row of routeRes.rows) {
      routesByCode[row.route_code] = row;
    }
  });

  it('01. Seeds 5 HUTECH campuses and fictional MAU-* routes all flagged as unverified sample data', async () => {
    const expectedCodes = ['SAIGON', 'DBP_D', 'UVK', 'THUDUC_E', 'HITECH_R'];
    for (const code of expectedCodes) {
      assert.ok(campusesByCode[code], `Missing campus ${code}`);
      assert.equal(campusesByCode[code].is_verified, false, `Campus ${code} must have is_verified=false`);
    }

    const routeCodes = Object.keys(routesByCode);
    assert.ok(routeCodes.length >= 3, 'Expected multiple sample bus routes');
    for (const code of routeCodes) {
      assert.match(code, /^MAU-\d{2}$/, `Sample route code ${code} must follow fictional MAU-XX format`);
      assert.match(
        routesByCode[code].source_note.toLowerCase(),
        /dữ liệu mẫu/,
        `Route ${code} source_note must clearly state sample data`
      );
    }

    const unverifiedStops = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM public.bus_stops WHERE is_verified = true'
    );
    assert.equal(unverifiedStops.rows[0].cnt, 0, 'All sample bus_stops must have is_verified=false');
  });

  it('02. Auto-creates profiles row via auth.users trigger with default buffer_minutes = 10', async () => {
    const res = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT id, full_name, buffer_minutes FROM public.profiles')
    );
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0].id, USER_A_ID);
    assert.equal(res.rows[0].full_name, 'Nguyen Van A');
    assert.equal(res.rows[0].buffer_minutes, 10);
  });

  it('03. First class of the day from default home returns best_option, up to 2 backup_options, latest_departure_time and is_sample_data=true', async () => {
    // Save default home near Hang Xanh / 276 Dien Bien Phu (~150m from MAU-01/02/05 stops)
    await asRole('authenticated', USER_A_ID, async (tx) => {
      await tx.query('DELETE FROM public.saved_places');
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 1');

      await tx.query(
        `INSERT INTO public.saved_places (user_id, label, address, lat, lng, is_default)
         VALUES ($1, 'Nha tro Binh Thanh', 'Gan 475A Dien Bien Phu', 10.80170, 106.71450, true)`,
        [USER_A_ID]
      );

      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES ($1, 'Lap trinh di dong', 1, TIME '08:30:00', TIME '10:30:00', $2, 'E1-04.01')`,
        [USER_A_ID, campusesByCode.THUDUC_E.id]
      );
    });

    const rpc = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(1) AS result')
    );
    const data = rpc.rows[0].result;

    assert.equal(data.day_of_week, 1);
    assert.equal(data.timezone, 'Asia/Ho_Chi_Minh');
    assert.equal(data.effective_buffer_minutes, 10);
    assert.equal(data.has_default_home, true);
    assert.equal(data.sessions.length, 1);

    const session = data.sessions[0];
    assert.equal(session.origin.type, 'home');
    assert.equal(session.same_campus, false);
    assert.equal(session.late_risk_warning, false);
    assert.equal(session.reason, null);
    assert.ok(session.best_option, 'Expected a best_option');
    assert.equal(session.best_option.mode, 'bus');
    assert.equal(session.best_option.is_sample_data, true);
    assert.equal(session.best_option.buffer_minutes, 10);
    assert.ok(session.best_option.route_code.startsWith('MAU-'));
    assert.ok(session.best_option.board_stop.distance_meters <= 800);
    assert.ok(session.best_option.alight_stop.distance_meters <= 800);

    // Total minutes must equal sum of all components
    const b = session.best_option;
    assert.equal(
      b.total_minutes,
      b.walk_to_stop_minutes + b.wait_minutes + b.in_vehicle_minutes + b.walk_to_campus_minutes + b.buffer_minutes
    );

    // Up to 2 backup options sorted ascending by total_minutes (tie-break by total_walk_minutes)
    assert.equal(session.backup_options.length, 2, 'Expected 2 backup options from Binh Thanh to Thu Duc E');
    const allOptions = [session.best_option, ...session.backup_options];
    for (let i = 1; i < allOptions.length; i++) {
      const prev = allOptions[i - 1];
      const curr = allOptions[i];
      assert.ok(
        prev.total_minutes < curr.total_minutes ||
          (prev.total_minutes === curr.total_minutes && prev.total_walk_minutes <= curr.total_walk_minutes),
        'Options must be sorted by total_minutes ASC, then total_walk_minutes ASC'
      );
    }

    // Verify latest_departure_time = start_time (08:30 = 510 min) - total_minutes
    const expectedDepMin = 8 * 60 + 30 - b.total_minutes;
    const hh = String(Math.floor(expectedDepMin / 60)).padStart(2, '0');
    const mm = String(expectedDepMin % 60).padStart(2, '0');
    assert.equal(session.latest_departure_time, `${hh}:${mm}:00`);
  });

  it('04. Campus transfer with sufficient break sets late_risk_warning = false', async () => {
    await asRole('authenticated', USER_A_ID, async (tx) => {
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 2');
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES
           ($1, 'Co so du lieu', 2, TIME '07:30:00', TIME '09:30:00', $2, 'A-03.05'),
           ($1, 'Tri tue nhan tao', 2, TIME '12:30:00', TIME '14:30:00', $3, 'E1-05.02')`,
        [USER_A_ID, campusesByCode.SAIGON.id, campusesByCode.THUDUC_E.id]
      );
    });

    const rpc = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(2) AS result')
    );
    const sessions = rpc.rows[0].result.sessions;
    assert.equal(sessions.length, 2);

    const second = sessions[1];
    assert.equal(second.origin.type, 'previous_campus');
    assert.equal(second.same_campus, false);
    assert.equal(second.gap_minutes, 180);
    assert.ok(second.required_minutes < second.gap_minutes);
    assert.equal(second.late_risk_warning, false);
    assert.ok(second.best_option);
  });

  it('05. Campus transfer with insufficient break sets late_risk_warning = true with gap_minutes and required_minutes', async () => {
    await asRole('authenticated', USER_A_ID, async (tx) => {
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 3');
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES
           ($1, 'Mang may tinh', 3, TIME '07:30:00', TIME '09:30:00', $2, 'A-02.01'),
           ($1, 'Thuc hanh IoT', 3, TIME '09:45:00', TIME '11:45:00', $3, 'E1-02.04')`,
        [USER_A_ID, campusesByCode.SAIGON.id, campusesByCode.THUDUC_E.id]
      );
    });

    const rpc = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(3) AS result')
    );
    const second = rpc.rows[0].result.sessions[1];
    assert.equal(second.origin.type, 'previous_campus');
    assert.equal(second.gap_minutes, 15);
    assert.ok(second.required_minutes > 15, 'SAIGON -> THUDUC_E must require more than 15 minutes');
    assert.equal(second.late_risk_warning, true);
  });

  it('06. Consecutive classes at the same campus require walking only (no bus)', async () => {
    await asRole('authenticated', USER_A_ID, async (tx) => {
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 4');
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES
           ($1, 'Toan roi rac', 4, TIME '07:30:00', TIME '09:30:00', $2, 'A-01.02'),
           ($1, 'Cau truc du lieu', 4, TIME '09:40:00', TIME '11:40:00', $2, 'B-04.01')`,
        [USER_A_ID, campusesByCode.SAIGON.id]
      );
    });

    const rpc = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(4) AS result')
    );
    const second = rpc.rows[0].result.sessions[1];
    assert.equal(second.same_campus, true);
    assert.equal(second.best_option.mode, 'walk_only');
    assert.equal(second.best_option.route_code, null);
    assert.equal(second.best_option.in_vehicle_minutes, 0);
    assert.equal(second.best_option.wait_minutes, 0);
    assert.ok(second.best_option.walk_to_campus_minutes > 0);
    assert.deepEqual(second.backup_options, []);
    assert.equal(second.late_risk_warning, false);
  });

  it('07. Class outside bus operating hours returns empty option with reason = outside_operating_hours without throwing', async () => {
    await asRole('authenticated', USER_A_ID, async (tx) => {
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 5');
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES ($1, 'Lop toi muon', 5, TIME '22:45:00', TIME '23:30:00', $2, 'E1-01.01')`,
        [USER_A_ID, campusesByCode.THUDUC_E.id]
      );
    });

    const rpc = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(5) AS result')
    );
    const session = rpc.rows[0].result.sessions[0];
    assert.equal(session.best_option, null);
    assert.deepEqual(session.backup_options, []);
    assert.equal(session.latest_departure_time, null);
    assert.equal(session.reason, 'outside_operating_hours');
  });

  it('08. Origin without any bus stop within 800m returns empty option with reason = no_route_found', async () => {
    // User B lives far outside 800m from all seeded bus stops (e.g. Nha Be)
    await asRole('authenticated', USER_B_ID, async (tx) => {
      await tx.query('DELETE FROM public.saved_places');
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 6');

      await tx.query(
        `INSERT INTO public.saved_places (user_id, label, address, lat, lng, is_default)
         VALUES ($1, 'Nha xa tram', 'Huyen Nha Be', 10.69000, 106.74000, true)`,
        [USER_B_ID]
      );

      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES ($1, 'Kien truc may tinh', 6, TIME '09:00:00', TIME '11:00:00', $2, 'A-05.01')`,
        [USER_B_ID, campusesByCode.SAIGON.id]
      );
    });

    const rpc = await asRole('authenticated', USER_B_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(6) AS result')
    );
    const session = rpc.rows[0].result.sessions[0];
    assert.equal(session.best_option, null);
    assert.deepEqual(session.backup_options, []);
    assert.equal(session.reason, 'no_route_found');
  });

  it('09. Missing default home returns reason = no_default_home without throwing', async () => {
    await asRole('authenticated', USER_B_ID, async (tx) => {
      await tx.query('DELETE FROM public.saved_places');
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 7');
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id, room)
         VALUES ($1, 'Do an co so', 7, TIME '09:00:00', TIME '11:00:00', $2, 'U-02.01')`,
        [USER_B_ID, campusesByCode.UVK.id]
      );
    });

    const rpc = await asRole('authenticated', USER_B_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(7) AS result')
    );
    const data = rpc.rows[0].result;
    assert.equal(data.has_default_home, false);
    assert.equal(data.sessions[0].best_option, null);
    assert.equal(data.sessions[0].reason, 'no_default_home');
  });

  it('10. Custom buffer_minutes resolves from param, falls back to profile, and clamps strictly to [5, 20]', async () => {
    // Update User A profile buffer to 15
    await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('UPDATE public.profiles SET buffer_minutes = 15 WHERE id = $1', [USER_A_ID])
    );

    const fromProfile = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(1) AS result')
    );
    assert.equal(fromProfile.rows[0].result.effective_buffer_minutes, 15);
    assert.equal(fromProfile.rows[0].result.sessions[0].best_option.buffer_minutes, 15);

    const clampedLow = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(1, 2) AS result')
    );
    assert.equal(clampedLow.rows[0].result.effective_buffer_minutes, 5);
    assert.equal(clampedLow.rows[0].result.sessions[0].best_option.buffer_minutes, 5);

    const clampedHigh = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(1, 45) AS result')
    );
    assert.equal(clampedHigh.rows[0].result.effective_buffer_minutes, 20);
    assert.equal(clampedHigh.rows[0].result.sessions[0].best_option.buffer_minutes, 20);

    // CHECK constraint rejects updating profiles.buffer_minutes outside 5-20
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query('UPDATE public.profiles SET buffer_minutes = 25 WHERE id = $1', [USER_A_ID])
      ),
      /chk_profiles_buffer_minutes/
    );
  });

  it('11. RLS isolation: User A cannot read, insert, update, or delete User B data across all user tables', async () => {
    // Seed a favorite_route and saved_place for User B
    await asRole('authenticated', USER_B_ID, async (tx) => {
      await tx.query(
        `INSERT INTO public.saved_places (user_id, label, address, lat, lng, is_default)
         VALUES ($1, 'Nha User B', 'Thu Duc', 10.8550, 106.7850, true)`,
        [USER_B_ID]
      );
      await tx.query(
        `INSERT INTO public.favorite_routes (user_id, route_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [USER_B_ID, routesByCode['MAU-01'].id]
      );
    });

    // User A SELECT cannot see User B rows
    const profA = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT id FROM public.profiles WHERE id = $1', [USER_B_ID])
    );
    assert.equal(profA.rows.length, 0);

    const schedA = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT id FROM public.class_schedule WHERE user_id = $1', [USER_B_ID])
    );
    assert.equal(schedA.rows.length, 0);

    const placesA = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT id FROM public.saved_places WHERE user_id = $1', [USER_B_ID])
    );
    assert.equal(placesA.rows.length, 0);

    const favsA = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT id FROM public.favorite_routes WHERE user_id = $1', [USER_B_ID])
    );
    assert.equal(favsA.rows.length, 0);

    // User A INSERT pretending to be User B must fail RLS WITH CHECK
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.saved_places (user_id, label, lat, lng)
           VALUES ($1, 'Spoofed', 10.8, 106.7)`,
          [USER_B_ID]
        )
      ),
      /row-level security/i
    );

    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id)
           VALUES ($1, 'Spoofed', 1, TIME '08:00', TIME '09:00', $2)`,
          [USER_B_ID, campusesByCode.SAIGON.id]
        )
      ),
      /row-level security/i
    );

    // User A UPDATE / DELETE targeting User B rows affects 0 rows
    const updB = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query("UPDATE public.profiles SET full_name = 'Hacked' WHERE id = $1 RETURNING id", [USER_B_ID])
    );
    assert.equal(updB.rows.length, 0);

    const delB = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('DELETE FROM public.saved_places WHERE user_id = $1 RETURNING id', [USER_B_ID])
    );
    assert.equal(delB.rows.length, 0);
  });

  it('12. Client roles cannot write campuses, bus_routes, or bus_stops; anon cannot execute recommend_routes', async () => {
    // authenticated CAN read catalog tables
    const canRead = await asRole('authenticated', USER_A_ID, (tx) =>
      tx.query('SELECT COUNT(*)::int AS cnt FROM public.campuses')
    );
    assert.equal(canRead.rows[0].cnt, 5);

    // authenticated CANNOT insert/update/delete campuses, bus_routes, bus_stops
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.campuses (code, name, address, lat, lng)
           VALUES ('FAKE', 'Fake', 'Fake', 10.8, 106.7)`
        )
      ),
      /permission denied/i
    );

    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.bus_routes (route_code, name, first_trip_time, last_trip_time, headway_minutes, source_note)
           VALUES ('MAU-99', 'Fake', TIME '06:00', TIME '20:00', 10, 'Fake')`
        )
      ),
      /permission denied/i
    );

    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query("UPDATE public.bus_stops SET name = 'Tampered'")
      ),
      /permission denied/i
    );

    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query('DELETE FROM public.bus_routes')
      ),
      /permission denied/i
    );

    // anon CANNOT select catalog tables or execute recommend_routes
    await assert.rejects(
      asRole('anon', null, (tx) => tx.query('SELECT * FROM public.campuses')),
      /permission denied/i
    );

    await assert.rejects(
      asRole('anon', null, (tx) => tx.query('SELECT public.recommend_routes(1)')),
      /permission denied/i
    );
  });

  it('13. Tie-breaker prefers option with less total walking when total_minutes are equal', async () => {
    // Insert two temporary tie-break routes under superuser to verify deterministic tie-breaking
    const testCampusRes = await db.query(
      `INSERT INTO public.campuses (code, name, address, lat, lng, is_verified)
       VALUES ('TEST_TIE', 'Test Tie Campus', 'Test', 10.90000, 106.90000, true)
       RETURNING id`
    );
    const tieCampusId = testCampusRes.rows[0].id;

    // Route TIE-WALK: stop is 500m away from origin, shorter headway (2 min -> wait 1 min)
    // Route TIE-LESSWALK: stop is 0m away from origin, longer headway so total_minutes matches
    // Let's compute exact distances so both routes tie on total_minutes:
    // Origin: (10.90000, 106.87000) -> Campus: (10.90000, 106.90000) (~3,275m)
    // Route A (TIE-A): board at origin (0m walk -> 0 min), alight at campus (0m walk -> 0 min),
    //   in_vehicle ~15 min, headway = 28 -> wait = 14 min -> total = 0 + 14 + 15 + 0 + 10 = 39
    // Route B (TIE-B): board 400m from origin (~7 min walk), alight at campus (0m walk),
    //   in_vehicle ~14 min, headway = 16 -> wait = 8 min -> let's adjust headway dynamically inside test!
    await db.query(
      `INSERT INTO public.bus_routes (route_code, name, first_trip_time, last_trip_time, headway_minutes, source_note)
       VALUES
         ('TIE-A', 'Tie Route Less Walk', TIME '06:00', TIME '20:00', 24, 'Dữ liệu mẫu test'),
         ('TIE-B', 'Tie Route More Walk', TIME '06:00', TIME '20:00', 10, 'Dữ liệu mẫu test')`
    );
    const tieRoutes = await db.query(
      "SELECT id, route_code FROM public.bus_routes WHERE route_code IN ('TIE-A', 'TIE-B')"
    );
    const idA = tieRoutes.rows.find((r) => r.route_code === 'TIE-A').id;
    const idB = tieRoutes.rows.find((r) => r.route_code === 'TIE-B').id;

    // TIE-A: stops right at origin & campus (0m walk)
    await db.query(
      `INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
       VALUES
         ($1, 1, 'Stop A1', 10.90000, 106.87000, true),
         ($1, 2, 'Stop A2', 10.90000, 106.90000, true)`,
      [idA]
    );
    // TIE-B: board stop 400m north of origin (~7 min walk), alight at campus (0m walk)
    await db.query(
      `INSERT INTO public.bus_stops (route_id, stop_order, name, lat, lng, is_verified)
       VALUES
         ($1, 1, 'Stop B1', 10.90360, 106.87000, true),
         ($1, 2, 'Stop B2', 10.90000, 106.90000, true)`,
      [idB]
    );

    await asRole('authenticated', USER_B_ID, async (tx) => {
      await tx.query('DELETE FROM public.saved_places');
      await tx.query('DELETE FROM public.class_schedule WHERE day_of_week = 5');
      await tx.query(
        `INSERT INTO public.saved_places (user_id, label, lat, lng, is_default)
         VALUES ($1, 'Tie Origin', 10.90000, 106.87000, true)`,
        [USER_B_ID]
      );
      await tx.query(
        `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id)
         VALUES ($1, 'Tie Subject', 5, TIME '10:00', TIME '11:30', $2)`,
        [USER_B_ID, tieCampusId]
      );
    });

    // Run once to read exact in_vehicle_minutes and adjust TIE-A headway so total_minutes match exactly
    let res = await asRole('authenticated', USER_B_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(5, 10) AS result')
    );
    const opts = [res.rows[0].result.sessions[0].best_option, ...res.rows[0].result.sessions[0].backup_options];
    const optA = opts.find((o) => o.route_code === 'TIE-A');
    const optB = opts.find((o) => o.route_code === 'TIE-B');
    const neededWaitA = optB.total_minutes - (optA.total_minutes - optA.wait_minutes);
    assert.ok(neededWaitA > 0, 'Expected positive wait adjustment for exact tie');

    await db.query('UPDATE public.bus_routes SET headway_minutes = $1 WHERE id = $2', [
      neededWaitA * 2,
      idA
    ]);

    res = await asRole('authenticated', USER_B_ID, (tx) =>
      tx.query('SELECT public.recommend_routes(5, 10) AS result')
    );
    const session = res.rows[0].result.sessions[0];
    assert.equal(session.best_option.route_code, 'TIE-A', 'Route with less walking must win tie-breaker');
    assert.equal(session.backup_options[0].route_code, 'TIE-B');
    assert.equal(session.best_option.total_minutes, session.backup_options[0].total_minutes);
    assert.ok(session.best_option.total_walk_minutes < session.backup_options[0].total_walk_minutes);
    // Also verify is_sample_data = false when all stops and destination campus are verified
    assert.equal(session.best_option.is_sample_data, false);
  });

  it('14. Enforces schema CHECK constraints and rejects invalid RPC day_of_week', async () => {
    // start_time >= end_time rejected
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id)
           VALUES ($1, 'Invalid Time', 1, TIME '10:00', TIME '09:00', $2)`,
          [USER_A_ID, campusesByCode.SAIGON.id]
        )
      ),
      /chk_class_schedule_time/
    );

    // day_of_week outside 1-7 rejected
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.class_schedule (user_id, subject_name, day_of_week, start_time, end_time, campus_id)
           VALUES ($1, 'Invalid Day', 8, TIME '08:00', TIME '09:00', $2)`,
          [USER_A_ID, campusesByCode.SAIGON.id]
        )
      ),
      /chk_class_schedule_day/
    );

    // Invalid lat rejected
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query(
          `INSERT INTO public.saved_places (user_id, label, lat, lng)
           VALUES ($1, 'Bad Lat', 95.0, 106.7)`,
          [USER_A_ID]
        )
      ),
      /chk_saved_places_lat/
    );

    // Invalid RPC p_day_of_week rejected cleanly
    await assert.rejects(
      asRole('authenticated', USER_A_ID, (tx) =>
        tx.query('SELECT public.recommend_routes(9)')
      ),
      /between 1 and 7/i
    );
  });
});

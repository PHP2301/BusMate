import { ROUTING_CFG, haversineMeters, minutesToPgTime, buildNetwork, withTransfers } from './transfers.js';
import { APP_CONFIG } from '../config.js';
import { makeScheduleKey } from './importer.js';
import { clampBufferMinutes, parseTimeToMinutes } from './utils.js';

const DEMO_STORAGE_KEY = 'hutech_busmate_demo_state_v2';

// Pinned supabase-js CDN module (loaded lazily only in Live Supabase mode)
const SUPABASE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

export const DEMO_SCENARIOS = Object.freeze([
  { id: 'live_demo_schedule', label: 'Theo lịch học & nơi ở của bạn', file: null },
  { id: 'with_routes', label: 'Mẫu: Có tuyến + 2 dự phòng', file: 'recommend_with_routes.json' },
  { id: 'late_risk', label: 'Mẫu: Cảnh báo trễ & Không tuyến thẳng', file: 'recommend_late_risk_warning.json' },
  { id: 'same_campus', label: 'Mẫu: Cùng cơ sở (Đi bộ)', file: 'recommend_same_campus.json' },
  { id: 'outside_hours', label: 'Mẫu: Ngoài giờ hoạt động', file: 'recommend_outside_operating_hours.json' },
  { id: 'no_route', label: 'Mẫu: Không có trạm trong 800m', file: 'recommend_no_route_found.json' },
  { id: 'no_home', label: 'Mẫu: Chưa đặt nhà mặc định', file: 'recommend_no_default_home.json' }
]);

let supabaseClient = null;
const fixtureCache = new Map();

function isXamppMode() {
  return !APP_CONFIG.IS_DEMO_MODE && APP_CONFIG.BACKEND_MODE === 'xampp';
}

async function xamppRequest(action, { method = 'GET', query = null, body = null } = {}) {
  const params = new URLSearchParams({ action });
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== null && v !== undefined && v !== '') {
        params.set(k, String(v));
      }
    }
  }
  const url = `${APP_CONFIG.XAMPP_API_URL}?${params.toString()}`;
  const opts = {
    method,
    credentials: 'include',
    headers: {}
  };
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const resp = await fetch(url, opts);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Lỗi máy chủ XAMPP (${resp.status})`);
  }
  return data;
}

async function loadFixture(filename) {
  if (fixtureCache.has(filename)) {
    return structuredClone(fixtureCache.get(filename));
  }
  const resp = await fetch(`./fixtures/${filename}`);
  if (!resp.ok) {
    throw new Error(`Không thể tải fixture mẫu (${filename})`);
  }
  const data = await resp.json();
  fixtureCache.set(filename, data);
  return structuredClone(data);
}

async function getSupabase() {
  if (APP_CONFIG.IS_DEMO_MODE) return null;
  if (!supabaseClient) {
    const mod = await import(SUPABASE_ESM_URL);
    supabaseClient = mod.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);
  }
  return supabaseClient;
}

// Share only the public route catalog between concurrent day and week requests.
let networkRequest;
async function fetchNetwork() {
  if (isXamppMode()) {
    const [routes, stops] = await Promise.all([xamppRequest('bus_routes'), xamppRequest('bus_stops')]);
    return buildNetwork(routes, stops);
  }
  const sb = await getSupabase();
  async function catalog(table) {
    const rows = [];
    const pageSize = 500;
    while (true) {
      const { data, error } = await sb.from(table).select('*').order('id')
        .range(rows.length, rows.length + pageSize - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < pageSize) return rows;
    }
  }
  const [routes, stops] = await Promise.all([catalog('bus_routes'), catalog('bus_stops')]);
  return buildNetwork(routes, stops);
}

function loadNetwork() {
  if (!networkRequest) {
    networkRequest = fetchNetwork().finally(() => { networkRequest = null; });
  }
  return networkRequest;
}

function getDefaultDemoState() {
  return {
    signedIn: true,
    user: {
      id: '4d6f57e6-19e5-4bf0-a271-a553014a8532',
      email: 'phamphuoclk23012005@gmail.com',
      role: 'admin'
    },
    profile: {
      id: '4d6f57e6-19e5-4bf0-a271-a553014a8532',
      full_name: 'Phạm Hữu Phước',
      phone: '0345122301',
      student_code: '2380600001',
      role: 'admin',
      buffer_minutes: APP_CONFIG.DEFAULT_BUFFER_MINUTES,
      dark_mode: false
    },
    places: [
      {
        id: 'place-co-ba-1',
        label: 'Nhà ở (Tiệm Chay Cô Ba)',
        address: 'Gần Tiệm Chay Cô Ba, Phường Thạnh Mỹ Tây, Quận Bình Thạnh, TP.HCM',
        lat: 10.8038572,
        lng: 106.7163139,
        is_default: true
      }
    ],
    schedule: [
      {
        id: 'sched-php-1',
        subject_name: 'Thiết kế dự án - SKL121',
        day_of_week: 1,
        start_time: '12:30:00',
        end_time: '16:40:00',
        campus_id: 'c1000000-0000-4000-8000-000000000001',
        room: 'B-08.09'
      },
      {
        id: 'sched-php-2',
        subject_name: 'Thể hình - Thẩm mỹ 3 - PHT312',
        day_of_week: 2,
        start_time: '18:00:00',
        end_time: '20:30:00',
        campus_id: 'c1000000-0000-4000-8000-000000000001',
        room: 'A-09.02/2'
      },
      {
        id: 'sched-php-3',
        subject_name: 'Phát triển phần mềm mã nguồn mở - CMP187',
        day_of_week: 3,
        start_time: '07:30:00',
        end_time: '11:40:00',
        campus_id: 'c1000000-0000-4000-8000-000000000001',
        room: 'B-10.10'
      },
      {
        id: 'sched-php-4',
        subject_name: 'Thực hành Thiết kế Dự án (Khu E)',
        day_of_week: 4,
        start_time: '08:00:00',
        end_time: '11:00:00',
        campus_id: 'c1000000-0000-4000-8000-000000000004',
        room: 'E1-04.01'
      }
    ],
    favoriteRouteIds: ['r1500000-0000-4000-8000-000000000150']
  };
}

function readDemoState() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return getDefaultDemoState();
    return { ...getDefaultDemoState(), ...JSON.parse(raw) };
  } catch {
    return getDefaultDemoState();
  }
}

function writeDemoState(next) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function adjustFixtureBuffer(fixtureData, targetBuffer) {
  const clamped = clampBufferMinutes(targetBuffer);
  const delta = clamped - (fixtureData.effective_buffer_minutes ?? 10);
  fixtureData.effective_buffer_minutes = clamped;
  if (delta === 0) return fixtureData;

  for (const session of fixtureData.sessions || []) {
    const adjustOpt = (opt) => {
      if (!opt || opt.mode !== 'bus') return;
      opt.buffer_minutes = clamped;
      opt.total_minutes = Math.max(1, opt.total_minutes + delta);
    };
    adjustOpt(session.best_option);
    (session.backup_options || []).forEach(adjustOpt);

    if (session.best_option && session.best_option.mode === 'bus') {
      session.required_minutes = session.best_option.total_minutes;
      const startMin = parseTimeToMinutes(session.start_time);
      if (startMin !== null && startMin - session.best_option.total_minutes >= 0) {
        session.latest_departure_time = minutesToPgTime(startMin - session.best_option.total_minutes);
      }
      if (session.origin && session.origin.type === 'previous_campus' && session.gap_minutes !== null) {
        session.late_risk_warning = session.gap_minutes < session.required_minutes;
      }
    }
  }
  return fixtureData;
}

/**
 * Local Demo engine mirroring SQL recommend_routes(p_day_of_week, p_buffer_minutes)
 * so user-imported schedules and user-picked home locations work end-to-end in Demo Mode.
 */
async function computeDemoRecommendationsForDay(dayOfWeek, bufferMinutes) {
  const state = readDemoState();
  const [campuses, routes, allStops] = await Promise.all([
    loadFixture('campuses.json'),
    loadFixture('bus_routes.json'),
    loadFixture('bus_stops.json')
  ]);

  const effectiveBuffer = clampBufferMinutes(
    bufferMinutes !== null && bufferMinutes !== undefined
      ? bufferMinutes
      : state.profile.buffer_minutes
  );

  const campusById = new Map(campuses.map((c) => [c.id, c]));
  const stopsByRouteCode = new Map();
  for (const stop of allStops) {
    if (!stopsByRouteCode.has(stop.route_code)) {
      stopsByRouteCode.set(stop.route_code, []);
    }
    stopsByRouteCode.get(stop.route_code).push(stop);
  }
  for (const list of stopsByRouteCode.values()) {
    list.sort((a, b) => a.stop_order - b.stop_order);
  }

  const defaultHome = state.places.find((p) => p.is_default) || null;
  const dayClasses = state.schedule
    .filter((s) => Number(s.day_of_week) === Number(dayOfWeek))
    .sort((a, b) => a.start_time.localeCompare(b.start_time) || a.end_time.localeCompare(b.end_time));

  const sessions = [];
  let prevCampus = null;
  let prevEndMin = null;

  for (const cls of dayClasses) {
    const destCampus = campusById.get(cls.campus_id);
    if (!destCampus) continue;

    const classStartMin = parseTimeToMinutes(cls.start_time);
    const classEndMin = parseTimeToMinutes(cls.end_time);

    if (!prevCampus && !defaultHome) {
      sessions.push({
        schedule_id: cls.id,
        subject_name: cls.subject_name,
        start_time: cls.start_time,
        end_time: cls.end_time,
        room: cls.room || null,
        origin: null,
        destination_campus: destCampus,
        same_campus: false,
        best_option: null,
        backup_options: [],
        latest_departure_time: null,
        late_risk_warning: false,
        gap_minutes: null,
        required_minutes: null,
        reason: 'no_default_home'
      });
      prevCampus = destCampus;
      prevEndMin = classEndMin;
      continue;
    }

    const origin = prevCampus
      ? {
          type: 'previous_campus',
          label: prevCampus.name,
          lat: prevCampus.lat,
          lng: prevCampus.lng,
          is_verified: prevCampus.is_verified
        }
      : {
          type: 'home',
          label: defaultHome.label,
          lat: Number(defaultHome.lat),
          lng: Number(defaultHome.lng),
          is_verified: true
        };

    const gapMinutes = prevCampus ? classStartMin - prevEndMin : null;
    const sameCampus = Boolean(prevCampus && prevCampus.id === destCampus.id);

    if (sameCampus) {
      const walkMin = ROUTING_CFG.SAME_CAMPUS_WALK_MIN;
      sessions.push({
        schedule_id: cls.id,
        subject_name: cls.subject_name,
        start_time: cls.start_time,
        end_time: cls.end_time,
        room: cls.room || null,
        origin,
        destination_campus: destCampus,
        same_campus: true,
        best_option: {
          mode: 'walk_only',
          route_id: null,
          route_code: null,
          route_name: null,
          source_note: null,
          board_stop: null,
          alight_stop: null,
          walk_to_stop_minutes: 0,
          wait_minutes: 0,
          in_vehicle_minutes: 0,
          walk_to_campus_minutes: walkMin,
          buffer_minutes: 0,
          total_walk_minutes: walkMin,
          total_minutes: walkMin,
          is_sample_data: !destCampus.is_verified
        },
        backup_options: [],
        latest_departure_time: minutesToPgTime(classStartMin - walkMin),
        late_risk_warning: false,
        gap_minutes: gapMinutes,
        required_minutes: walkMin,
        reason: null
      });
      prevCampus = destCampus;
      prevEndMin = classEndMin;
      continue;
    }

    let nearbyCandidateCount = 0;
    const bestPerRoute = [];

    for (const route of routes) {
      const stops = stopsByRouteCode.get(route.route_code) || [];
      const firstTripMin = parseTimeToMinutes(route.first_trip_time);
      const lastTripMin = parseTimeToMinutes(route.last_trip_time);
      const waitMin = Math.ceil(route.headway_minutes / 2);

      let bestPairForRoute = null;

      for (let i = 0; i < stops.length; i++) {
        const bs = stops[i];
        const walkToStopM = haversineMeters(origin.lat, origin.lng, bs.lat, bs.lng);
        if (walkToStopM > ROUTING_CFG.MAX_WALK_METERS) continue;

        let busMeters = 0;
        for (let j = i + 1; j < stops.length; j++) {
          busMeters += haversineMeters(
            stops[j - 1].lat,
            stops[j - 1].lng,
            stops[j].lat,
            stops[j].lng
          );
          const as = stops[j];
          const walkToCampusM = haversineMeters(as.lat, as.lng, destCampus.lat, destCampus.lng);
          if (walkToCampusM > ROUTING_CFG.MAX_WALK_METERS) continue;

          nearbyCandidateCount++;

          const walkToStopMin = Math.max(
            0,
            Math.ceil(((walkToStopM * ROUTING_CFG.DETOUR_FACTOR) / 1000 / ROUTING_CFG.WALK_SPEED_KMH) * 60)
          );
          const walkToCampusMin = Math.max(
            0,
            Math.ceil(((walkToCampusM * ROUTING_CFG.DETOUR_FACTOR) / 1000 / ROUTING_CFG.WALK_SPEED_KMH) * 60)
          );
          const inVehicleMin = Math.max(
            1,
            Math.ceil(((busMeters * ROUTING_CFG.DETOUR_FACTOR) / 1000 / ROUTING_CFG.BUS_SPEED_KMH) * 60)
          );
          const totalWalkMin = walkToStopMin + walkToCampusMin;
          const totalMin = walkToStopMin + waitMin + inVehicleMin + walkToCampusMin + effectiveBuffer;
          const depMin = classStartMin - totalMin;
          const estBoardMin = depMin + walkToStopMin;

          if (depMin < 0 || estBoardMin < firstTripMin || estBoardMin > lastTripMin) {
            continue;
          }

          const candidate = {
            mode: 'bus',
            route_id: route.id,
            route_code: route.route_code,
            route_name: route.name,
            source_note: route.source_note,
            board_stop: {
              ...bs,
              distance_meters: Number(walkToStopM.toFixed(1))
            },
            alight_stop: {
              ...as,
              distance_meters: Number(walkToCampusM.toFixed(1))
            },
            intermediate_stops: stops.slice(i, j + 1),
            walk_to_stop_minutes: walkToStopMin,
            wait_minutes: waitMin,
            in_vehicle_minutes: inVehicleMin,
            walk_to_campus_minutes: walkToCampusMin,
            buffer_minutes: effectiveBuffer,
            total_walk_minutes: totalWalkMin,
            total_minutes: totalMin,
            is_sample_data:
              !bs.is_verified || !as.is_verified || !destCampus.is_verified || !origin.is_verified,
            _walkMetersSum: walkToStopM + walkToCampusM
          };

          if (
            !bestPairForRoute ||
            candidate.total_minutes < bestPairForRoute.total_minutes ||
            (candidate.total_minutes === bestPairForRoute.total_minutes &&
              candidate.total_walk_minutes < bestPairForRoute.total_walk_minutes) ||
            (candidate.total_minutes === bestPairForRoute.total_minutes &&
              candidate.total_walk_minutes === bestPairForRoute.total_walk_minutes &&
              candidate._walkMetersSum < bestPairForRoute._walkMetersSum)
          ) {
            bestPairForRoute = candidate;
          }
        }
      }

      if (bestPairForRoute) {
        bestPerRoute.push(bestPairForRoute);
      }
    }

    bestPerRoute.sort(
      (a, b) =>
        a.total_minutes - b.total_minutes ||
        a.total_walk_minutes - b.total_walk_minutes ||
        a._walkMetersSum - b._walkMetersSum ||
        a.route_code.localeCompare(b.route_code)
    );

    const top3 = bestPerRoute.slice(0, 3).map(({ _walkMetersSum, ...clean }) => clean);
    const bestOption = top3[0] || null;
    const backupOptions = top3.slice(1);
    const requiredMinutes = bestOption ? bestOption.total_minutes : null;
    const latestDepartureTime = bestOption ? minutesToPgTime(classStartMin - bestOption.total_minutes) : null;
    const lateRiskWarning =
      origin.type === 'previous_campus'
        ? bestOption
          ? gapMinutes < requiredMinutes
          : true
        : false;
    const reason = bestOption
      ? null
      : nearbyCandidateCount > 0
        ? 'outside_operating_hours'
        : 'no_route_found';

    sessions.push({
      schedule_id: cls.id,
      subject_name: cls.subject_name,
      start_time: cls.start_time,
      end_time: cls.end_time,
      room: cls.room || null,
      origin,
      destination_campus: destCampus,
      same_campus: false,
      best_option: bestOption,
      backup_options: backupOptions,
      latest_departure_time: latestDepartureTime,
      late_risk_warning: lateRiskWarning,
      gap_minutes: gapMinutes,
      required_minutes: requiredMinutes,
      reason
    });

    prevCampus = destCampus;
    prevEndMin = classEndMin;
  }

  return withTransfers({
    day_of_week: Number(dayOfWeek),
    timezone: APP_CONFIG.TIMEZONE,
    effective_buffer_minutes: effectiveBuffer,
    has_default_home: Boolean(defaultHome),
    sessions
  }, () => buildNetwork(routes, allStops));
}

export const busMateApi = {
  isDemoMode() {
    return APP_CONFIG.IS_DEMO_MODE;
  },

  async getSyncState() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      return {
        ok: true,
        fingerprint: JSON.stringify({
          s: state.schedule,
          p: state.places,
          f: state.favoriteRouteIds,
          pr: state.profile
        }),
        server_time: new Date().toTimeString().slice(0, 8),
        authenticated: Boolean(state.signedIn)
      };
    }
    if (isXamppMode()) {
      return xamppRequest('sync_state');
    }
    return {
      ok: true,
      fingerprint: null,
      server_time: new Date().toTimeString().slice(0, 8),
      authenticated: Boolean(await this.getSession())
    };
  },

  async getSession() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      return state.signedIn ? { user: state.user } : null;
    }
    if (isXamppMode()) {
      const data = await xamppRequest('session');
      return data.session || null;
    }
    const sb = await getSupabase();
    const { data } = await sb.auth.getSession();
    return data.session || null;
  },

  async signIn(email, password) {
    const cleanUser = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (APP_CONFIG.IS_DEMO_MODE) {
      if (cleanUser === 'admin' && cleanPass === '1') {
        const state = readDemoState();
        state.signedIn = true;
        state.user = {
          id: '4d6f57e6-19e5-4bf0-a271-a553014a8532',
          email: 'admin',
          role: 'admin'
        };
        state.profile = {
          ...state.profile,
          id: '4d6f57e6-19e5-4bf0-a271-a553014a8532',
          role: 'admin'
        };
        writeDemoState(state);
        return { user: state.user };
      }
      throw new Error('Sai tên đăng nhập hoặc mật khẩu. Dùng tài khoản: admin / 1');
    }
    if (isXamppMode()) {
      return xamppRequest('signin', { method: 'POST', body: { email: cleanUser, password: cleanPass } });
    }
    const sb = await getSupabase();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signUp(email, password, fullName) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.signedIn = true;
      state.user.email = email || state.user.email;
      state.profile.full_name = fullName || state.profile.full_name;
      writeDemoState(state);
      return { user: state.user };
    }
    if (isXamppMode()) {
      return xamppRequest('signup', {
        method: 'POST',
        body: { email, password, full_name: fullName || '' }
      });
    }
    const sb = await getSupabase();
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName || '' } }
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.signedIn = false;
      writeDemoState(state);
      return;
    }
    if (isXamppMode()) {
      await xamppRequest('signout', { method: 'POST' });
      return;
    }
    const sb = await getSupabase();
    await sb.auth.signOut();
  },

  async getProfile() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return readDemoState().profile;
    }
    if (isXamppMode()) {
      const session = await this.getSession();
      if (!session) return null;
      return xamppRequest('profile');
    }
    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) return null;
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single();
    if (error) throw error;
    return data;
  },

  async updateProfile(patch) {
    const safePatch = { ...patch };
    if (safePatch.buffer_minutes !== undefined) {
      safePatch.buffer_minutes = clampBufferMinutes(safePatch.buffer_minutes);
    }

    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.profile = { ...state.profile, ...safePatch };
      writeDemoState(state);
      return state.profile;
    }
    if (isXamppMode()) {
      return xamppRequest('profile_update', { method: 'POST', body: safePatch });
    }
    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) throw new Error('Vui lòng đăng nhập để lưu cài đặt.');
    const { data, error } = await sb
      .from('profiles')
      .update(safePatch)
      .eq('id', session.user.id)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  },

  async getCampuses({ allowStaticFallback = false } = {}) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return loadFixture('campuses.json');
    }
    if (isXamppMode()) {
      if (!allowStaticFallback) return xamppRequest('campuses');
      const campuses = await xamppRequest('campuses').catch(() => null);
      return Array.isArray(campuses) ? campuses : loadFixture('campuses.json');
    }
    try {
      const sb = await getSupabase();
      const { data, error } = await sb.from('campuses').select('*').order('code', { ascending: true });
      if (error) throw error;
      return data || [];
    } catch {
      // Graceful fallback to static campuses fixture if unauthenticated or network failure
      return loadFixture('campuses.json');
    }
  },

  async getBusRoutes() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return loadFixture('bus_routes.json');
    }
    if (isXamppMode()) {
      return xamppRequest('bus_routes');
    }
    try {
      const sb = await getSupabase();
      const { data, error } = await sb
        .from('bus_routes')
        .select('*')
        .order('route_code', { ascending: true });
      if (error) throw error;
      return data || [];
    } catch {
      return loadFixture('bus_routes.json');
    }
  },

  async getSavedPlaces() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return readDemoState().places;
    }
    if (isXamppMode()) {
      const session = await this.getSession();
      if (!session) return [];
      return xamppRequest('saved_places');
    }
    const session = await this.getSession();
    if (!session) return [];
    const sb = await getSupabase();
    const { data, error } = await sb
      .from('saved_places')
      .select('*')
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async savePlace(placeInput) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      if (placeInput.is_default) {
        state.places = state.places.map((p) => ({ ...p, is_default: false }));
      }
      const next = {
        id: `place-${Date.now()}`,
        label: placeInput.label,
        address: placeInput.address || '',
        lat: Number(placeInput.lat),
        lng: Number(placeInput.lng),
        is_default: Boolean(placeInput.is_default)
      };
      state.places.unshift(next);
      writeDemoState(state);
      return next;
    }
    if (isXamppMode()) {
      return xamppRequest('saved_places_save', { method: 'POST', body: placeInput });
    }

    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) throw new Error('Vui lòng đăng nhập.');

    if (placeInput.is_default) {
      await sb
        .from('saved_places')
        .update({ is_default: false })
        .eq('user_id', session.user.id)
        .eq('is_default', true);
    }

    const { data, error } = await sb
      .from('saved_places')
      .insert({
        user_id: session.user.id,
        label: placeInput.label,
        address: placeInput.address || '',
        lat: Number(placeInput.lat),
        lng: Number(placeInput.lng),
        is_default: Boolean(placeInput.is_default)
      })
      .select('*')
      .single();
    if (error) throw error;
    return data;
  },

  async deletePlace(placeId) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.places = state.places.filter((p) => p.id !== placeId);
      writeDemoState(state);
      return;
    }
    if (isXamppMode()) {
      await xamppRequest('saved_places_delete', { method: 'POST', body: { id: placeId } });
      return;
    }
    const sb = await getSupabase();
    const { error } = await sb.from('saved_places').delete().eq('id', placeId);
    if (error) throw error;
  },

  async getSchedule(dayOfWeek = null) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      const campuses = await this.getCampuses();
      const campusMap = new Map(campuses.map((c) => [c.id, c]));
      return state.schedule
        .filter((s) => (dayOfWeek ? Number(s.day_of_week) === Number(dayOfWeek) : true))
        .map((s) => ({ ...s, campuses: campusMap.get(s.campus_id) || null }))
        .sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time));
    }
    if (isXamppMode()) {
      const session = await this.getSession();
      if (!session) return [];
      return xamppRequest('schedule', { query: { day: dayOfWeek } });
    }
    const session = await this.getSession();
    if (!session) return [];
    const sb = await getSupabase();
    let query = sb
      .from('class_schedule')
      .select('*, campuses(id, code, name, address, lat, lng, is_verified)')
      .order('day_of_week', { ascending: true })
      .order('start_time', { ascending: true });
    if (dayOfWeek) query = query.eq('day_of_week', dayOfWeek);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async upsertSchedule(item) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      if (item.id) {
        state.schedule = state.schedule.map((s) => (s.id === item.id ? { ...s, ...item } : s));
      } else {
        state.schedule.push({ ...item, id: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` });
      }
      writeDemoState(state);
      return item;
    }
    if (isXamppMode()) {
      return xamppRequest('schedule_upsert', { method: 'POST', body: item });
    }
    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) throw new Error('Vui lòng đăng nhập.');

    const payload = {
      user_id: session.user.id,
      subject_name: item.subject_name,
      day_of_week: Number(item.day_of_week),
      start_time: item.start_time,
      end_time: item.end_time,
      campus_id: item.campus_id,
      room: item.room || null
    };

    if (item.id) {
      const { data, error } = await sb
        .from('class_schedule')
        .update(payload)
        .eq('id', item.id)
        .select('*')
        .single();
      if (error) throw error;
      return data;
    }

    const { data, error } = await sb
      .from('class_schedule')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  },

  /**
   * Idempotent batch import for validated CSV/JSON timetable items.
   * Re-checks latest existing schedule right before writing so double-clicks
   * or re-importing the same file never creates duplicate rows.
   */
  async importSchedules(validItems) {
    const existing = await this.getSchedule();
    const existingKeys = new Set(existing.map(makeScheduleKey));
    const toInsert = [];
    let skippedDuplicates = 0;

    for (const item of validItems || []) {
      const key = makeScheduleKey(item);
      if (existingKeys.has(key)) {
        skippedDuplicates++;
        continue;
      }
      existingKeys.add(key);
      toInsert.push(item);
    }

    if (toInsert.length === 0) {
      return { insertedCount: 0, skippedDuplicates, importedDays: [] };
    }

    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      const baseTs = Date.now();
      toInsert.forEach((item, idx) => {
        state.schedule.push({
          id: `sched-imp-${baseTs}-${idx}`,
          subject_name: item.subject_name,
          day_of_week: Number(item.day_of_week),
          start_time: item.start_time,
          end_time: item.end_time,
          campus_id: item.campus_id,
          room: item.room || ''
        });
      });
      writeDemoState(state);
    } else if (isXamppMode()) {
      await xamppRequest('schedule_import', { method: 'POST', body: { rows: toInsert } });
    } else {
      const sb = await getSupabase();
      const session = await this.getSession();
      if (!session) throw new Error('Vui lòng đăng nhập trước khi nhập thời khóa biểu.');

      const rows = toInsert.map((item) => ({
        user_id: session.user.id,
        subject_name: item.subject_name,
        day_of_week: Number(item.day_of_week),
        start_time: item.start_time,
        end_time: item.end_time,
        campus_id: item.campus_id,
        room: item.room || null
      }));

      const { error } = await sb.from('class_schedule').insert(rows);
      if (error) throw error;
    }

    const importedDays = Array.from(new Set(toInsert.map((i) => Number(i.day_of_week)))).sort(
      (a, b) => a - b
    );
    return {
      insertedCount: toInsert.length,
      skippedDuplicates,
      importedDays
    };
  },

  async deleteSchedule(id) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.schedule = state.schedule.filter((s) => s.id !== id);
      writeDemoState(state);
      return;
    }
    if (isXamppMode()) {
      await xamppRequest('schedule_delete', { method: 'POST', body: { id } });
      return;
    }
    const sb = await getSupabase();
    const { error } = await sb.from('class_schedule').delete().eq('id', id);
    if (error) throw error;
  },

  async getFavorites() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      const routes = await this.getBusRoutes();
      const routeMap = new Map(routes.map((r) => [r.id, r]));
      return state.favoriteRouteIds
        .filter((id) => routeMap.has(id))
        .map((id) => ({ id: `fav-${id}`, route_id: id, bus_routes: routeMap.get(id) }));
    }
    if (isXamppMode()) {
      const session = await this.getSession();
      if (!session) return [];
      return xamppRequest('favorites');
    }
    const session = await this.getSession();
    if (!session) return [];
    const sb = await getSupabase();
    const { data, error } = await sb
      .from('favorite_routes')
      .select('*, bus_routes(*)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  async toggleFavorite(routeId) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      const exists = state.favoriteRouteIds.includes(routeId);
      state.favoriteRouteIds = exists
        ? state.favoriteRouteIds.filter((id) => id !== routeId)
        : [routeId, ...state.favoriteRouteIds];
      writeDemoState(state);
      return !exists;
    }
    if (isXamppMode()) {
      const res = await xamppRequest('favorites_toggle', {
        method: 'POST',
        body: { route_id: routeId }
      });
      return Boolean(res.favorited);
    }
    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) throw new Error('Vui lòng đăng nhập.');

    const existing = await sb
      .from('favorite_routes')
      .select('id')
      .eq('route_id', routeId)
      .maybeSingle();

    if (existing.data) {
      const { error } = await sb.from('favorite_routes').delete().eq('id', existing.data.id);
      if (error) throw error;
      return false;
    }

    const { error } = await sb
      .from('favorite_routes')
      .insert({ user_id: session.user.id, route_id: routeId });
    if (error) throw error;
    return true;
  },

  /**
   * Calls POST /rest/v1/rpc/recommend_routes (v1) in Live Supabase mode,
   * GET ./api/index.php?action=recommend_routes in XAMPP MySQL mode,
   * or computes from local Demo state / canonical fixture JSON in Demo mode.
   */
  async recommendRoutes(dayOfWeek, bufferMinutes = null, demoScenarioId = 'live_demo_schedule') {
    if (APP_CONFIG.IS_DEMO_MODE) {
      if (!demoScenarioId || demoScenarioId === 'live_demo_schedule') {
        return computeDemoRecommendationsForDay(dayOfWeek, bufferMinutes);
      }
      const state = readDemoState();
      const chosen =
        DEMO_SCENARIOS.find((s) => s.id === demoScenarioId && s.file) || DEMO_SCENARIOS[1];
      const raw = await loadFixture(chosen.file);
      const effectiveBuf =
        bufferMinutes !== null ? bufferMinutes : state.profile.buffer_minutes;
      const adjusted = adjustFixtureBuffer(raw, effectiveBuf);
      adjusted.day_of_week = dayOfWeek;
      return adjusted;
    }

    const session = await this.getSession();
    if (!session) {
      // Unauthenticated in Live/XAMPP mode: fall back to calculating from demo state so visitors can preview
      return computeDemoRecommendationsForDay(dayOfWeek, bufferMinutes);
    }

    if (isXamppMode()) {
      const day = await xamppRequest('recommend_routes', {
        query: {
          day: Number(dayOfWeek),
          buffer: bufferMinutes !== null && bufferMinutes !== undefined ? clampBufferMinutes(bufferMinutes) : ''
        }
      });
      return withTransfers(day, loadNetwork);
    }

    const sb = await getSupabase();
    const payload = { p_day_of_week: Number(dayOfWeek) };
    if (bufferMinutes !== null && bufferMinutes !== undefined) {
      payload.p_buffer_minutes = clampBufferMinutes(bufferMinutes);
    }
    const { data, error } = await sb.rpc('recommend_routes', payload);
    if (error) throw error;
    return withTransfers(data, loadNetwork);
  },

  /**
   * Fetches recommendations across all active days in the student's weekly timetable
   * for weekly time-savings statistics (each session deduplicated by schedule_id).
   */
  async getWeeklyRecommendations(demoScenarioId = 'live_demo_schedule') {
    if (APP_CONFIG.IS_DEMO_MODE && demoScenarioId && demoScenarioId !== 'live_demo_schedule') {
      const single = await this.recommendRoutes(1, null, demoScenarioId);
      return [single];
    }

    const allSchedule = await this.getSchedule();
    const activeDays = Array.from(
      new Set(allSchedule.map((s) => Number(s.day_of_week)).filter((d) => d >= 1 && d <= 7))
    ).sort((a, b) => a - b);

    if (activeDays.length === 0) return [];

    return Promise.all(
      activeDays.map((day) => this.recommendRoutes(day, null, 'live_demo_schedule'))
    );
  }
};

import { APP_CONFIG } from '../config.js';
import { clampBufferMinutes, parseTimeToMinutes } from './utils.js';

const DEMO_STORAGE_KEY = 'hutech_busmate_demo_state_v1';

// Pinned supabase-js CDN module (loaded lazily only in Live Supabase mode)
const SUPABASE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

export const DEMO_SCENARIOS = Object.freeze([
  { id: 'with_routes', label: 'Có tuyến + 2 dự phòng', file: 'recommend_with_routes.json' },
  { id: 'late_risk', label: 'Cảnh báo trễ & Không tuyến thẳng', file: 'recommend_late_risk_warning.json' },
  { id: 'same_campus', label: 'Cùng cơ sở (Đi bộ)', file: 'recommend_same_campus.json' },
  { id: 'outside_hours', label: 'Ngoài giờ hoạt động', file: 'recommend_outside_operating_hours.json' },
  { id: 'no_route', label: 'Không có trạm trong 800m', file: 'recommend_no_route_found.json' },
  { id: 'no_home', label: 'Chưa đặt nhà mặc định', file: 'recommend_no_default_home.json' }
]);

let supabaseClient = null;
const fixtureCache = new Map();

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

function getDefaultDemoState() {
  return {
    signedIn: true,
    user: {
      id: 'demo-user-0000-0000-0000-000000000001',
      email: 'sinhvien.demo@hutech.edu.vn'
    },
    profile: {
      id: 'demo-user-0000-0000-0000-000000000001',
      full_name: 'Sinh viên HUTECH (Demo)',
      student_code: '2280600001',
      buffer_minutes: APP_CONFIG.DEFAULT_BUFFER_MINUTES,
      dark_mode: false
    },
    places: [
      {
        id: 'place-demo-1',
        label: 'Nhà trọ Bình Thạnh',
        address: 'Gần 475A Điện Biên Phủ, Bình Thạnh, TP.HCM',
        lat: 10.8017,
        lng: 106.7145,
        is_default: true
      }
    ],
    schedule: [
      {
        id: 'sched-demo-1',
        subject_name: 'Lập trình di động',
        day_of_week: 1,
        start_time: '08:30:00',
        end_time: '10:30:00',
        campus_id: 'c1000000-0000-4000-8000-000000000004',
        room: 'E1-04.01'
      },
      {
        id: 'sched-demo-2',
        subject_name: 'Mạng máy tính',
        day_of_week: 3,
        start_time: '07:30:00',
        end_time: '09:30:00',
        campus_id: 'c1000000-0000-4000-8000-000000000001',
        room: 'A-02.01'
      },
      {
        id: 'sched-demo-3',
        subject_name: 'Thực hành IoT',
        day_of_week: 3,
        start_time: '09:45:00',
        end_time: '11:45:00',
        campus_id: 'c1000000-0000-4000-8000-000000000004',
        room: 'E1-02.04'
      }
    ],
    favoriteRouteIds: ['r1000000-0000-4000-8000-000000000001']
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
    // Ignore storage quota errors in restricted browsing modes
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
        const dep = startMin - session.best_option.total_minutes;
        const hh = String(Math.floor(dep / 60)).padStart(2, '0');
        const mm = String(dep % 60).padStart(2, '0');
        session.latest_departure_time = `${hh}:${mm}:00`;
      }
      if (session.origin && session.origin.type === 'previous_campus' && session.gap_minutes !== null) {
        session.late_risk_warning = session.gap_minutes < session.required_minutes;
      }
    }
  }
  return fixtureData;
}

export const busMateApi = {
  isDemoMode() {
    return APP_CONFIG.IS_DEMO_MODE;
  },

  async getSession() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      return state.signedIn ? { user: state.user } : null;
    }
    const sb = await getSupabase();
    const { data } = await sb.auth.getSession();
    return data.session || null;
  },

  async signIn(email, password) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.signedIn = true;
      state.user.email = email || state.user.email;
      writeDemoState(state);
      return { user: state.user };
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
    const sb = await getSupabase();
    await sb.auth.signOut();
  },

  async getProfile() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return readDemoState().profile;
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

  async getCampuses() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return loadFixture('campuses.json');
    }
    const sb = await getSupabase();
    const { data, error } = await sb.from('campuses').select('*').order('code', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async getBusRoutes() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return loadFixture('bus_routes.json');
    }
    const sb = await getSupabase();
    const { data, error } = await sb
      .from('bus_routes')
      .select('*')
      .order('route_code', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async getSavedPlaces() {
    if (APP_CONFIG.IS_DEMO_MODE) {
      return readDemoState().places;
    }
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

    const sb = await getSupabase();
    const session = await this.getSession();
    if (!session) throw new Error('Vui lòng đăng nhập.');

    // Clear existing default place before inserting a new default to respect unique partial index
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
        .filter((s) => (dayOfWeek ? s.day_of_week === dayOfWeek : true))
        .map((s) => ({ ...s, campuses: campusMap.get(s.campus_id) || null }))
        .sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time));
    }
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
        state.schedule.push({ ...item, id: `sched-${Date.now()}` });
      }
      writeDemoState(state);
      return item;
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

  async deleteSchedule(id) {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      state.schedule = state.schedule.filter((s) => s.id !== id);
      writeDemoState(state);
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
   * Calls POST /rest/v1/rpc/recommend_routes (v1) in Live mode,
   * or loads the matching canonical fixture JSON in Demo mode.
   */
  async recommendRoutes(dayOfWeek, bufferMinutes = null, demoScenarioId = 'with_routes') {
    if (APP_CONFIG.IS_DEMO_MODE) {
      const state = readDemoState();
      const chosen =
        DEMO_SCENARIOS.find((s) => s.id === demoScenarioId) || DEMO_SCENARIOS[0];
      const raw = await loadFixture(chosen.file);
      const effectiveBuf =
        bufferMinutes !== null ? bufferMinutes : state.profile.buffer_minutes;
      const adjusted = adjustFixtureBuffer(raw, effectiveBuf);
      adjusted.day_of_week = dayOfWeek;
      return adjusted;
    }

    const sb = await getSupabase();
    const payload = { p_day_of_week: Number(dayOfWeek) };
    if (bufferMinutes !== null && bufferMinutes !== undefined) {
      payload.p_buffer_minutes = clampBufferMinutes(bufferMinutes);
    }
    const { data, error } = await sb.rpc('recommend_routes', payload);
    if (error) throw error;
    return data;
  }
};

import { APP_CONFIG } from '../config.js';

// Standalone accounts belong to this browser. Only the open tab holds the unlock key.
const SESSION = 'hutech_busmate_session_v3';
const PREFIX = 'hutech_busmate_account_v3_';
const utf8 = new TextEncoder();
const random = size => crypto.getRandomValues(new Uint8Array(size));
const bytes = array => new Uint8Array(array);
const expired = () => new Error('Phiên đã hết hạn. Vui lòng đăng nhập lại.');

export function clearLegacySession() {
  // Never assign the old shared profile to whoever signs in next.
  const key = 'hutech_busmate_demo_state_v2';
  const raw = localStorage.getItem(key);
  if (!raw) return;
  const old = JSON.parse(raw);
  const personal = {
    places: old.places?.filter(p => p.id !== 'place-co-ba-1'),
    schedule: old.schedule?.filter(s => !/^sched-php-[1-4]$/.test(s.id)),
    favoriteRouteIds: old.favoriteRouteIds
  };
  if (personal.places?.length || personal.schedule?.length || personal.favoriteRouteIds?.length) {
    localStorage.setItem('busmate_unassigned_backup_v2', JSON.stringify(personal));
  }
  localStorage.removeItem(key);
}

function session() {
  try { return JSON.parse(sessionStorage.getItem(SESSION)); }
  catch { return null; }
}

export function endLocalSession() {
  sessionStorage.removeItem(SESSION);
}

async function keyFor(secret) {
  return crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(state, secret, salt) {
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, await keyFor(secret), utf8.encode(JSON.stringify(state))
  );
  return JSON.stringify({ salt, iv: [...iv], data: [...new Uint8Array(encrypted)] });
}

async function open(record, secret) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes(record.iv) }, await keyFor(secret), bytes(record.data)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function localAuth(email, password, fullName, register = false) {
  endLocalSession();
  if (!crypto.subtle) throw new Error('Vui lòng mở trang bằng HTTPS hoặc localhost.');
  const login = email.trim().toLowerCase();
  // Public presentation account. It only owns data in this browser.
  const demoAdmin = APP_CONFIG.IS_DEMO_MODE && !register && login === 'admin';
  const invalid = new Error('Tên đăng nhập, email hoặc mật khẩu không đúng.');
  if (demoAdmin && password !== '1') throw invalid;
  if (!demoAdmin && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) throw new Error('Email không hợp lệ.');
  if (register && password.length < 6) throw new Error('Mật khẩu cần ít nhất 6 ký tự.');
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(login)))].join('-');
  const stored = localStorage.getItem(PREFIX + id);
  if (register && stored) throw new Error('Email đã đăng ký trên trình duyệt này.');
  if (!register && !demoAdmin && !stored) throw invalid;
  const record = stored ? JSON.parse(stored) : null;
  const salt = record?.salt ?? [...random(16)];
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveBits']);
  const secret = [...new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 600000
  }, material, 256))];
  let state;
  if (!stored) {
    const role = demoAdmin ? 'admin' : 'student';
    state = {
      user: { id, email: login, role },
      profile: { id, full_name: demoAdmin ? 'BusMate Admin' : fullName?.trim() || '', phone: '', student_code: '',
        role, buffer_minutes: APP_CONFIG.DEFAULT_BUFFER_MINUTES, dark_mode: false },
      schedule: [], places: [], favoriteRouteIds: []
    };
    const payload = await seal(state, secret, salt);
    if (localStorage.getItem(PREFIX + id)) throw new Error('Email đã đăng ký.');
    localStorage.setItem(PREFIX + id, payload);
  } else {
    try { state = await open(record, secret); } catch { throw invalid; }
    if (state.user.id !== id) throw invalid;
  }
  sessionStorage.setItem(SESSION, JSON.stringify({ id, secret }));
  return { user: state.user, session: { user: state.user } };
}

export async function readDemoState() {
  const active = session();
  if (active) {
    try {
      const record = JSON.parse(localStorage.getItem(PREFIX + active.id));
      const state = await open(record, active.secret);
      if (state.user.id === active.id && session()?.id === active.id) return state;
    } catch {
      if (session()?.id === active.id) endLocalSession();
    }
  }
  return { user: null, profile: null, schedule: [], places: [], favoriteRouteIds: [] };
}

export async function writeDemoState(state) {
  const active = session();
  if (!active || state.user?.id !== active.id) throw expired();
  const key = PREFIX + active.id;
  const record = JSON.parse(localStorage.getItem(key));
  if (!record) throw expired();
  const payload = await seal(state, active.secret, record.salt);
  if (session()?.id !== active.id) throw expired();
  localStorage.setItem(key, payload);
}

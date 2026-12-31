import { clearLegacySession, endLocalSession } from './local-account.js';
import { addressPicker } from './address-picker.js';
import { createStudyCalendar } from './study-calendar.js';
import { APP_CONFIG } from '../config.js';
import { busMateApi, DEMO_SCENARIOS } from './api.js';
import { HUTECH_BOOKMARKLET_HREF } from './bookmarklet.js';
import { parseAndValidateTimetableFile } from './importer.js';
import { buildGoogleMapsTransitUrl, renderPlacePickerMap, renderRouteMap } from './map.js';
import { computeSessionSaving, computeWeeklySavings } from './stats.js';
import {
  DAY_LABELS,
  clampBufferMinutes,
  describeEmptyReason,
  describeLateRisk,
  formatTimeHHMM,
  getTodayIsoDay,
  h,
  mount,
  observeReveals,
  parseTimeToMinutes,
  showToast,
  toPostgresTime
} from './utils.js';

const THEME_STORAGE_KEY = 'hutech_busmate_theme_v1';

const appState = {
  selectedDay: getTodayIsoDay(),
  selectedDemoScenario: 'live_demo_schedule',
  activeMapContext: null,
  activeLeafletMap: null,
  favoriteRouteIds: new Set(),
  rightPanelTab: 'upcoming',
  searchQuery: '',
  lastSyncFingerprint: null,
  syncPending: false,
  syncTimerId: null
};

function destroyActiveMap() {
  if (appState.activeLeafletMap) {
    try {
      appState.activeLeafletMap.remove();
    } catch {
      // Ignore cleanup errors when node already detached
    }
    appState.activeLeafletMap = null;
  }
}

function applyTheme(theme) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, safeTheme);
  } catch {
    // Ignore storage error
  }
  const iconEl = document.getElementById('theme-toggle-icon');
  if (iconEl) {
    iconEl.textContent = safeTheme === 'dark' ? 'Sáng' : 'Tối';
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  // Payd template defaults to crisp Light theme unless user explicitly chose Dark
  applyTheme(saved === 'dark' ? 'dark' : 'light');
}

function hydrateBrandName() {
  document.title = APP_CONFIG.APP_NAME;
  document.querySelectorAll('[data-app-name]').forEach((el) => {
    el.textContent = el.classList.contains('payd-brand-wordmark') ? 'BusMate' : APP_CONFIG.APP_NAME;
  });
}

function renderDemoBanner() {
  const banner = document.getElementById('demo-banner');
  if (banner) banner.classList.add('hidden');
}

let activeUserId = null;
const logoutEvent = 'busmate_logout_v3';

function resetToLogin() {
  destroyActiveMap();
  document.getElementById('app-root')?.replaceChildren();
  history.replaceState(null, '', '#/auth');
  location.reload();
}

async function logout() {
  try {
    await busMateApi.signOut();
  } catch (error) {
    showToast(error.message || 'Không thể đăng xuất. Vui lòng thử lại.');
    return;
  }
  try {
    localStorage.setItem(logoutEvent, JSON.stringify({ user: activeUserId, at: Date.now() }));
    localStorage.removeItem(logoutEvent);
  } catch { /* Storage may be disabled. The current session is already closed. */ }
  resetToLogin();
}

async function updateHeaderAuthButton() {
  const link = document.getElementById('header-auth-link');
  const avatarEl = document.getElementById('payd-avatar');
  const nameEl = document.getElementById('payd-profile-name');
  const subEl = document.getElementById('payd-profile-sub');
  const liveWrap = document.getElementById('payd-live-status');
  const liveLbl = document.getElementById('payd-live-label');

  if (liveWrap && liveLbl) {
    liveWrap.classList.remove('is-demo');
    liveLbl.textContent = busMateApi.isDemoMode() ? 'Local' : 'Live';
  }

  if (!link) return;
  const session = await busMateApi.getSession();
  activeUserId = session?.user?.id || null;
  if (session) {
    let profile = null;
    try {
      profile = await busMateApi.getProfile();
    } catch {
      profile = null;
    }
    const displayName = profile?.full_name || session.user?.email?.split('@')[0] || 'Sinh viên HUTECH';
    const cleanName = displayName.replace(/\([^)]*\)/g, '').trim();
    const initials = cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0].toUpperCase())
      .join('') || 'BM';
    const roleTag = profile?.role === 'admin' || session.user?.role === 'admin' ? 'Admin • HUTECH' : (profile?.student_code || 'Sinh viên HUTECH');

    link.dataset.signedIn = '1';
    if (avatarEl) avatarEl.textContent = initials;
    if (nameEl) nameEl.textContent = displayName;
    if (subEl) subEl.textContent = roleTag;
  } else {
    link.dataset.signedIn = '0';
    document.getElementById('mob-profile-menu')?.classList.add('hidden');
    if (avatarEl) avatarEl.textContent = 'BM';
    if (nameEl) nameEl.textContent = 'Đăng nhập';
    if (subEl) subEl.textContent = 'Tài khoản sinh viên';
  }
}

async function refreshRightPanel() {
  const bodyEl = document.getElementById('payd-panel-body');
  if (!bodyEl) return;

  try {
    const [schedule, routes, campuses, places] = await Promise.all([
      busMateApi.getSchedule().catch(() => []),
      busMateApi.getBusRoutes().catch(() => []),
      busMateApi.getCampuses().catch(() => []),
      busMateApi.getSavedPlaces().catch(() => [])
    ]);

    if (appState.rightPanelTab === 'stats') {
      const defHome = places.find((p) => p.is_default) || places[0];
      const colors = ['#5eb8c4', '#7e3062', '#f4a236', '#7c3aed', '#10b981'];
      mount(
        bodyEl,
        h(
          'div',
          { className: 'payd-msg-card', onclick: () => { window.location.hash = '#/places'; } },
          h('span', { className: 'payd-msg-badge', style: 'background:#7c3aed;' }, '⌂'),
          h(
            'div',
            { className: 'payd-msg-info' },
            h('div', { className: 'payd-msg-top' }, h('span', { className: 'payd-msg-title' }, defHome ? defHome.label : 'Chưa đặt nhà'), h('span', { className: 'payd-msg-time' }, 'Mặc định')),
            h('div', { className: 'payd-msg-sub' }, defHome ? (defHome.address || `${defHome.lat}, ${defHome.lng}`) : 'Nhấn để ghim vị trí nhà ở')
          ),
          h('span', { className: 'payd-msg-arrow' }, '›')
        ),
        h(
          'div',
          { className: 'payd-msg-card', onclick: () => { window.location.hash = '#/dashboard'; } },
          h('span', { className: 'payd-msg-badge', style: 'background:#10b981;' }, String(routes.length)),
          h(
            'div',
            { className: 'payd-msg-info' },
            h('div', { className: 'payd-msg-top' }, h('span', { className: 'payd-msg-title' }, 'Tuyến xe buýt TP.HCM'), h('span', { className: 'payd-msg-time' }, 'Hoạt động')),
            h('div', { className: 'payd-msg-sub' }, routes.map((r) => r.route_code).join(', ') || 'Đang cập nhật')
          ),
          h('span', { className: 'payd-msg-arrow' }, '›')
        ),
        ...campuses.map((c, idx) =>
          h(
            'div',
            { className: 'payd-msg-card', onclick: () => { window.location.hash = '#/map'; } },
            h('span', { className: 'payd-msg-badge', style: `background:${colors[idx % colors.length]};` }, c.code.slice(0, 2)),
            h(
              'div',
              { className: 'payd-msg-info' },
              h('div', { className: 'payd-msg-top' }, h('span', { className: 'payd-msg-title' }, c.name), h('span', { className: 'payd-msg-time' }, c.code)),
              h('div', { className: 'payd-msg-sub' }, c.address)
            ),
            h('span', { className: 'payd-msg-arrow' }, '›')
          )
        )
      );
      return;
    }

    // Tab: Lịch sắp tới (Upcoming classes — mirrors Payd Messages right column)
    if (!schedule || schedule.length === 0) {
      mount(
        bodyEl,
        h(
          'div',
          { className: 'payd-msg-card', onclick: () => { window.location.hash = '#/schedule'; } },
          h('span', { className: 'payd-msg-badge', style: 'background:#c084fc;' }, '+'),
          h(
            'div',
            { className: 'payd-msg-info' },
            h('div', { className: 'payd-msg-title' }, 'Chưa có lịch học'),
            h('div', { className: 'payd-msg-sub' }, 'Nhấn để thêm hoặc nhập TKB CSV/JSON')
          ),
          h('span', { className: 'payd-msg-arrow' }, '›')
        )
      );
      return;
    }

    const badgePalette = ['#5eb8c4', '#7e3062', '#5eb8c4', '#f4a236', '#7c3aed', '#10b981'];
    mount(
      bodyEl,
      ...schedule.slice(0, 7).map((item, idx) =>
        h(
          'button',
          {
            type: 'button',
            className: 'payd-msg-card',
            onclick: () => {
              appState.selectedDay = Number(item.day_of_week);
              if (window.location.hash !== '#/dashboard') {
                window.location.hash = '#/dashboard';
              } else {
                renderRoute();
              }
            }
          },
          h(
            'span',
            { className: 'payd-msg-badge', style: `background:${badgePalette[idx % badgePalette.length]};` },
            `T${Number(item.day_of_week) + 1}`
          ),
          h(
            'div',
            { className: 'payd-msg-info' },
            h(
              'div',
              { className: 'payd-msg-top' },
              h('span', { className: 'payd-msg-title' }, item.subject_name),
              h('span', { className: 'payd-msg-time' }, formatTimeHHMM(item.start_time))
            ),
            h(
              'div',
              { className: 'payd-msg-sub' },
              `${DAY_LABELS[item.day_of_week] || ''} • ${item.room ? `Phòng ${item.room}` : (item.campuses?.code || 'HUTECH')}`
            )
          ),
          h('span', { className: 'payd-msg-arrow' }, '›')
        )
      )
    );
  } catch {
    // Keep silent if unauthenticated
  }
}

function updateActiveNav(routeKey) {
  document.querySelectorAll('.nav-link, .mobile-nav-item').forEach((link) => {
    link.classList.toggle('active', link.dataset.route === routeKey);
  });
}

/* ==========================================================================
   VIEW 1: Landing Page (#/)
   ========================================================================== */
async function renderLandingView(root) {
  const campuses = await busMateApi.getCampuses({ allowStaticFallback: true });

  const hero = h(
    'section',
    { className: 'min-hero-banner' },
    h('div', { className: 'min-banner-glow min-banner-glow-a', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-glow min-banner-glow-b', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-grid', 'aria-hidden': 'true' }),
    h(
      'div',
      { className: 'min-hero' },
      h(
        'div',
        { className: 'min-hero-copy' },
        h('span', { className: 'min-banner-badge hero-ltr', style: '--hero-delay:0ms;' }, 'HUTECH • TP. Hồ Chí Minh'),
        h(
          'h1',
          { className: 'min-hero-title hero-ltr', style: '--hero-delay:90ms;' },
          'Chọn đúng tuyến,',
          h('br'),
          h('span', {}, 'đến lớp đúng giờ!')
        ),
        h('p', { className: 'min-hero-desc hero-ltr', style: '--hero-delay:180ms;' }, 'Lộ trình xe buýt tối ưu theo lịch học HUTECH.'),
        h(
          'div',
          { className: 'min-hero-cta hero-ltr', style: '--hero-delay:260ms;' },
          h('a', { href: '#/dashboard', className: 'btn min-banner-btn-primary' }, 'Xem đề xuất'),
          h('a', { href: '#/schedule', className: 'btn min-banner-btn-ghost' }, 'Nhập lịch học →')
        )
      ),
      h('img', {
        className: 'bus-sticker',
        src: './assets/bus-sticker.svg',
        alt: 'Xe buýt tuyến 150',
        width: 510, height: 405
      })
    )
  );

  const ribbon = h('div', { className: 'campus-ribbon', 'aria-hidden': 'true' },
    ...campuses.map(c => h('span', {}, c.name.split(' (')[0]))
  );

  const shortcuts = [
    ['schedule', 'purple', 'calendar', 'Lịch học', 'Nhập CSV / JSON', 'Tải thời khóa biểu lên hoặc thêm từng buổi học theo cơ sở.', 'Nhập lịch học'],
    ['dashboard', 'green', 'clock', 'Đề xuất', 'Giờ đi phù hợp', 'Xem giờ xuất phát, thời gian đi bộ và tuyến xe cho từng buổi học.', 'Xem đề xuất'],
    ['map', 'blue', 'map-fold', 'Bản đồ', 'Lộ trình xe buýt', 'Xem đường đi, trạm lên xe và điểm xuống gần trường.', 'Mở bản đồ']
  ];
  const features = h('section', { className: 'min-section shortcuts', 'aria-label': 'Truy cập nhanh' },
    h('div', { className: 'min-feature-grid' },
      shortcuts.map(([route, tone, icon, label, title, summary, action]) =>
        h('a', { href: '#/' + route, className: 'min-feature-card fc-' + tone },
          h('img', { src: './assets/' + icon + '.svg', width: 88, height: 81, alt: '' }),
          h('span', { className: 'min-feature-kicker' }, label),
          h('h2', { className: 'min-feature-title' }, title),
          h('p', {}, summary),
          h('span', { className: 'shortcut-link' }, action + ' →')
        )
      )
    )
  );

  const campusSection = h('section', { className: 'min-section campus-list' },
    h('h2', { className: 'min-section-title' }, 'Các cơ sở HUTECH'),
    h('div', { className: 'min-campus-grid' },
      campuses.map(c =>
        h('a', {
          className: 'min-campus-card',
          href: 'https://www.google.com/maps/search/?api=1&query=' +
            encodeURIComponent(c.lat != null && c.lng != null ? [c.lat, c.lng].join(',') : c.address),
          target: '_blank', rel: 'noopener noreferrer'
        },
          h('div', { className: 'min-campus-top' },
            h('strong', { className: 'min-campus-name' }, c.name),
            h('span', { className: 'mob-tag mob-tag-room mono' }, c.code)
          ),
          h('p', { className: 'min-campus-addr' }, c.address),
          h('span', { className: 'shortcut-link' }, 'Google Maps ↗')
        )
      ),
      h('a', { className: 'min-campus-card origin-link', href: '#/profile?tab=places' },
        h('strong', { className: 'min-campus-name' }, 'Bạn đi từ đâu?'),
        h('p', { className: 'min-campus-addr' }, 'Chọn nơi ở để tìm trạm xe buýt gần bạn.'),
        h('span', { className: 'shortcut-link' }, 'Đặt điểm xuất phát →')
      )
    )
  );

  mount(root, hero, ribbon, features, campusSection);
}

/* ==========================================================================
   VIEW 2: Auth (#/auth)
   ========================================================================== */
async function renderAuthView(root) {
  let mode = 'login';
  const statusBox = h('div', { className: 'hidden' });
  const nameFieldWrap = h(
    'div',
    { className: 'field hidden' },
    h('label', { for: 'auth-fullname' }, 'Họ và tên sinh viên'),
    h('input', { id: 'auth-fullname', type: 'text', placeholder: 'Nhập họ và tên' })
  );
  const emailInput = h('input', { id: 'auth-email', type: 'email', required: true, autocomplete: 'off', placeholder: 'Nhập email' });
  const loginLabel = h('label', { for: 'auth-email' }, 'Email');
  function updateLoginField() {
    const allowUsername = mode === 'login' && (APP_CONFIG.BACKEND_MODE === 'xampp' || APP_CONFIG.IS_DEMO_MODE);
    emailInput.type = allowUsername ? 'text' : 'email';
    loginLabel.textContent = allowUsername ? 'Tên đăng nhập hoặc email' : 'Email';
    emailInput.placeholder = allowUsername ? 'Nhập tên đăng nhập hoặc email' : 'Nhập email';
  }
  updateLoginField();
  const passwordInput = h('input', { id: 'auth-password', type: 'password', required: true, autocomplete: 'off', placeholder: 'Nhập mật khẩu' });
  const submitBtn = h('button', { type: 'submit', className: 'btn btn-primary' }, 'Đăng nhập');
  const toggleBtn = h('button', { type: 'button', className: 'btn btn-ghost btn-sm' }, 'Chưa có tài khoản? Đăng ký');

  toggleBtn.addEventListener('click', () => {
    form.reset();
    statusBox.className = 'hidden';
    mode = mode === 'login' ? 'signup' : 'login';
    updateLoginField();
    nameFieldWrap.classList.toggle('hidden', mode === 'login');
    submitBtn.textContent = mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản';
    toggleBtn.textContent = mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập';
  });

  const form = h(
    'form',
    {
      className: 'form-grid',
      autocomplete: 'off',
      onsubmit: async (evt) => {
        evt.preventDefault();
        statusBox.className = 'hidden';
        submitBtn.disabled = true;
        toggleBtn.disabled = true;
        try {
          const email = emailInput.value.trim();
          const password = passwordInput.value;
          const fullName = document.getElementById('auth-fullname')?.value?.trim() || '';
          if (mode === 'login') {
            await busMateApi.signIn(email, password);
            showToast('Đăng nhập thành công!');
            await updateHeaderAuthButton();
            window.location.hash = '#/dashboard';
          } else {
            const res = await busMateApi.signUp(email, password, fullName);
            if (!res?.session) {
              statusBox.className = 'alert alert-info';
              statusBox.textContent = `Đăng ký thành công! Vui lòng kiểm tra hộp thư ${email} và bấm link xác nhận trước khi đăng nhập.`;
              form.reset();
              mode = 'login';
              updateLoginField();
              submitBtn.textContent = 'Đăng nhập';
              toggleBtn.textContent = 'Chưa có tài khoản? Đăng ký';
              nameFieldWrap.classList.add('hidden');
              return;
            }
            showToast('Đăng ký thành công!');
            await updateHeaderAuthButton();
            window.location.hash = '#/dashboard';
          }
        } catch (err) {
          statusBox.className = 'alert alert-danger';
          statusBox.textContent = err?.message || 'Không thể xác thực tài khoản.';
        } finally {
          submitBtn.disabled = false;
          toggleBtn.disabled = false;
        }
      }
    },
    nameFieldWrap,
    h('div', { className: 'field' }, loginLabel, emailInput),
    h('div', { className: 'field' }, h('label', { for: 'auth-password' }, 'Mật khẩu'), passwordInput),
    statusBox,
    submitBtn
  );

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container', style: 'max-width:480px;' },
        h(
          'div',
          { className: 'card form-grid' },
          h('div', { className: 'account-cover' },
            h('h1', { className: 'section-title' }, `Tài khoản ${APP_CONFIG.APP_NAME}`),
            h('p', { className: 'section-subtitle' }, 'Đăng nhập để quản lý lịch học, nơi ở và tuyến xe buýt tối ưu.')
          ),
          busMateApi.isDemoMode() ? h('p', { className: 'field-hint' }, 'Bản độc lập lưu tài khoản trên trình duyệt này. Đóng tab hoặc đăng xuất để kết thúc phiên.') : null,
          form,
          toggleBtn
        )
      )
    )
  );
}

/* ==========================================================================
   VIEW 3: Dashboard / Route Recommendations + Weekly Savings (#/dashboard)
   ========================================================================== */
function buildOptionBreakdown(opt) {
  return h(
    'div',
    { className: 'breakdown-grid' },
    h('div', { className: 'breakdown-cell' }, h('span', { className: 'breakdown-label' }, 'Đi bộ ra trạm'), h('span', { className: 'breakdown-val' }, `${opt.walk_to_stop_minutes} phút`)),
    h('div', { className: 'breakdown-cell' }, h('span', { className: 'breakdown-label' }, 'Chờ xe buýt'), h('span', { className: 'breakdown-val' }, `${opt.wait_minutes} phút`)),
    h('div', { className: 'breakdown-cell' }, h('span', { className: 'breakdown-label' }, 'Trên xe'), h('span', { className: 'breakdown-val' }, `${opt.in_vehicle_minutes} phút`)),
    h('div', { className: 'breakdown-cell' }, h('span', { className: 'breakdown-label' }, 'Đi bộ vào cổng'), h('span', { className: 'breakdown-val' }, `${opt.walk_to_campus_minutes} phút`)),
    h('div', { className: 'breakdown-cell' }, h('span', { className: 'breakdown-label' }, 'Thời gian đệm'), h('span', { className: 'breakdown-val' }, `${opt.buffer_minutes} phút`))
  );
}

function buildWeeklySavingsCard(weeklyStats) {
  const coverageText =
    weeklyStats.totalSessions > 0
      ? `Đủ dữ liệu so sánh: ${weeklyStats.comparableSessions} / ${weeklyStats.totalSessions} buổi học trong tuần (mỗi buổi chỉ tính 1 lần).`
      : 'Chưa có buổi học nào trong thời khóa biểu để thống kê.';

  return h(
    'section',
    { className: 'stats-card', 'aria-label': 'Thống kê thời gian tiết kiệm ước tính' },
    h(
      'div',
      { className: 'stats-top' },
      h(
        'div',
        {},
        h('div', { style: 'font-size:0.82rem;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.04em;' }, 'Thời gian tiết kiệm ước tính theo tuần'),
        h('div', { className: 'stats-kpi' }, weeklyStats.summaryLabel)
      ),
      weeklyStats.isSampleData
        ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu • Tuyến MAU-01..06')
        : null
    ),
    h('div', { className: 'stats-meta' }, coverageText),
    h(
      'div',
      { className: 'field-hint' },
      'Cách tính: so sánh tổng thời gian tuyến đề xuất với tuyến dự phòng nhanh nhất cùng hành trình. Website hiển thị giờ xuất phát và cảnh báo trễ trực tiếp trên trang; hiện chưa hỗ trợ gửi thông báo đẩy khi đóng trình duyệt.'
    )
  );
}

function shortCampusLabel(campus) {
  if (!campus) return 'HUTECH';
  const code = String(campus.code || '').toUpperCase();
  if (code === 'SAIGON') return 'Saigon (A/B)';
  if (code === 'DBP_D') return 'Điện Biên Phủ (D)';
  if (code === 'UVK') return 'Ung Văn Khiêm (U)';
  if (code === 'THUDUC_E') return 'Thủ Đức (E)';
  if (code === 'HITECH_R') return 'Hitech Park (R)';
  return campus.name || code;
}

function buildTransferSteps(option) {
  const [first, second] = option.legs;
  const { distance_meters: meters, walk_minutes: walk } = option.transfer;
  const leg = ride => h('div', { className: 'transfer-ride' },
    h('strong', {}, 'Tuyến ' + ride.route_code),
    h('span', { className: 'mono' }, formatTimeHHMM(ride.board_time) + ' – ' + formatTimeHHMM(ride.alight_time)),
    h('span', {}, ride.board_stop.name + ' → ' + ride.alight_stop.name),
    h('small', {}, 'Chờ khoảng ' + ride.wait_minutes + ' phút · Trên xe ' + ride.in_vehicle_minutes + ' phút')
  );
  return h('div', { className: 'transfer-plan' },
    h('div', { className: 'transfer-steps' },
      leg(first),
      h('div', { className: 'transfer-change' },
        h('strong', {}, 'Đổi xe'),
        h('span', {}, meters > 0 ? 'Đi bộ ~' + Math.ceil(meters) + ' m' : 'Cùng vị trí'),
        walk ? h('span', {}, walk + ' phút') : null
      ),
      leg(second)
    ),
    h('small', { className: 'transfer-note' },
      'Giờ xe ước tính · Đi bộ ra trạm ' + option.walk_to_stop_minutes + ' phút · Từ trạm đến trường ' +
      option.walk_to_campus_minutes + ' phút · Đệm ' + option.buffer_minutes + ' phút'
    )
  );
}

function tripFavoriteButton(route, transfer) {
  const button = h('button', { type: 'button' });
  function update() {
    const saved = appState.favoriteRouteIds.has(route.route_id);
    button.className = 'mob-btn-glass' + (saved ? ' mob-btn-fav-active' : '');
    button.textContent = transfer ? (saved ? '★ ' : '☆ ') + route.route_code : saved ? 'Đã lưu' : 'Yêu thích';
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', (saved ? 'Bỏ lưu tuyến ' : 'Lưu tuyến ') + route.route_code);
  }
  update();
  button.onclick = async () => {
    button.disabled = true;
    try {
      const added = await busMateApi.toggleFavorite(route.route_id);
      if (added) appState.favoriteRouteIds.add(route.route_id);
      else appState.favoriteRouteIds.delete(route.route_id);
      update();
      showToast((added ? 'Đã lưu tuyến ' : 'Đã bỏ lưu tuyến ') + route.route_code);
    } catch (err) {
      showToast(err.message || 'Không lưu được tuyến.');
    } finally {
      button.disabled = false;
    }
  };
  return button;
}

function buildSessionCard(session) {
  const lateMsg = describeLateRisk(session);
  const best = session.best_option;
  const saving = computeSessionSaving(session);

  const openMap = (opt) => {
    appState.activeMapContext = { session, option: opt };
    window.location.hash = '#/map';
  };

  const statusBadge = lateMsg
    ? h('span', { className: 'mob-tag mob-tag-danger' }, 'Chuyển cơ sở gấp')
    : best?.mode === 'walk_only'
      ? h('span', { className: 'mob-tag mob-tag-campus' }, 'Cùng cơ sở')
      : best
        ? h('span', { className: 'mob-tag mob-tag-ok' }, best.transfer ? 'Dự kiến kịp giờ' : 'Kịp giờ')
        : h('span', { className: 'mob-tag mob-tag-warn' }, 'Cần kiểm tra');

  const cardChildren = [
    h(
      'div',
      { className: 'mob-sched-head' },
      h(
        'div',
        { className: 'mob-sched-left' },
        h(
          'div',
          { className: 'mob-sched-time-chip mono' },
          h('strong', {}, formatTimeHHMM(session.start_time)),
          h('span', {}, formatTimeHHMM(session.end_time))
        ),
        h(
          'div',
          {},
          h('h3', { className: 'mob-sched-title' }, session.subject_name),
          h(
            'div',
            { className: 'mob-sched-tags' },
            session.room ? h('span', { className: 'mob-tag mob-tag-room mono' }, session.room) : null,
            h('span', { className: 'mob-tag mob-tag-campus' }, shortCampusLabel(session.destination_campus)),
            statusBadge,
            best?.transfer && (best.is_sample_data || busMateApi.isDemoMode())
              ? h('span', { className: 'mob-tag mob-tag-warn' }, 'Dữ liệu mẫu') : null
          )
        )
      )
    )
  ];

  if (lateMsg) {
    cardChildren.push(
      h(
        'div',
        { className: 'alert alert-danger', role: 'alert', style: 'padding:10px 14px;font-size:0.84rem;' },
        h('span', {}, lateMsg)
      )
    );
  }

  if (best && best.mode === 'walk_only') {
    cardChildren.push(
      h(
        'div',
        { className: 'mob-hero-route', style: 'background:var(--grad-green);box-shadow:0 12px 30px rgba(22,185,129,0.22);' },
        h(
          'div',
          { className: 'mob-hero-top' },
          h('div', { className: 'mob-route-badge-lg' }, 'Đi bộ nội khu'),
          h('div', { style: 'text-align:right;' }, h('div', { className: 'mob-duration-lg mono' }, `${best.total_minutes} phút`), h('div', { className: 'mob-duration-sub' }, 'Cùng cơ sở'))
        )
      )
    );
  } else if (best && best.mode === 'bus') {
    const walkM = best.total_walk_minutes ?? (best.walk_to_stop_minutes + best.walk_to_campus_minutes);
    const waitM = best.wait_minutes;
    const busM = best.in_vehicle_minutes;
    const bufM = best.buffer_minutes;
    const sumM = Math.max(1, walkM + waitM + busM + bufM);

    const legs = [
      { label: `Đi bộ ${walkM}p`, val: walkM, color: '#F5A623' },
      { label: `Chờ ${waitM}p`, val: waitM, color: '#F16C9B' },
      { label: `Trên xe ${busM}p`, val: busM, color: '#16B981' },
      { label: `Đệm ${bufM}p`, val: bufM, color: '#93C5FD' }
    ];

    const favorites = best.transfer
      ? best.legs.map(ride => tripFavoriteButton(ride, true))
      : tripFavoriteButton(best, false);

    const gmapsUrl = buildGoogleMapsTransitUrl(session.origin, session.destination_campus);

    cardChildren.push(
      h(
        'div',
        { className: 'trip-ticket' },
        h('div', { className: 'trip-stub' },
          h('span', {}, best.transfer ? 'Đổi xe 1 lần' : 'Tuyến đề xuất'),
          h('strong', { className: 'mono' }, best.transfer ? best.route_code : 'Tuyến ' + best.route_code),
          h('img', { src: './assets/bus-sticker.svg#plain', width: 96, alt: '' })
        ),
        h('div', { className: 'trip-body' },
          h(
            'div',
            { className: 'mob-trip-times' },
            h(
              'div',
              { className: 'mob-time-point' },
              h('span', {}, 'Xuất phát'),
              h('strong', { className: 'mono' }, formatTimeHHMM(session.latest_departure_time))
            ),
            h('div', { className: 'mob-time-line' }, h('span', {}, best.total_minutes + ' phút')),
            h(
              'div',
              { className: 'mob-time-point', style: 'text-align:right;' },
              h('span', {}, 'Vào lớp'),
              h('strong', { className: 'mono' }, formatTimeHHMM(session.start_time))
            )
          ),
          h(
            'div',
            { className: 'mob-leg-bar', title: legs.map((l) => l.label).join(' • ') },
            ...legs.map((l) =>
              h('span', { style: `width:${l.val / sumM * 100}%;background:${l.color};` })
            )
          ),
          h(
            'div',
            { className: 'mob-leg-legend' },
            ...legs.map((l) => h('span', {}, h('span', { className: 'mob-leg-dot', style: `background:${l.color};` }), l.label))
          ),
          best.transfer ? buildTransferSteps(best) : null,
          h('div', { className: 'trip-footer' },
            h(
              'details',
              { className: 'mob-stops-details' },
              h('summary', {}, 'Chi tiết trạm dừng'),
              h(
                'div',
                { className: 'mob-stops-body' },
                h('div', {}, `Xuất phát: ${session.origin?.label || 'Nhà mặc định'}`),
                h('div', {}, `Lên: ${best.board_stop?.name || ''} (${best.board_stop?.distance_meters ?? 0}m)`),
                best.transfer ? h('div', {}, 'Đổi từ ' + best.legs[0].alight_stop.name + ' sang ' + best.legs[1].board_stop.name) : null,
                h('div', {}, `Xuống: ${best.alight_stop?.name || ''} (${best.alight_stop?.distance_meters ?? 0}m)`)
              )
            ),
            h(
              'div',
              { className: 'mob-hero-actions' },
              h('button', { type: 'button', className: 'mob-btn-white', onclick: () => openMap(best) }, 'Xem bản đồ'),
              gmapsUrl
                ? h('a', { href: gmapsUrl, target: '_blank', rel: 'noopener noreferrer', className: 'mob-btn-glass' }, 'Google Maps')
                : null,
              favorites
            )
          )
        )
      )
    );

    if (Array.isArray(session.backup_options) && session.backup_options.length > 0) {
      const codes = session.backup_options.map((b) => b.route_code).join(', ');
      cardChildren.push(
        h(
          'details',
          { className: 'mob-backup-accordion' },
          h('summary', {}, `Tuyến dự phòng (${codes})`),
          h(
            'div',
            { className: 'mob-backup-grid' },
            ...session.backup_options.map((alt) =>
              h(
                'div',
                { className: 'mob-backup-row' },
                h(
                  'div',
                  { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;' },
                  h('span', { className: 'route-placard mono', style: 'background:var(--secondary);' }, alt.route_code || ''),
                  h('strong', { className: 'mono' }, `${alt.total_minutes} phút`),
                  h('span', { style: 'font-size:0.78rem;color:var(--text-muted);' }, `Đi bộ ${alt.total_walk_minutes}p • Chờ ${alt.wait_minutes}p`)
                ),
                h('button', { type: 'button', className: 'btn btn-sm btn-secondary', onclick: () => openMap(alt) }, 'Bản đồ')
              )
            )
          )
        )
      );
    }
  } else {
    const empty = describeEmptyReason(session.reason);
    const transitUrl = buildGoogleMapsTransitUrl(session.origin, session.destination_campus);
    const previousCampus = session.origin?.type === 'previous_campus';
    const checkSchedule = previousCampus && empty.actionHref === '#/places';
    cardChildren.push(
      h(
        'div',
        { className: 'alert alert-warning' },
        h(
          'div',
          {},
          h('strong', {}, empty.title),
          transitUrl ? h('div', { className: 'trip-endpoints' },
            session.origin.label || (previousCampus ? 'Cơ sở trước' : 'Nơi ở mặc định'),
            ' → ', shortCampusLabel(session.destination_campus)
          ) : null,
          h('div', { style: 'margin-top:4px;font-size:0.86rem;' }, empty.message),
          h('div', { className: 'trip-alternatives' },
            transitUrl ? h('a', {
              href: transitUrl, target: '_blank', rel: 'noopener noreferrer',
              className: 'btn btn-sm btn-primary'
            }, 'Tìm tuyến trên Google Maps ↗') : null,
            h('a', {
              href: checkSchedule ? '#/schedule' : empty.actionHref,
              className: 'btn btn-sm ' + (transitUrl ? 'btn-secondary' : 'btn-primary')
            }, checkSchedule ? 'Kiểm tra lịch học' : empty.actionLabel)
          )
        )
      )
    );
  }

  return h('article', { className: 'mob-session-wrap reveal' }, ...cardChildren);
}

function buildPaydDashboardAnalytics(displayName, data, weeklyPayloads, weeklyStats, mapCanvasEl, dayLabel) {
  let totalSessions = 0;
  let safeSessions = 0;
  for (const dayPayload of weeklyPayloads || []) {
    for (const s of dayPayload.sessions || []) {
      totalSessions++;
      if (!s.late_risk_warning && s.best_option) safeSessions++;
    }
  }

  const firstSession = data.sessions?.find(s => s.best_option?.mode === 'bus');
  const firstBus = firstSession?.best_option?.mode === 'bus' ? firstSession.best_option : null;
  const pct = totalSessions > 0 ? Math.round((safeSessions / totalSessions) * 100) : 100;
  const dayTotalMin = (data.sessions || []).reduce(
    (acc, s) => acc + (s.best_option?.total_minutes || 0),
    0
  );

  const openFullMap = () => {
    if (firstSession && firstBus) {
      appState.activeMapContext = { session: firstSession, option: firstBus };
    }
    window.location.hash = '#/map';
  };

  const bannerSummary = firstBus
    ? `Tuyến ${firstBus.route_code} • Xuất phát ${formatTimeHHMM(firstSession.latest_departure_time)} → ${firstSession.destination_campus?.name || 'HUTECH'}`
    : data.sessions?.length
      ? 'Xem chi tiết từng buổi học bên dưới để kiểm tra phương án di chuyển.'
      : `Không có buổi học vào ${dayLabel}. Chọn ngày khác bên dưới.`;

  const banner = h(
    'section',
    { className: 'dash-map-banner' },
    h('div', { className: 'min-banner-glow min-banner-glow-a', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-glow min-banner-glow-b', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-grid', 'aria-hidden': 'true' }),
    h(
      'div',
      { className: 'dash-banner-grid' },
      h(
        'div',
        { className: 'dash-banner-copy' },
        h('span', { className: 'min-banner-badge hero-ltr', style: '--hero-delay:0ms;' }, `${dayLabel.toUpperCase()} • ĐỆM ${data.effective_buffer_minutes} PHÚT`),
        h('h1', { className: 'dash-banner-title hero-ltr', style: '--hero-delay:80ms;' }, `Chào ${displayName}`),
        h('p', { className: 'dash-banner-desc hero-ltr', style: '--hero-delay:150ms;' }, bannerSummary),
        h(
          'div',
          { className: 'min-hero-cta hero-ltr', style: '--hero-delay:220ms;' },
          h('button', { type: 'button', className: 'btn min-banner-btn-primary', onclick: openFullMap }, 'Mở bản đồ lớn'),
          h('a', { href: '#/profile?tab=info', className: 'btn min-banner-btn-ghost' }, `Đệm ${data.effective_buffer_minutes}p`)
        )
      ),
      h(
        'div',
        { className: 'dash-banner-map-card hero-ltr', style: '--hero-delay:140ms;' },
        h(
          'div',
          { className: 'dash-banner-map-head' },
          h('span', { className: 'route-placard mono', style: 'background:var(--grad-primary);color:#fff;' }, firstBus ? `Tuyến ${firstBus.route_code}` : 'Bản đồ HUTECH'),
          h('span', { className: 'mob-tag mob-tag-ok mono' }, firstBus ? `${formatTimeHHMM(firstSession.latest_departure_time)} • ${firstBus.total_minutes} phút` : '5 cơ sở TP.HCM')
        ),
        mapCanvasEl,
        h(
          'div',
          { className: 'dash-banner-map-foot' },
          h('span', { className: 'dash-banner-map-route' }, firstBus ? `${firstSession.origin?.label || 'Nhà ở'} → ${firstSession.destination_campus?.name || 'HUTECH'}` : 'Bản đồ lộ trình xe buýt TP.HCM'),
          h('button', { type: 'button', className: 'dash-banner-map-zoom', onclick: openFullMap }, 'Phóng to')
        )
      )
    )
  );

  return h(
    'div',
    {},
    banner,
    h(
      'div',
      { className: 'mob-kpi-grid' },
      h(
        'div',
        { className: 'mob-kpi-card kpi-purple' },
        h('span', { className: 'mob-kpi-label' }, 'Giờ xuất phát'),
        h('span', { className: 'mob-kpi-value mono' }, firstSession?.latest_departure_time ? formatTimeHHMM(firstSession.latest_departure_time) : '—'),
        h('span', { className: 'mob-kpi-sub' }, firstBus ? `Tuyến ${firstBus.route_code}` : `${(data.sessions || []).length} buổi`)
      ),
      h(
        'div',
        { className: 'mob-kpi-card kpi-green' },
        h('span', { className: 'mob-kpi-label' }, 'Tỷ lệ đúng giờ'),
        h('span', { className: 'mob-kpi-value mono' }, `${pct}%`),
        h('span', { className: 'mob-kpi-sub' }, `${safeSessions}/${totalSessions} buổi tuần`)
      ),
      h(
        'div',
        { className: 'mob-kpi-card kpi-blue' },
        h('span', { className: 'mob-kpi-label' }, 'Tổng thời gian'),
        h('span', { className: 'mob-kpi-value mono' }, dayTotalMin > 0 ? `${dayTotalMin}p` : '—'),
        h('span', { className: 'mob-kpi-sub' }, DAY_LABELS[appState.selectedDay] || '')
      )
    )
  );
}

function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

async function renderDashboardView(root, dateParam) {
  const parsed = new Date(dateParam + 'T00:00:00');
  let selectedDate = dateKey(parsed) === dateParam ? parsed : null;
  if (selectedDate) {
    appState.selectedDay = selectedDate.getDay() || 7;
    appState.selectedDemoScenario = 'live_demo_schedule';
    appState.searchQuery = '';
  }
  let requestId = 0;
  const statsMount = h('div', {});
  const resultsMount = h(
    'div',
    { className: 'form-grid' },
    h('div', { className: 'skeleton skeleton-card' }),
    h('div', { className: 'skeleton skeleton-card' })
  );

  const metaSubtitle = h('p', { className: 'section-subtitle' }, 'Đang tải tuyến xe buýt đề xuất...');

  const loadRecommendations = async () => {
    const id = ++requestId;
    const dayLabel = DAY_LABELS[appState.selectedDay] +
      (selectedDate ? ', ' + selectedDate.toLocaleDateString('vi-VN') : '');
    appState.activeMapContext = null;
    metaSubtitle.textContent = dayLabel;

    mount(
      resultsMount,
      h('div', { className: 'skeleton skeleton-card' }),
      h('div', { className: 'skeleton skeleton-card' })
    );
    try {
      const [profile, favs, data, weeklyPayloads] = await Promise.all([
        busMateApi.getProfile().catch(() => null),
        busMateApi.getFavorites(),
        busMateApi.recommendRoutes(appState.selectedDay, null, appState.selectedDemoScenario),
        busMateApi.getWeeklyRecommendations(appState.selectedDemoScenario)
      ]);
      if (id !== requestId || !resultsMount.isConnected) return;
      appState.favoriteRouteIds = new Set(favs.map((f) => f.route_id));

      const weeklyStats = computeWeeklySavings(weeklyPayloads);
      const displayName = profile?.full_name || 'Sinh viên HUTECH';

      const mapCanvasEl = h('div', { id: 'dash-banner-map', className: 'dash-banner-map-canvas', 'aria-label': 'Bản đồ lộ trình xe buýt đề xuất' });
      destroyActiveMap();
      mount(statsMount, buildPaydDashboardAnalytics(displayName, data, weeklyPayloads, weeklyStats, mapCanvasEl, dayLabel));

      const bannerSession = (data.sessions || []).find((s) => s.best_option && s.best_option.mode === 'bus') || null;
      if (bannerSession) {
        appState.activeLeafletMap = renderRouteMap(mapCanvasEl, bannerSession, bannerSession.best_option);
      } else if (typeof window.L !== 'undefined') {
        const L = window.L;
        const fallbackMap = L.map(mapCanvasEl, {
          center: APP_CONFIG.DEFAULT_MAP_CENTER,
          zoom: 13
        });
        L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
          maxZoom: 20,
          attribution: '&copy; Google Maps'
        }).addTo(fallbackMap);
        L.circleMarker(APP_CONFIG.DEFAULT_MAP_CENTER, {
          radius: 8,
          color: '#ffffff',
          weight: 2.5,
          fillColor: '#7839E8',
          fillOpacity: 1
        }).bindPopup('<strong>HUTECH Saigon Campus</strong>').addTo(fallbackMap);
        appState.activeLeafletMap = fallbackMap;
      }
      if (appState.activeLeafletMap) {
        setTimeout(() => {
          try {
            appState.activeLeafletMap?.invalidateSize();
          } catch {
            // ignore
          }
        }, 180);
      }

      metaSubtitle.textContent = `${dayLabel} • Thời gian đệm áp dụng: ${data.effective_buffer_minutes} phút • ${data.transfer_unavailable ? 'Chưa tải được trạm đổi xe' : 'Tối đa 1 lần đổi xe'}`;

      const q = (appState.searchQuery || '').trim().toLowerCase();
      const filteredSessions = (data.sessions || []).filter((s) => {
        if (!q) return true;
        const hay = `${s.subject_name || ''} ${s.room || ''} ${s.destination_campus?.name || ''} ${s.best_option?.route_code || ''} ${s.best_option?.route_name || ''}`.toLowerCase();
        return hay.includes(q);
      });

      if (filteredSessions.length === 0) {
        mount(
          resultsMount,
          h(
            'div',
            { className: 'card' },
            h('strong', {}, q ? `Không tìm thấy kết quả khớp "${appState.searchQuery}"` : `Không có buổi học nào vào ${dayLabel}`),
            h('p', { className: 'section-subtitle' }, 'Chọn thứ khác hoặc thêm buổi học vào thời khóa biểu.'),
            h('a', { href: '#/schedule', className: 'btn btn-primary btn-sm' }, 'Mở Thời khóa biểu')
          )
        );
        return;
      }

      const firstBusSession = filteredSessions.find((s) => s.best_option && s.best_option.mode === 'bus');
      if (firstBusSession) {
        appState.activeMapContext = { session: firstBusSession, option: firstBusSession.best_option };
      }

      mount(resultsMount, ...filteredSessions.map(buildSessionCard));
      observeReveals(resultsMount);
    } catch (err) {
      if (id !== requestId || !resultsMount.isConnected) return;
      mount(
        resultsMount,
        h(
          'div',
          { className: 'alert alert-danger' },
          err?.message || 'Không thể tải dữ liệu đề xuất tuyến. Vui lòng kiểm tra đăng nhập.'
        )
      );
    }
  };

  const dayStrip = h(
    'div',
    { className: 'pill-strip', role: 'tablist', 'aria-label': 'Chọn thứ trong tuần' },
    ...[1, 2, 3, 4, 5, 6, 7].map((d) =>
      h(
        'button',
        {
          type: 'button',
          className: `pill-btn${appState.selectedDay === d ? ' active' : ''}`,
          onclick: () => {
            if (selectedDate) {
              selectedDate.setDate(selectedDate.getDate() + d - appState.selectedDay);
              history.replaceState(history.state, '', '#/dashboard?date=' + dateKey(selectedDate));
            }
            appState.selectedDay = d;
            dayStrip.querySelectorAll('.pill-btn').forEach((btn, idx) => {
              btn.classList.toggle('active', idx + 1 === d);
            });
            loadRecommendations();
          }
        },
        DAY_LABELS[d]
      )
    )
  );

  const demoScenarioBar = null;

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container' },
        demoScenarioBar,
        statsMount,
        h(
          'div',
          { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:4px 0 12px;' },
          dayStrip,
          metaSubtitle
        ),
        resultsMount
      )
    )
  );

  await loadRecommendations();
}

/* ==========================================================================
   VIEW 4: Class Schedule CRUD + CSV/JSON Import with Preview (#/schedule)
   ========================================================================== */
async function renderScheduleView(root) {
  const campuses = await busMateApi.getCampuses();
  let editingId = null;
  let importOpen = false;
  let parsedImport = null;
  let isImporting = false;

  const subjectInput = h('input', { id: 'sch-subject', type: 'text', required: true, placeholder: 'Ví dụ: Lập trình di động' });
  const daySelect = h(
    'select',
    { id: 'sch-day' },
    ...[1, 2, 3, 4, 5, 6, 7].map((d) => h('option', { value: d }, DAY_LABELS[d]))
  );
  const startInput = h('input', { id: 'sch-start', type: 'time', required: true, value: '07:30' });
  const endInput = h('input', { id: 'sch-end', type: 'time', required: true, value: '09:30' });
  const campusSelect = h(
    'select',
    { id: 'sch-campus' },
    ...campuses.map((c) => h('option', { value: c.id }, `${c.code} — ${c.name}`))
  );
  const roomInput = h('input', { id: 'sch-room', type: 'text', placeholder: 'Ví dụ: E1-04.01' });
  const formError = h('div', { className: 'hidden' });
  const submitBtn = h('button', { type: 'submit', className: 'btn btn-primary' }, 'Thêm buổi học');
  const cancelEditBtn = h('button', { type: 'button', className: 'btn btn-secondary hidden' }, 'Hủy sửa');

  const postImportBanner = h('div', { className: 'hidden' });
  const importPanelMount = h('div', { className: 'hidden' });
  const listWrap = h('div', { className: 'form-grid' });
  const routeLink = h('a', { href: '#/dashboard', className: 'btn min-banner-btn-ghost' }, 'Xem tuyến đề xuất');
  const calendar = createStudyCalendar(date => {
    routeLink.href = '#/dashboard?date=' + dateKey(date);
  });
  const scheduleCountLabel = h('span', {}, 'Đang tải lịch học...');

  const resetForm = () => {
    editingId = null;
    subjectInput.value = '';
    roomInput.value = '';
    startInput.value = '07:30';
    endInput.value = '09:30';
    submitBtn.textContent = 'Thêm buổi học';
    cancelEditBtn.classList.add('hidden');
    formError.className = 'hidden';
  };

  cancelEditBtn.addEventListener('click', resetForm);

  const refreshList = async () => {
    const items = await busMateApi.getSchedule();
    calendar.update(items);
    scheduleCountLabel.textContent = `${items.length} buổi học đã lưu mỗi tuần`;
    if (!items.length) {
      mount(listWrap, h('div', { className: 'card' }, 'Chưa có buổi học nào. Hãy thêm buổi học hoặc dùng nút "Nhập thời khóa biểu".'));
      return;
    }
    mount(
      listWrap,
      ...items.map((item, idx) =>
        h(
          'div',
          { className: 'card reveal-ltr', style: `--reveal-delay:${idx * 70}ms;` },
          h(
            'div',
            { className: 'option-header' },
            h('strong', {}, item.subject_name),
            h('span', { className: 'badge badge-brand' }, DAY_LABELS[item.day_of_week] || `Thứ ${item.day_of_week}`)
          ),
          h(
            'div',
            { className: 'session-meta' },
            `${formatTimeHHMM(item.start_time)} – ${formatTimeHHMM(item.end_time)}`,
            item.room ? ` • Phòng ${item.room}` : '',
            item.campuses ? ` • ${item.campuses.name}` : ''
          ),
          h(
            'div',
            { style: 'display:flex;gap:8px;margin-top:12px;' },
            h(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm btn-secondary',
                onclick: () => {
                  editingId = item.id;
                  subjectInput.value = item.subject_name;
                  daySelect.value = String(item.day_of_week);
                  startInput.value = formatTimeHHMM(item.start_time);
                  endInput.value = formatTimeHHMM(item.end_time);
                  campusSelect.value = item.campus_id;
                  roomInput.value = item.room || '';
                  submitBtn.textContent = 'Cập nhật buổi học';
                  cancelEditBtn.classList.remove('hidden');
                  subjectInput.focus();
                }
              },
              'Sửa'
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm btn-danger',
                onclick: async () => {
                  await busMateApi.deleteSchedule(item.id);
                  showToast('Đã xóa buổi học.');
                  await refreshList();
                }
              },
              'Xóa'
            )
          )
        )
      )
    );
    observeReveals(listWrap);
  };

  /* ---------------- Import CSV/JSON Panel ---------------- */
  const fileInput = h('input', {
    id: 'timetable-file-input',
    type: 'file',
    accept: '.csv,.json,text/csv,application/json'
  });
  const previewMount = h('div', { className: 'form-grid' });

  const closeImportPanel = () => {
    importOpen = false;
    parsedImport = null;
    fileInput.value = '';
    previewMount.replaceChildren();
    importPanelMount.classList.add('hidden');
  };

  const renderImportPreview = () => {
    if (!parsedImport) {
      previewMount.replaceChildren();
      return;
    }

    if (parsedImport.fatalError) {
      mount(
        previewMount,
        h('div', { className: 'alert alert-danger', role: 'alert' }, parsedImport.fatalError),
        h(
          'div',
          { className: 'import-actions-row' },
          h('button', { type: 'button', className: 'btn btn-sm btn-secondary', onclick: closeImportPanel }, 'Hủy')
        )
      );
      return;
    }

    const { counts, rows, validNewItems } = parsedImport;

    const summaryBar = h(
      'div',
      { className: 'import-summary-bar' },
      h('span', { className: 'badge badge-brand' }, `Tổng: ${counts.total} dòng`),
      h('span', { className: 'badge badge-transit' }, `Hợp lệ (thêm mới): ${counts.validNew}`),
      counts.duplicates > 0 ? h('span', { className: 'badge badge-sample' }, `Trùng lặp (bỏ qua): ${counts.duplicates}`) : null,
      counts.errors > 0 ? h('span', { className: 'badge badge-danger' }, `Lỗi: ${counts.errors}`) : null
    );

    const tbody = h(
      'tbody',
      {},
      ...rows.map((r) => {
        const rowClass =
          r.status === 'error'
            ? 'preview-row-error'
            : r.status === 'valid'
              ? ''
              : 'preview-row-dup';

        const statusCellContent = [];
        if (r.status === 'valid') {
          statusCellContent.push(h('span', { className: 'badge badge-transit' }, 'Hợp lệ • Sẽ lưu'));
        } else if (r.status === 'error') {
          statusCellContent.push(h('span', { className: 'badge badge-danger' }, 'Lỗi dữ liệu'));
          statusCellContent.push(
            h('ul', { className: 'preview-error-list' }, ...r.errors.map((e) => h('li', {}, e)))
          );
        } else {
          statusCellContent.push(h('span', { className: 'badge badge-sample' }, 'Trùng lặp • Bỏ qua'));
          statusCellContent.push(h('div', { className: 'preview-dup-note' }, r.errors[0] || ''));
        }

        const dayText =
          DAY_LABELS[Number(r.raw.day_of_week)] ||
          (r.raw.day_of_week !== '' ? `Giá trị: ${r.raw.day_of_week}` : '(Trống)');
        const timeText = `${formatTimeHHMM(r.raw.start_time)} – ${formatTimeHHMM(r.raw.end_time)}`;

        return h(
          'tr',
          { className: rowClass },
          h('td', { 'data-label': 'Dòng', className: 'mono' }, `#${r.lineNumber}`),
          h('td', { 'data-label': 'Môn học' }, h('strong', {}, r.raw.subject_name || '(Trống)')),
          h('td', { 'data-label': 'Thứ' }, dayText),
          h('td', { 'data-label': 'Giờ học', className: 'mono' }, timeText),
          h('td', { 'data-label': 'Cơ sở / Phòng' }, `${r.raw.campus_code || '(Trống)'}${r.raw.room ? ` (${r.raw.room})` : ''}`),
          h('td', { 'data-label': 'Trạng thái' }, ...statusCellContent)
        );
      })
    );

    const table = h(
      'div',
      { className: 'preview-table-wrap' },
      h(
        'table',
        { className: 'preview-table' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', {}, 'Dòng'),
            h('th', {}, 'Môn học'),
            h('th', {}, 'Thứ'),
            h('th', {}, 'Giờ'),
            h('th', {}, 'Cơ sở'),
            h('th', {}, 'Trạng thái')
          )
        ),
        tbody
      )
    );

    const confirmBtn = h(
      'button',
      {
        type: 'button',
        id: 'btn-confirm-import',
        className: 'btn btn-primary',
        disabled: validNewItems.length === 0 || isImporting,
        onclick: async () => {
          if (isImporting || validNewItems.length === 0) return;
          isImporting = true;
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Đang lưu...';
          try {
            const result = await busMateApi.importSchedules(validNewItems);
            closeImportPanel();
            await refreshList();

            if (result.insertedCount > 0) {
              showToast(`Đã lưu ${result.insertedCount} buổi học mới vào thời khóa biểu.`);
              postImportBanner.className = 'alert alert-info';
              mount(
                postImportBanner,
                h(
                  'div',
                  { style: 'display:grid;gap:8px;width:100%;' },
                  h(
                    'strong',
                    {},
                    `Nhập thành công ${result.insertedCount} buổi học mới${result.skippedDuplicates > 0 ? ` (bỏ qua ${result.skippedDuplicates} bản ghi trùng)` : ''}.`
                  ),
                  h(
                    'div',
                    { className: 'import-actions-row' },
                    ...result.importedDays.map((dayNum) =>
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'btn btn-sm btn-primary',
                          onclick: () => {
                            appState.selectedDay = dayNum;
                            appState.selectedDemoScenario = 'live_demo_schedule';
                            window.location.hash = '#/dashboard';
                          }
                        },
                        `Xem tuyến đề xuất ${DAY_LABELS[dayNum]}`
                      )
                    )
                  )
                )
              );
            } else {
              showToast('Không có buổi học mới nào cần lưu (tất cả đều trùng lặp).');
            }
          } catch (err) {
            showToast(err?.message || 'Lỗi khi lưu thời khóa biểu.');
          } finally {
            isImporting = false;
          }
        }
      },
      validNewItems.length > 0
        ? `Xác nhận lưu (${validNewItems.length} buổi mới)`
        : 'Không có buổi mới để lưu'
    );

    const cancelBtn = h(
      'button',
      {
        type: 'button',
        id: 'btn-cancel-import',
        className: 'btn btn-secondary',
        onclick: () => {
          closeImportPanel();
          showToast('Đã hủy nhập thời khóa biểu (không ghi dữ liệu).');
        }
      },
      'Hủy'
    );

    mount(
      previewMount,
      summaryBar,
      counts.errors > 0
        ? h(
            'div',
            { className: 'alert alert-warning' },
            `Phát hiện ${counts.errors} dòng lỗi (tô đỏ bên dưới). Bạn có thể sửa file rồi chọn lại, hoặc xác nhận chỉ lưu ${counts.validNew} dòng hợp lệ.`
          )
        : null,
      table,
      h('div', { className: 'import-actions-row' }, confirmBtn, cancelBtn)
    );
  };

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) {
      parsedImport = null;
      renderImportPreview();
      return;
    }
    const text = await file.text();
    const existing = await busMateApi.getSchedule();
    parsedImport = parseAndValidateTimetableFile(file.name, text, campuses, existing);
    renderImportPreview();
  });

  mount(
    importPanelMount,
    h(
      'div',
      { className: 'import-panel' },
      h(
        'div',
        { className: 'option-header' },
        h('h2', { style: 'margin:0;font-size:1.1rem;' }, 'Nhập thời khóa biểu từ CSV / JSON'),
        h('button', { type: 'button', className: 'btn btn-sm btn-ghost', onclick: closeImportPanel }, 'Đóng ✕')
      ),
      h(
        'p',
        { className: 'field-hint', style: 'margin:0;' },
        'Hỗ trợ tệp CSV (có UTF-8 BOM, tên môn chứa dấu phẩy trong ngoặc kép) và JSON. Mã cơ sở hợp lệ: SAIGON, DBP_D, UVK, THUDUC_E, HITECH_R. Thứ ISO: 1 (Thứ 2) đến 7 (Chủ nhật).'
      ),
      h(
        'div',
        {
          className: 'card',
          style: 'background: var(--color-surface-card); border-left: 4px solid var(--color-brand); margin-top: 10px; margin-bottom: 12px;'
        },
        h('h3', { style: 'margin: 0 0 6px 0; font-size: 0.98rem;' }, '⚡ Đồng bộ 1-click từ Cổng Học vụ HUTECH (Bookmarklet)'),
        h(
          'p',
          { className: 'field-hint', style: 'margin: 0 0 10px 0;' },
          'Kéo nút màu xanh bên dưới thả vào thanh Dấu trang (Bookmarks bar). Khi mở xem Thời khóa biểu trên hocvudientu.hutech.edu.vn, chỉ cần bấm vào bookmark đó để nạp lịch tự động!'
        ),
        h(
          'div',
          { className: 'import-actions-row' },
          h(
            'a',
            {
              href: HUTECH_BOOKMARKLET_HREF,
              className: 'btn btn-sm btn-primary',
              title: 'Kéo nút này thả lên thanh Dấu trang của trình duyệt'
            },
            '🚌 Lấy TKB HUTECH (Kéo lên thanh Dấu trang)'
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm btn-secondary',
              onclick: async () => {
                await navigator.clipboard.writeText(HUTECH_BOOKMARKLET_HREF);
                showToast('Đã sao chép mã Bookmarklet! Tạo một Bookmark mới trên trình duyệt và dán mã này vào.');
              }
            },
            '📋 Sao chép mã Bookmarklet'
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm btn-secondary',
              onclick: async () => {
                try {
                  const clipText = await navigator.clipboard.readText();
                  if (!clipText || (!clipText.includes('{') && !clipText.includes('['))) {
                    showToast('Bộ nhớ tạm không chứa dữ liệu JSON thời khóa biểu.');
                    return;
                  }
                  const existing = await busMateApi.getSchedule();
                  parsedImport = parseAndValidateTimetableFile('clipboard.json', clipText, campuses, existing);
                  renderImportPreview();
                  showToast('Đã nạp thời khóa biểu từ bộ nhớ tạm!');
                } catch {
                  showToast('Vui lòng cấp quyền truy cập bộ nhớ tạm hoặc chọn tệp bên dưới.');
                }
              }
            },
            '📋 Dán JSON từ Clipboard'
          )
        )
      ),
      h(
        'div',
        { className: 'import-actions-row' },
        h(
          'a',
          {
            href: './samples/lich-hoc-mau.csv',
            download: 'lich-hoc-mau.csv',
            className: 'btn btn-sm btn-secondary'
          },
          '⬇ Tải CSV mẫu'
        ),
        h(
          'a',
          {
            href: './samples/lich-hoc-mau.json',
            download: 'lich-hoc-mau.json',
            className: 'btn btn-sm btn-secondary'
          },
          '⬇ Tải JSON mẫu'
        )
      ),
      h(
        'div',
        { className: 'file-drop-zone' },
        h('label', { for: 'timetable-file-input', style: 'font-weight:700;font-size:0.88rem;' }, 'Bước 1: Chọn tệp .csv hoặc .json từ máy'),
        fileInput
      ),
      previewMount
    )
  );

  const openImportBtn = h(
    'button',
    {
      type: 'button',
      id: 'btn-open-import',
      className: 'btn min-banner-btn-primary',
      onclick: () => {
        importOpen = !importOpen;
        importPanelMount.classList.toggle('hidden', !importOpen);
      }
    },
    'Nhập thời khóa biểu'
  );

  const form = h(
    'form',
    {
      className: 'card form-grid',
      onsubmit: async (evt) => {
        evt.preventDefault();
        formError.className = 'hidden';
        const sMin = parseTimeToMinutes(startInput.value);
        const eMin = parseTimeToMinutes(endInput.value);
        if (sMin === null || eMin === null || sMin >= eMin) {
          formError.className = 'alert alert-danger';
          formError.textContent = 'Giờ bắt đầu phải nhỏ hơn giờ kết thúc.';
          return;
        }
        try {
          await busMateApi.upsertSchedule({
            id: editingId,
            subject_name: subjectInput.value.trim(),
            day_of_week: Number(daySelect.value),
            start_time: toPostgresTime(startInput.value),
            end_time: toPostgresTime(endInput.value),
            campus_id: campusSelect.value,
            room: roomInput.value.trim()
          });
          showToast(editingId ? 'Đã cập nhật buổi học.' : 'Đã thêm buổi học mới.');
          resetForm();
          await refreshList();
        } catch (err) {
          formError.className = 'alert alert-danger';
          formError.textContent = err?.message || 'Không thể lưu buổi học.';
        }
      }
    },
    h('h2', { style: 'margin:0;font-size:1.1rem;' }, 'Thêm / Sửa buổi học thủ công'),
    h('div', { className: 'field' }, h('label', { for: 'sch-subject' }, 'Tên môn học'), subjectInput),
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', { for: 'sch-day' }, 'Thứ trong tuần (ISO 1–7)'), daySelect),
      h('div', { className: 'field' }, h('label', { for: 'sch-room' }, 'Phòng học'), roomInput)
    ),
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', { for: 'sch-start' }, 'Giờ bắt đầu'), startInput),
      h('div', { className: 'field' }, h('label', { for: 'sch-end' }, 'Giờ kết thúc'), endInput)
    ),
    h('div', { className: 'field' }, h('label', { for: 'sch-campus' }, 'Cơ sở HUTECH'), campusSelect),
    formError,
    h('div', { style: 'display:flex;gap:8px;' }, submitBtn, cancelEditBtn)
  );

  const schedBanner = h(
    'section',
    { className: 'dash-map-banner sched-hero-banner' },
    h('div', { className: 'min-banner-glow min-banner-glow-a', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-glow min-banner-glow-b', 'aria-hidden': 'true' }),
    h('div', { className: 'min-banner-grid', 'aria-hidden': 'true' }),
    h(
      'div',
      { className: 'dash-banner-grid' },
      h(
        'div',
        { className: 'dash-banner-copy' },
        h('span', { className: 'min-banner-badge hero-ltr', style: '--hero-delay:0ms;' }, 'THỜI KHÓA BIỂU HUTECH • 5 CƠ SỞ'),
        h('h1', { className: 'dash-banner-title hero-ltr', style: '--hero-delay:80ms;' }, 'Thời khóa biểu'),
        h('p', { className: 'dash-banner-desc hero-ltr', style: '--hero-delay:150ms;' }, 'Nhập từng buổi học hoặc tải lên CSV / JSON để tự động đề xuất tuyến xe buýt tối ưu theo cơ sở.'),
        h(
          'div',
          { className: 'min-hero-cta hero-ltr', style: '--hero-delay:220ms;' },
          openImportBtn,
          routeLink
        )
      ),
      h(
        'div',
        { className: 'sched-banner-visual-card hero-ltr', style: '--hero-delay:140ms;' },
        calendar.element,
        h(
          'div',
          { className: 'dash-banner-map-foot' },
          scheduleCountLabel
        )
      ),
      calendar.agenda
    )
  );

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container' },
        schedBanner,
        postImportBanner,
        importPanelMount,
        h('div', { className: 'grid-2', style: 'align-items:start;' }, form, listWrap)
      )
    )
  );

  await refreshList();

  // Handle auto-sync from HUTECH Bookmarklet URL parameter (?sync=...)
  const hashParts = (window.location.hash || '').split('?');
  if (hashParts.length > 1) {
    const params = new URLSearchParams(hashParts[1]);
    const syncParam = params.get('sync');
    if (syncParam) {
      try {
        const decoded = decodeURIComponent(escape(atob(decodeURIComponent(syncParam))));
        importOpen = true;
        importPanelMount.classList.remove('hidden');
        const existing = await busMateApi.getSchedule();
        parsedImport = parseAndValidateTimetableFile('hutech-sync.json', decoded, campuses, existing);
        renderImportPreview();
        showToast('Đã nhận thời khóa biểu tự động từ Cổng Học vụ HUTECH!');
      } catch (e) {
        console.warn('[Sync parse error]', e);
      }
    }
  }
}

/* ==========================================================================
   VIEW 5: Saved Places + Interactive Map Picker (#/places)
   ========================================================================== */
async function renderPlacesView(root) {
  const [campuses, places] = await Promise.all([
    busMateApi.getCampuses(),
    busMateApi.getSavedPlaces()
  ]);

  const defaultPlace = places.find((p) => p.is_default) || places[0];
  let pickedLat = defaultPlace?.lat ?? APP_CONFIG.DEFAULT_MAP_CENTER[0];
  let pickedLng = defaultPlace?.lng ?? APP_CONFIG.DEFAULT_MAP_CENTER[1];

  const labelInput = h('input', { id: 'pl-label', type: 'text', required: true, value: defaultPlace?.label || 'Nhà trọ Bình Thạnh' });
  const addrInput = h('input', { id: 'pl-addr', type: 'text', value: defaultPlace?.address || 'Gần 475A Điện Biên Phủ, Bình Thạnh' });
  const latInput = h('input', { id: 'pl-lat', type: 'number', step: '0.000001', required: true, value: String(pickedLat) });
  const lngInput = h('input', { id: 'pl-lng', type: 'number', step: '0.000001', required: true, value: String(pickedLng) });
  const defaultCheck = h('input', { id: 'pl-default', type: 'checkbox', checked: true });
  const mapEl = h('div', { className: 'map-frame' });
  const listWrap = h('div', { className: 'form-grid', style: 'margin-top:16px;' });

  const renderPlaceList = async () => {
    const current = await busMateApi.getSavedPlaces();
    if (!current.length) {
      mount(listWrap, h('div', { className: 'alert alert-warning' }, 'Chưa có nơi ở nào được lưu.'));
      return;
    }
    mount(
      listWrap,
      ...current.map((p) =>
        h(
          'div',
          { className: 'card' },
          h(
            'div',
            { className: 'option-header' },
            h('strong', {}, p.label),
            p.is_default ? h('span', { className: 'badge badge-transit' }, 'Mặc định') : null
          ),
          h('div', { className: 'session-meta' }, p.address || 'Không có địa chỉ'),
          h('div', { className: 'field-hint mono' }, `Tọa độ: ${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)}`),
          h(
            'div',
            { style: 'margin-top:10px;' },
            h(
              'button',
              {
                type: 'button',
                className: 'btn btn-sm btn-danger',
                onclick: async () => {
                  await busMateApi.deletePlace(p.id);
                  showToast('Đã xóa địa điểm.');
                  await renderPlaceList();
                }
              },
              'Xóa'
            )
          )
        )
      )
    );
  };

  const form = h(
    'form',
    {
      className: 'card form-grid',
      onsubmit: async (evt) => {
        evt.preventDefault();
        await busMateApi.savePlace({
          label: labelInput.value.trim(),
          address: addrInput.value.trim(),
          lat: Number(latInput.value),
          lng: Number(lngInput.value),
          is_default: defaultCheck.checked
        });
        showToast('Đã lưu vị trí nơi ở.');
        await renderPlaceList();
      }
    },
    h('h2', { style: 'margin:0;font-size:1.1rem;' }, 'Lưu điểm xuất phát (Nhà)'),
    h('p', { className: 'field-hint', style: 'margin:0;' }, 'Chạm vào bản đồ OpenStreetMap bên cạnh để chọn nhanh tọa độ nhà của bạn.'),
    h('div', { className: 'field' }, h('label', { for: 'pl-label' }, 'Tên gợi nhớ'), labelInput),
    h('div', { className: 'field' }, h('label', { for: 'pl-addr' }, 'Địa chỉ'), addrInput),
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', { for: 'pl-lat' }, 'Vĩ độ (lat)'), latInput),
      h('div', { className: 'field' }, h('label', { for: 'pl-lng' }, 'Kinh độ (lng)'), lngInput)
    ),
    h(
      'label',
      { style: 'display:flex;align-items:center;gap:8px;font-size:0.9rem;cursor:pointer;' },
      defaultCheck,
      h('span', {}, 'Đặt làm nơi ở mặc định cho buổi học đầu tiên trong ngày')
    ),
    h('button', { type: 'submit', className: 'btn btn-primary' }, 'Lưu nơi ở')
  );

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container' },
        h(
          'div',
          { className: 'section-header' },
          h(
            'div',
            {},
            h('h1', { className: 'section-title' }, 'Nơi ở & Điểm xuất phát'),
            h('p', { className: 'section-subtitle' }, 'Hệ thống tìm trạm xe buýt mẫu trong bán kính 800 m quanh điểm này.')
          )
        ),
        h('div', { className: 'grid-2', style: 'align-items:start;' }, form, mapEl),
        listWrap
      )
    )
  );

  const picker = renderPlacePickerMap(mapEl, pickedLat, pickedLng, campuses, (lat, lng) => {
    latInput.value = String(lat);
    lngInput.value = String(lng);
    showToast(`Đã chọn tọa độ: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
  });
  if (picker?.map) {
    appState.activeLeafletMap = picker.map;
  }

  await renderPlaceList();
}

/* ==========================================================================
   VIEW 6: Route Map Detail (#/map)
   ========================================================================== */
async function renderMapView(root) {
  let ctx = appState.activeMapContext;
  if (!ctx) {
    const rec = await busMateApi.recommendRoutes(appState.selectedDay, null, appState.selectedDemoScenario);
    const first = (rec.sessions || []).find((s) => s.best_option && s.best_option.mode === 'bus');
    if (first) {
      ctx = { session: first, option: first.best_option };
      appState.activeMapContext = ctx;
    }
  }

  const mapEl = h('div', { className: 'map-frame map-tall' });

  const infoCard = ctx
    ? h(
        'div',
        { className: 'card form-grid', style: 'margin-bottom:16px;' },
        h(
          'div',
          { className: 'option-header' },
          h(
            'div',
            { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' },
            h('span', { className: 'route-placard' }, ctx.option?.route_code || 'Lộ trình'),
            h('strong', {}, ctx.session.subject_name)
          ),
          ctx.option?.is_sample_data || (ctx.option?.transfer && busMateApi.isDemoMode())
            ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu • Cần đối chiếu nguồn chính thức')
            : null
        ),
        h(
          'div',
          { className: 'session-meta' },
          ctx.option?.transfer ? `${ctx.session.origin?.label || 'Điểm đi'} → ${ctx.session.destination_campus?.name || 'HUTECH'} · Xuất phát ${formatTimeHHMM(ctx.option.latest_departure_time)} · ${ctx.option.total_minutes} phút` :
          `${ctx.session.origin?.label || ''} → ${ctx.option?.board_stop?.name || ''} → ${ctx.option?.alight_stop?.name || ''} → ${ctx.session.destination_campus?.name || ''}`
        ),
        ctx.option?.transfer ? buildTransferSteps(ctx.option) :
          ctx.option?.mode === 'bus' ? buildOptionBreakdown(ctx.option) : null
      )
    : h(
        'div',
        { className: 'alert alert-info', style: 'margin-bottom:16px;' },
        'Chưa chọn tuyến cụ thể. Bản đồ hiển thị khu vực cơ sở chính HUTECH (475A Điện Biên Phủ).'
      );

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container' },
        h(
          'div',
          { className: 'section-header' },
          h(
            'div',
            {},
            h('h1', { className: 'section-title' }, 'Bản đồ lộ trình'),
            h('p', { className: 'section-subtitle' }, 'Theo dõi từng chặng từ điểm xuất phát đến trường.')
          ),
          h(
            'div',
            { style: 'display:flex;gap:8px;flex-wrap:wrap;' },
            (() => {
              const gmapsUrl = buildGoogleMapsTransitUrl(ctx?.session?.origin, ctx?.session?.destination_campus);
              return gmapsUrl
                ? h(
                    'a',
                    {
                      href: gmapsUrl,
                      target: '_blank',
                      rel: 'noopener noreferrer',
                      className: 'btn btn-sm btn-primary'
                    },
                    'Mở chỉ đường Google Maps'
                  )
                : null;
            })(),
            h('a', { href: '#/dashboard', className: 'btn btn-sm btn-secondary' }, '← Quay lại đề xuất')
          )
        ),
        infoCard,
        h(
          'div',
          { className: 'mob-map-legend', 'aria-label': 'Chú giải bản đồ' },
          h('span', { className: 'mob-legend-chip' }, h('span', { className: 'mob-legend-dot', style: 'background:#7839E8;' }), 'Xuất phát'),
          h('span', { className: 'mob-legend-chip' }, h('span', { className: 'mob-legend-dot', style: 'background:#16B981;' }), 'Trạm lên xe'),
          h('span', { className: 'mob-legend-chip' }, h('span', { className: 'mob-legend-dot', style: 'background:#258BEE;' }), 'Trạm trung gian'),
          ctx?.option?.transfer ? h('span', { className: 'mob-legend-chip' },
            h('span', { className: 'mob-legend-dot', style: 'background:#ea580c;' }), 'Đổi xe') : null,
          h('span', { className: 'mob-legend-chip' }, h('span', { className: 'mob-legend-dot', style: 'background:#F16C9B;' }), 'Trạm xuống xe'),
          h('span', { className: 'mob-legend-chip' }, h('span', { className: 'mob-legend-dot', style: 'background:#F5A623;' }), 'Cơ sở HUTECH')
        ),
        mapEl,
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            style:
              'position:fixed;left:20px;bottom:20px;z-index:1000;box-shadow:0 8px 24px rgba(15,23,42,0.32);border-radius:999px;padding:10px 18px;',
            onclick: () => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                window.location.hash = '#/dashboard';
              }
            }
          },
          '← Quay lại'
        )
      )
    )
  );

  appState.activeLeafletMap = renderRouteMap(mapEl, ctx?.session, ctx?.option);
}

/* ==========================================================================
   VIEW 7: Favorite Routes (#/favorites)
   ========================================================================== */
async function renderFavoritesView(root) {
  const [favorites, routes] = await Promise.all([busMateApi.getFavorites(), busMateApi.getBusRoutes()]);
  if (location.hash.split('?')[0] !== '#/favorites') return;
  const saved = new Set(favorites.map(f => f.route_id));
  appState.favoriteRouteIds = saved;
  let savedOnly = false;
  let current = 0;
  const pending = new Set();
  const preview = h('div', { className: 'fav-preview', 'aria-live': 'polite' });
  const list = h('div', { className: 'fav-list' });
  const search = h('input', {
    type: 'search', placeholder: 'Tìm số tuyến, địa điểm hoặc cơ sở…',
    'aria-label': 'Tìm số tuyến, địa điểm hoặc cơ sở', oninput: renderCards
  });
  const filters = [false, true].map(mode => h('button', {
    type: 'button', onclick: () => { savedOnly = mode; renderCards(); }
  }));
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('đ', 'd');
  const stops = route => route.name.replace(/^Tuyến [^:]+:\s*/i, '').split(/\s+[–—-]\s+/);
  const time = value => value ? formatTimeHHMM(value) : '—';

  function ticket(route, featured = false) {
    const points = stops(route);
    const active = saved.has(route.id);
    const action = h('button', {
      type: 'button', className: 'fav-star', disabled: pending.has(route.id),
      'aria-pressed': String(active),
      'aria-label': (active ? 'Bỏ lưu tuyến ' : 'Lưu tuyến ') + route.route_code,
      onclick: async () => {
        if (pending.has(route.id)) return;
        pending.add(route.id);
        action.disabled = true;
        try {
          const added = await busMateApi.toggleFavorite(route.id);
          if (added) saved.add(route.id);
          else saved.delete(route.id);
          if (added) current = [...saved].indexOf(route.id);
          showToast((added ? 'Đã lưu tuyến ' : 'Đã bỏ lưu tuyến ') + route.route_code);
        } catch (error) {
          showToast(error.message || 'Không thể cập nhật tuyến yêu thích.');
          return;
        } finally {
          pending.delete(route.id);
          action.disabled = false;
        }
        renderCards();
        renderPreview();
      }
    }, active ? '★ Đã lưu' : '☆ Lưu tuyến');
    const stat = (label, value) => h('div', {}, h('span', {}, label), h('strong', { className: 'mono' }, value));
    return h('article', { className: 'fav-ticket' },
      h('div', { className: 'fav-top' },
        h('strong', { className: 'fav-code mono' }, 'Tuyến ' + route.route_code),
        action
      ),
      h('h3', {}, points.length > 1 ? points[0] + ' → ' + points.at(-1) : points[0]),
      h('div', { className: 'fav-times' },
        stat('Chuyến đầu', time(route.first_trip_time)),
        stat('Chuyến cuối', time(route.last_trip_time)),
        stat('Giãn cách', route.headway_minutes ? route.headway_minutes + ' phút' : '—')
      ),
      featured ? null : h('details', {},
        h('summary', {}, 'Xem lộ trình'),
        h('ol', {}, points.map(point => h('li', {}, point))),
        route.source_note ? h('p', {}, route.source_note) : null
      )
    );
  }

  function renderPreview() {
    const items = [...saved].map(id => routes.find(r => r.id === id)).filter(Boolean);
    if (!items.length) {
      mount(preview, h('div', { className: 'fav-empty' },
        h('img', { src: './assets/bus-sticker.svg', width: 116, alt: '' }),
        h('div', {}, h('h3', {}, 'Chưa có tuyến yêu thích'),
          h('p', {}, 'Bấm ☆ Lưu tuyến ở danh sách bên dưới để xem nhanh giờ xe tại đây.'))));
      return;
    }
    current = Math.min(current, items.length - 1);
    const move = (delta, label) => h('button', {
      type: 'button', 'aria-label': label, onclick: () => {
        current = (current + delta + items.length) % items.length;
        renderPreview();
        preview.querySelector('[aria-label="' + label + '"]').focus({ preventScroll: true });
      }
    }, delta < 0 ? '‹' : '›');
    mount(preview, ticket(items[current], true),
      items.length > 1 ? h('div', { className: 'fav-pager' }, move(-1, 'Tuyến trước'),
        (current + 1) + ' / ' + items.length, move(1, 'Tuyến sau')) : null);
  }

  function renderCards() {
    const query = normalize(search.value.trim());
    filters[0].textContent = 'Tất cả (' + routes.length + ')';
    filters[1].textContent = 'Đã lưu (' + saved.size + ')';
    filters.forEach((button, index) => button.setAttribute('aria-pressed', String(savedOnly === Boolean(index))));
    const visible = routes.filter(r => (!savedOnly || saved.has(r.id)) &&
      normalize([r.route_code, r.name, r.source_note].join(' ')).includes(query));
    mount(list, visible.length ? visible.map(r => ticket(r)) :
      h('div', { className: 'card fav-no-results' },
        h('strong', {}, query ? 'Không tìm thấy tuyến phù hợp.' : savedOnly ? 'Bạn chưa lưu tuyến nào.' : 'Chưa có dữ liệu tuyến.'),
        query || savedOnly ? h('button', { type: 'button', className: 'btn btn-secondary', onclick: () => {
          search.value = '';
          savedOnly = false;
          renderCards();
          search.focus();
        } }, 'Xem tất cả tuyến') : null));
  }

  mount(root, h('section', { className: 'page-section favorites-page' },
    h('div', { className: 'dash-map-banner' },
      h('div', { className: 'min-banner-grid', 'aria-hidden': 'true' }),
      h('div', { className: 'dash-banner-grid' },
        h('div', {},
          h('span', { className: 'min-banner-badge' }, '★  Tuyến đã lưu'),
          h('h1', { className: 'dash-banner-title' }, 'Tuyến xe yêu thích'),
          h('p', { className: 'dash-banner-desc' }, 'Xem nhanh giờ xe thường đi hoặc tìm tuyến mới theo cơ sở học.'),
          h('a', { href: '#/schedule', className: 'btn min-banner-btn-primary' }, 'Xem lịch học →')
        ), preview
      )
    ),
    h('div', { className: 'fav-tools' }, h('div', {}, filters), search),
    h('p', { className: 'fav-note' }, 'Dữ liệu mẫu · Kiểm tra giờ chạy thực tế trước khi đi.'),
    list
  ));
  renderPreview();
  renderCards();
}


/* ==========================================================================
   VIEW 8: Settings (#/settings)
   ========================================================================== */
async function renderSettingsView(root) {
  const [profile, session] = await Promise.all([
    busMateApi.getProfile().catch(() => null),
    busMateApi.getSession()
  ]);

  let currentBuffer = clampBufferMinutes(profile?.buffer_minutes ?? APP_CONFIG.DEFAULT_BUFFER_MINUTES);
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';

  const bufferValueBadge = h('strong', { className: 'mono', style: 'font-size:1.1rem;color:var(--brand);' }, `${currentBuffer} phút`);
  const rangeInput = h('input', {
    id: 'cfg-buffer-range',
    type: 'range',
    min: APP_CONFIG.MIN_BUFFER_MINUTES,
    max: APP_CONFIG.MAX_BUFFER_MINUTES,
    value: currentBuffer
  });
  const numberInput = h('input', {
    id: 'cfg-buffer-num',
    type: 'number',
    min: APP_CONFIG.MIN_BUFFER_MINUTES,
    max: APP_CONFIG.MAX_BUFFER_MINUTES,
    value: currentBuffer
  });

  const syncBufferDisplay = (val) => {
    currentBuffer = clampBufferMinutes(val);
    rangeInput.value = String(currentBuffer);
    numberInput.value = String(currentBuffer);
    bufferValueBadge.textContent = `${currentBuffer} phút`;
  };

  rangeInput.addEventListener('input', () => syncBufferDisplay(rangeInput.value));
  numberInput.addEventListener('change', () => syncBufferDisplay(numberInput.value));

  const darkCheckbox = h('input', {
    id: 'cfg-dark-mode',
    type: 'checkbox',
    checked: currentTheme === 'dark'
  });

  darkCheckbox.addEventListener('change', async () => {
    const next = darkCheckbox.checked ? 'dark' : 'light';
    applyTheme(next);
    if (session) {
      await busMateApi.updateProfile({ dark_mode: darkCheckbox.checked }).catch(() => {});
    }
    showToast(darkCheckbox.checked ? 'Đã bật chế độ tối.' : 'Đã chuyển sang chế độ sáng.');
  });

  const saveBufferBtn = h(
    'button',
    {
      type: 'button',
      className: 'btn btn-primary',
      onclick: async () => {
        const clamped = clampBufferMinutes(numberInput.value);
        syncBufferDisplay(clamped);
        await busMateApi.updateProfile({ buffer_minutes: clamped });
        showToast(`Đã lưu thời gian đệm: ${clamped} phút.`);
      }
    },
    'Lưu thời gian đệm'
  );

  const logoutBtn = session
    ? h(
        'button',
        {
          type: 'button',
          className: 'btn btn-danger',
          onclick: logout
        },
        'Đăng xuất'
      )
    : h('a', { href: '#/auth', className: 'btn btn-primary' }, 'Đăng nhập');

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'container', style: 'max-width:680px;' },
        h(
          'div',
          { className: 'section-header' },
          h(
            'div',
            {},
            h('h1', { className: 'section-title' }, 'Cài đặt cá nhân'),
            h('p', { className: 'section-subtitle' }, 'Tùy chỉnh thời gian đệm an toàn và giao diện sáng/tối.')
          )
        ),
        h(
          'div',
          { className: 'form-grid' },
          h(
            'div',
            { className: 'card form-grid' },
            h(
              'div',
              { className: 'option-header' },
              h('strong', {}, 'Thời gian đệm an toàn (buffer_minutes)'),
              bufferValueBadge
            ),
            h('p', { className: 'field-hint', style: 'margin:0;' }, 'Mặc định 10 phút, tự động kẹp trong khoảng 5–20 phút trước khi lưu vào profiles.buffer_minutes.'),
            rangeInput,
            h('div', { className: 'field' }, h('label', { for: 'cfg-buffer-num' }, 'Nhập số phút (5–20)'), numberInput),
            h('div', {}, saveBufferBtn)
          ),
          h(
            'div',
            { className: 'card form-grid' },
            h('strong', {}, 'Giao diện'),
            h(
              'label',
              { style: 'display:flex;align-items:center;gap:10px;cursor:pointer;' },
              darkCheckbox,
              h('span', {}, 'Bật chế độ tối (Dark Mode)')
            )
          ),
          h(
            'div',
            { className: 'card form-grid' },
            h('strong', {}, 'Thông báo & Nhắc giờ lên xe trên Website'),
            h(
              'p',
              { className: 'field-hint', style: 'margin:0;' },
              'Website hiển thị rõ giờ nên xuất phát muộn nhất và cảnh báo chuyển cơ sở gấp trực tiếp trên màn hình Đề xuất. Hiện tại website chưa hỗ trợ gửi thông báo đẩy (Web Push) khi người dùng đã đóng trình duyệt.'
            )
          ),
          h(
            'div',
            { className: 'card form-grid' },
            h('strong', {}, 'Phiên đăng nhập'),
            h(
              'div',
              { className: 'session-meta' },
              session ? `Đang đăng nhập: ${session.user?.email || 'Tài khoản mẫu'}` : 'Chưa đăng nhập'
            ),
            h('div', {}, logoutBtn)
          )
        )
      )
    )
  );
}

async function renderProfileView(root, activeTab = 'info') {
  const session = await busMateApi.getSession();
  if (!session) {
    mount(
      root,
      h(
        'section',
        { className: 'page-section' },
        h(
          'div',
          { className: 'card', style: 'max-width:460px;margin:24px auto;text-align:center;padding:28px;' },
          h('div', { className: 'account-cover' },
            h('h1', { className: 'mob-greeting-title', style: 'margin-bottom:8px;' }, 'Hồ sơ cá nhân'),
            h('p', { className: 'section-subtitle', style: 'margin-bottom:16px;' }, 'Đăng nhập để quản lý thông tin, nơi ở mặc định và lịch học.')
          ),
          h('a', { href: '#/auth', className: 'btn btn-primary' }, 'Đăng nhập')
        )
      )
    );
    return;
  }

  const [profile, campuses, initialPlaces, initialSchedule] = await Promise.all([
    busMateApi.getProfile().catch(() => null),
    busMateApi.getCampuses().catch(() => []),
    busMateApi.getSavedPlaces().catch(() => []),
    busMateApi.getSchedule().catch(() => [])
  ]);

  // --- SECTION 1: THÔNG TIN CÁ NHÂN (Tên, SĐT, MSSV, Thời gian đệm) ---
  const nameInput = h('input', { className: 'input', type: 'text', value: profile?.full_name || '', placeholder: 'Nhập họ và tên' });
  const phoneInput = h('input', { className: 'input mono', type: 'tel', value: profile?.phone || '', placeholder: 'Nhập số điện thoại' });
  const codeInput = h('input', { className: 'input mono', type: 'text', value: profile?.student_code || '', placeholder: 'Nhập mã số sinh viên' });
  const bufVal = clampBufferMinutes(profile?.buffer_minutes ?? APP_CONFIG.DEFAULT_BUFFER_MINUTES);
  const bufDisplay = h('strong', { className: 'mono', style: 'color:var(--brand);' }, `${bufVal} phút`);
  const bufSlider = h('input', {
    className: 'range-input',
    type: 'range',
    min: String(APP_CONFIG.MIN_BUFFER_MINUTES),
    max: String(APP_CONFIG.MAX_BUFFER_MINUTES),
    value: String(bufVal),
    oninput: () => { bufDisplay.textContent = `${bufSlider.value} phút`; }
  });

  const profileForm = h(
    'form',
    {
      className: 'form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await busMateApi.updateProfile({
            full_name: nameInput.value.trim(),
            phone: phoneInput.value.trim(),
            student_code: codeInput.value.trim(),
            buffer_minutes: Number(bufSlider.value)
          });
          await updateHeaderAuthButton();
          showToast('Đã lưu thông tin hồ sơ.');
        } catch (err) {
          showToast(err?.message || 'Không thể lưu hồ sơ.');
        }
      }
    },
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', {}, 'Họ và tên'), nameInput),
      h('div', { className: 'field' }, h('label', {}, 'Số điện thoại'), phoneInput)
    ),
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', {}, 'Mã số sinh viên'), codeInput),
      h(
        'div',
        { className: 'field' },
        h('label', {}, 'Thời gian đệm: ', bufDisplay),
        bufSlider
      )
    ),
    h(
      'div',
      { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;' },
      h('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Lưu hồ sơ'),
      h(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onclick: logout
        },
        `Đăng xuất (${session.user?.email || ''})`
      )
    )
  );

  // --- SECTION 2: ĐIỀU CHỈNH NƠI Ở MẶC ĐỊNH ---
  const defHome = initialPlaces.find((p) => p.is_default) || initialPlaces[0];
  let pickedLat = defHome ? Number(defHome.lat) : APP_CONFIG.DEFAULT_MAP_CENTER[0];
  let pickedLng = defHome ? Number(defHome.lng) : APP_CONFIG.DEFAULT_MAP_CENTER[1];

  const placeLabelInput = h('input', { className: 'input', id: 'home-name', type: 'text', maxlength: 255, placeholder: 'Nhà, nhà trọ…' });
  const locationPicker = addressPicker(campuses, (lat, lng) => pickerCtrl?.setPoint(lat, lng));
  const isDefaultChk = h('input', { type: 'checkbox', checked: true });
  const placesListMount = h('div', { style: 'display:flex;flex-direction:column;gap:8px;' });
  const pickerMapEl = h('div', { className: 'map-canvas', style: 'height:240px;border-radius:12px;' });
  let pickerCtrl = null;

  const renderPlacesList = async () => {
    const places = await busMateApi.getSavedPlaces().catch(() => []);
    if (places.length === 0) {
      mount(placesListMount, h('div', { className: 'field-hint' }, 'Chưa có nơi ở nào được lưu.'));
      return;
    }
    mount(
      placesListMount,
      ...places.map((pl) =>
        h(
          'div',
          { className: 'mob-backup-row' },
          h(
            'div',
            { style: 'min-width:0;' },
            h(
              'div',
              { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' },
              h('strong', { style: 'font-size:0.9rem;' }, pl.label),
              pl.is_default ? h('span', { className: 'mob-tag mob-tag-ok' }, 'Mặc định') : null
            ),
            h('div', { className: 'min-campus-addr', style: 'margin-top:2px;' }, pl.address || `${Number(pl.lat).toFixed(5)}, ${Number(pl.lng).toFixed(5)}`)
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm btn-secondary',
              onclick: async () => {
                await busMateApi.deletePlace(pl.id);
                await renderPlacesList();
                showToast('Đã xóa địa điểm.');
              }
            },
            'Xóa'
          )
        )
      )
    );
  };

  const saveHome = h('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Lưu nơi ở');
  const placeForm = h(
    'form',
    {
      className: 'form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        if (saveHome.disabled) return;
        const point = locationPicker.read();
        if (!point) return;
        const makeDefault = isDefaultChk.checked;
        saveHome.disabled = true;
        try {
          await busMateApi.savePlace({
            ...point,
            label: placeLabelInput.value.trim() || point.address.slice(0, 255) || 'Nhà',
            is_default: makeDefault
          });
          if (makeDefault) appState.activeMapContext = null;
          placeLabelInput.value = '';
          locationPicker.clear();
          await renderPlacesList();
          showToast(makeDefault ? 'Đã lưu nơi ở mặc định.' : 'Đã lưu nơi ở.');
        } catch (err) {
          showToast(err?.message || 'Không thể lưu nơi ở.');
        } finally {
          saveHome.disabled = false;
        }
      }
    },
    h('div', { className: 'field' }, h('label', { for: 'home-name' }, 'Tên nơi ở (không bắt buộc)'), placeLabelInput),
    locationPicker.element,
    pickerMapEl,
    h(
      'div',
      { style: 'display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;' },
      h('label', { style: 'display:inline-flex;align-items:center;gap:6px;font-size:0.84rem;font-weight:600;' }, isDefaultChk, 'Đặt làm nơi ở mặc định'),
      saveHome
    )
  );

  // --- SECTION 3: THÊM & QUẢN LÝ LỊCH HỌC TRONG PROFILE ---
  const subjInput = h('input', { className: 'input', type: 'text', required: true, placeholder: 'Thiết kế dự án' });
  const daySelect = h(
    'select',
    { className: 'select' },
    ...[1, 2, 3, 4, 5, 6, 7].map((d) => h('option', { value: String(d) }, DAY_LABELS[d]))
  );
  const startInput = h('input', { className: 'input mono', type: 'time', required: true, value: '07:30' });
  const endInput = h('input', { className: 'input mono', type: 'time', required: true, value: '11:40' });
  const roomInput = h('input', { className: 'input mono', type: 'text', placeholder: 'E1-04.01' });
  const campusSelect = h(
    'select',
    { className: 'select' },
    ...campuses.map((c) => h('option', { value: c.id }, `${c.code} — ${shortCampusLabel(c)}`))
  );
  const calendar = createStudyCalendar();
  const schedListMount = h('div', { style: 'display:flex;flex-direction:column;gap:8px;' });

  const renderSchedList = async () => {
    const items = await busMateApi.getSchedule().catch(() => []);
    calendar.update(items);
    if (items.length === 0) {
      mount(schedListMount, h('div', { className: 'field-hint' }, 'Chưa có buổi học nào.'));
      return;
    }
    mount(
      schedListMount,
      ...items.map((it) =>
        h(
          'div',
          { className: 'mob-backup-row' },
          h(
            'div',
            { style: 'min-width:0;' },
            h(
              'div',
              { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;' },
              h('span', { className: 'mob-tag mob-tag-room' }, DAY_LABELS[it.day_of_week] || ''),
              h('strong', { style: 'font-size:0.9rem;' }, it.subject_name),
              it.room ? h('span', { className: 'mob-tag mob-tag-campus mono' }, it.room) : null
            ),
            h('div', { className: 'field-hint', style: 'margin-top:2px;' }, `${formatTimeHHMM(it.start_time)} – ${formatTimeHHMM(it.end_time)} • ${shortCampusLabel(it.campuses)}`)
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-sm btn-secondary',
              onclick: async () => {
                await busMateApi.deleteSchedule(it.id);
                await renderSchedList();
                showToast('Đã xóa buổi học.');
              }
            },
            'Xóa'
          )
        )
      )
    );
  };

  const quickSchedForm = h(
    'form',
    {
      className: 'form-grid',
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await busMateApi.upsertSchedule({
            subject_name: subjInput.value.trim(),
            day_of_week: Number(daySelect.value),
            start_time: toPostgresTime(startInput.value),
            end_time: toPostgresTime(endInput.value),
            campus_id: campusSelect.value,
            room: roomInput.value.trim()
          });
          subjInput.value = '';
          roomInput.value = '';
          await renderSchedList();
          showToast('Đã thêm buổi học mới.');
        } catch (err) {
          showToast(err?.message || 'Không thể thêm buổi học.');
        }
      }
    },
    h(
      'div',
      { className: 'grid-2' },
      h('div', { className: 'field' }, h('label', {}, 'Tên môn học'), subjInput),
      h('div', { className: 'field' }, h('label', {}, 'Phòng học'), roomInput)
    ),
    h(
      'div',
      { className: 'grid-3' },
      h('div', { className: 'field' }, h('label', {}, 'Thứ'), daySelect),
      h('div', { className: 'field' }, h('label', {}, 'Bắt đầu'), startInput),
      h('div', { className: 'field' }, h('label', {}, 'Kết thúc'), endInput)
    ),
    h('div', { className: 'field' }, h('label', {}, 'Cơ sở HUTECH'), campusSelect),
    h(
      'div',
      { style: 'display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;' },
      h('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Thêm buổi học'),
      h('a', { href: '#/schedule', className: 'btn btn-secondary btn-sm' }, 'Nhập CSV / JSON')
    )
  );

  const safeTab = ['info', 'places', 'schedule'].includes(activeTab) ? activeTab : 'info';

  const tabBar = h(
    'div',
    { className: 'pill-strip', style: 'margin-bottom:18px;' },
    ...[
      { id: 'info', label: 'Thông tin cá nhân' },
      { id: 'places', label: 'Điều chỉnh nơi ở' },
      { id: 'schedule', label: 'Lịch học cá nhân' }
    ].map((t) =>
      h(
        'a',
        {
          href: `#/profile?tab=${t.id}`,
          className: `pill-btn${safeTab === t.id ? ' active' : ''}`
        },
        t.label
      )
    )
  );

  const infoPanel = h(
    'div',
    { className: 'card', style: 'padding:20px;' },
    h('h2', { className: 'min-section-title', style: 'font-size:1.1rem;margin-bottom:14px;' }, 'Thông tin cá nhân'),
    profileForm
  );

  const placesPanel = h(
    'div',
    { className: 'card', style: 'padding:20px;' },
    h('h2', { className: 'min-section-title', style: 'font-size:1.1rem;margin-bottom:14px;' }, 'Điều chỉnh nơi ở'),
    placeForm,
    h('div', { style: 'margin-top:14px;' }, placesListMount)
  );

  const schedPanel = h(
    'div',
    { className: 'card', style: 'padding:20px;' },
    h('h2', { className: 'min-section-title', style: 'font-size:1.1rem;margin-bottom:14px;' }, 'Lịch học cá nhân'),
    quickSchedForm,
    h('div', { style: 'margin-top:14px;' }, schedListMount)
  );

  const activePanel = safeTab === 'places' ? placesPanel : safeTab === 'schedule' ? schedPanel : infoPanel;

  mount(
    root,
    h(
      'section',
      { className: 'page-section' },
      h(
        'div',
        { className: 'mob-dash-top' },
        h('h1', { className: 'mob-greeting-title' }, 'Hồ sơ cá nhân'),
        h('span', { className: 'mob-tag mob-tag-room' }, profile?.role === 'admin' ? 'Admin' : 'Sinh viên')
      ),
      tabBar,
      safeTab === 'schedule' ? calendar.element : null,
      activePanel
    )
  );

  if (safeTab === 'places') {
    pickerCtrl = renderPlacePickerMap(pickerMapEl, pickedLat, pickedLng, campuses, (lat, lng) => {
      locationPicker.select(lat, lng, undefined, true);
    });
    appState.activeLeafletMap = pickerCtrl?.map || null;
    await renderPlacesList();
  } else if (safeTab === 'schedule') {
    await renderSchedList();
  }
}

/* ==========================================================================
   Hash Router
   ========================================================================== */
async function renderRoute() {
  destroyActiveMap();
  const root = document.getElementById('app-root');
  if (!root) return;

  const rawHash = (window.location.hash || '#/').replace(/^#\/?/, '');
  const [routeKey, queryStr] = rawHash.split('?');
  const params = new URLSearchParams(queryStr || '');
  const navKey = routeKey || 'landing';
  updateActiveNav(navKey);

  try {
    if (navKey !== 'landing') {
      const session = await busMateApi.getSession();
      if (!session && routeKey !== 'auth') {
        root.replaceChildren();
        location.replace('#/auth');
        return;
      }
      if (session && routeKey === 'auth') {
        location.replace('#/dashboard');
        return;
      }
    }
    switch (routeKey) {
      case '':
      case 'landing':
        await renderLandingView(root);
        updateActiveNav('landing');
        break;
      case 'auth':
        await renderAuthView(root);
        break;
      case 'dashboard':
        await renderDashboardView(root, params.get('date'));
        break;
      case 'schedule':
        await renderScheduleView(root);
        break;
      case 'places':
        await renderProfileView(root, 'places');
        break;
      case 'settings':
        await renderProfileView(root, 'info');
        break;
      case 'profile':
        await renderProfileView(root, params.get('tab') || 'info');
        break;
      case 'map':
        await renderMapView(root);
        break;
      case 'favorites':
        await renderFavoritesView(root);
        break;
      default:
        window.location.hash = '#/';
        break;
    }
  } catch (err) {
    console.error('[renderRoute error]', err);
    root.innerHTML = '';
    root.appendChild(
      h(
        'div',
        { className: 'container', style: 'padding: 2.5rem 0;' },
        h(
          'div',
          { className: 'card alert alert-warning' },
          h('h2', { style: 'margin-top:0;font-size:1.25rem;' }, 'Chưa thể tải dữ liệu trang'),
          h('p', {}, err?.message || 'Đã xảy ra lỗi kết nối khi tải trang.'),
          h('div', { style: 'margin-top:1rem;display:flex;gap:0.75rem;' },
            h('a', { href: '#/', className: 'btn btn-primary btn-sm' }, 'Về trang chủ'),
            h('a', { href: '#/auth', className: 'btn btn-secondary btn-sm' }, 'Đăng nhập tài khoản')
          )
        )
      )
    );
  }
}

function isUserEditingForm() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

async function pollRealtimeSync() {
  if (document.visibilityState === 'hidden') return;
  try {
    const res = await busMateApi.getSyncState();
    if (activeUserId && (!res.authenticated || (res.user_id && res.user_id !== activeUserId))) {
      resetToLogin();
      return;
    }
    const livePill = document.getElementById('payd-live-status');
    const liveLbl = document.getElementById('payd-live-label');
    if (livePill && liveLbl) {
      livePill.classList.remove('is-demo');
      livePill.title = `Realtime AJAX đang hoạt động • Cập nhật lúc ${res.server_time}`;
      livePill.classList.add('sync-pulse');
      setTimeout(() => livePill.classList.remove('sync-pulse'), 450);
    }

    if (!res.fingerprint) return;

    if (appState.lastSyncFingerprint === null) {
      appState.lastSyncFingerprint = res.fingerprint;
      return;
    }

    if (res.fingerprint !== appState.lastSyncFingerprint) {
      appState.lastSyncFingerprint = res.fingerprint;
      if (isUserEditingForm()) {
        appState.syncPending = true;
        return;
      }
      await applyRealtimeRefresh();
    }
  } catch {
    // Silent retry on next interval so transient network blips never disrupt UI
  }
}

async function applyRealtimeRefresh() {
  appState.syncPending = false;
  const rawHash = (window.location.hash || '#/').replace(/^#\/?/, '');
  const routeKey = rawHash.split('?')[0] || '';
  // Avoid resetting auth form mid-login
  if (routeKey === 'auth') return;
  await updateHeaderAuthButton();
  await renderRoute();
  showToast('Dữ liệu vừa được đồng bộ realtime.');
}

function startRealtimeAjaxSync() {
  if (appState.syncTimerId) clearInterval(appState.syncTimerId);
  // Poll lightweight AJAX sync_state every 4 seconds
  appState.syncTimerId = setInterval(pollRealtimeSync, 4000);

  // Sync immediately when returning to the tab
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pollRealtimeSync();
    }
  });

  // If a sync arrived while user was typing, apply it right after they finish editing
  document.addEventListener('focusout', () => {
    if (appState.syncPending && !isUserEditingForm()) {
      setTimeout(() => {
        if (appState.syncPending && !isUserEditingForm()) {
          applyRealtimeRefresh();
        }
      }, 250);
    }
  });

  // Cross-tab instant sync in Demo/localStorage mode
  window.addEventListener('storage', async (evt) => {
    if (evt.key === logoutEvent && evt.newValue && activeUserId === JSON.parse(evt.newValue).user) {
      if (busMateApi.isDemoMode()) endLocalSession();
      else if (APP_CONFIG.BACKEND_MODE === 'supabase') await busMateApi.signOut();
      resetToLogin();
      return;
    }
    if (evt.key && evt.key.includes('hutech_busmate')) {
      pollRealtimeSync();
    }
  });

  // Seed initial fingerprint
  pollRealtimeSync();
}

async function bootstrap() {
  try { clearLegacySession(); } catch { /* Never load the shared legacy account. */ }
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  initTheme();
  hydrateBrandName();
  renderDemoBanner();
  await updateHeaderAuthButton();

  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(curr === 'dark' ? 'light' : 'dark');
  });

  // Profile dropdown toggle + outside click close + quick logout
  const profileBtn = document.getElementById('header-auth-link');
  const profileMenu = document.getElementById('mob-profile-menu');
  const closeProfileMenu = () => {
    profileMenu?.classList.add('hidden');
    profileBtn?.setAttribute('aria-expanded', 'false');
  };

  profileBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (profileBtn.dataset.signedIn !== '1') {
      window.location.hash = '#/auth';
      return;
    }
    const isHidden = profileMenu?.classList.toggle('hidden');
    profileBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  profileMenu?.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', closeProfileMenu);
  });

  document.getElementById('mob-dd-logout')?.addEventListener('click', async () => {
    closeProfileMenu();
    await logout();
  });

  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('mob-profile-wrap');
    if (wrap && !wrap.contains(e.target)) {
      closeProfileMenu();
    }
  });

  window.addEventListener('hashchange', async () => {
    await renderRoute();
    await updateHeaderAuthButton();
    // Refresh baseline fingerprint after navigation so own mutations don't double-toast
    try {
      const s = await busMateApi.getSyncState();
      if (s?.fingerprint) appState.lastSyncFingerprint = s.fingerprint;
    } catch {}
  });

  await renderRoute();
  startRealtimeAjaxSync();
}

bootstrap();

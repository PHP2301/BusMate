import { APP_CONFIG } from '../config.js';
import { busMateApi, DEMO_SCENARIOS } from './api.js';
import { HUTECH_BOOKMARKLET_HREF } from './bookmarklet.js';
import { parseAndValidateTimetableFile } from './importer.js';
import { renderPlacePickerMap, renderRouteMap } from './map.js';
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
  favoriteRouteIds: new Set()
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
    iconEl.textContent = safeTheme === 'dark' ? '☀' : '☾';
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
  } else {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(prefersDark ? 'dark' : 'light');
  }
}

function hydrateBrandName() {
  document.title = APP_CONFIG.APP_NAME;
  document.querySelectorAll('[data-app-name]').forEach((el) => {
    el.textContent = APP_CONFIG.APP_NAME;
  });
}

function renderDemoBanner() {
  const banner = document.getElementById('demo-banner');
  if (!banner) return;
  if (!busMateApi.isDemoMode()) {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');
  mount(
    banner,
    h('span', { className: 'demo-pill' }, 'Chế độ Demo'),
    h(
      'span',
      {},
      'Chưa phát hiện khóa Supabase thật — đang chạy bằng dữ liệu mẫu cục bộ & fixtures từ hợp đồng API v1.'
    )
  );
}

async function updateHeaderAuthButton() {
  const link = document.getElementById('header-auth-link');
  if (!link) return;
  const session = await busMateApi.getSession();
  if (session) {
    link.textContent = busMateApi.isDemoMode() ? 'Tài khoản Demo' : 'Cài đặt';
    link.setAttribute('href', '#/settings');
    link.className = 'btn btn-sm btn-secondary';
  } else {
    link.textContent = 'Đăng nhập';
    link.setAttribute('href', '#/auth');
    link.className = 'btn btn-sm btn-primary';
  }
}

function updateActiveNav(routeKey) {
  document.querySelectorAll('.nav-link, .mobile-nav-item').forEach((link) => {
    link.classList.toggle('active', link.dataset.route === routeKey);
  });
}

function createHeroTransitSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 440 210');
  svg.setAttribute('class', 'transit-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Minh họa tuyến xe buýt chạy qua các cơ sở HUTECH');

  const mk = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  };

  for (let x = 40; x <= 400; x += 60) {
    svg.appendChild(mk('line', { x1: x, y1: 12, x2: x, y2: 198, stroke: 'var(--border)', 'stroke-width': 1, opacity: 0.45 }));
  }
  for (let y = 30; y <= 180; y += 50) {
    svg.appendChild(mk('line', { x1: 16, y1: y, x2: 424, y2: y, stroke: 'var(--border)', 'stroke-width': 1, opacity: 0.45 }));
  }

  const routeD = 'M 36 168 C 110 168, 128 84, 212 84 C 296 84, 314 146, 404 54';
  svg.appendChild(mk('path', { d: routeD, fill: 'none', stroke: 'var(--brand-soft)', 'stroke-width': 12, 'stroke-linecap': 'round' }));
  svg.appendChild(mk('path', { d: routeD, fill: 'none', stroke: 'var(--brand)', 'stroke-width': 4, 'stroke-linecap': 'round', class: 'route-path-glow' }));

  const stops = [
    { x: 36, y: 168, label: 'Nhà trọ', color: 'var(--brand)' },
    { x: 146, y: 108, label: '475A ĐBP', color: 'var(--transit)' },
    { x: 242, y: 92, label: 'Ung Văn Khiêm', color: 'var(--transit)' },
    { x: 404, y: 54, label: 'KCNC Khu E', color: 'var(--amber)' }
  ];

  stops.forEach((s) => {
    svg.appendChild(mk('circle', { cx: s.x, cy: s.y, r: 9, fill: s.color, opacity: 0.22, class: 'stop-pulse' }));
    svg.appendChild(mk('circle', { cx: s.x, cy: s.y, r: 6, fill: s.color, stroke: '#ffffff', 'stroke-width': 2 }));
    const txt = mk('text', {
      x: s.x,
      y: s.y + 22,
      'text-anchor': s.x < 60 ? 'start' : s.x > 360 ? 'end' : 'middle',
      fill: 'var(--text-secondary)',
      'font-size': '11',
      'font-weight': '600',
      'font-family': 'Be Vietnam Pro, sans-serif'
    });
    txt.textContent = s.label;
    svg.appendChild(txt);
  });

  const busGroup = mk('g', { class: 'bus-mover' });
  busGroup.appendChild(mk('rect', { x: -15, y: -10, width: 30, height: 18, rx: 5, fill: 'var(--brand)', stroke: '#ffffff', 'stroke-width': 2 }));
  busGroup.appendChild(mk('rect', { x: -10, y: -6, width: 12, height: 6, rx: 1.5, fill: '#ffffff', opacity: 0.9 }));
  busGroup.appendChild(mk('circle', { cx: -7, cy: 8, r: 2.5, fill: 'var(--text)' }));
  busGroup.appendChild(mk('circle', { cx: 8, cy: 8, r: 2.5, fill: 'var(--text)' }));
  svg.appendChild(busGroup);

  return svg;
}

/* ==========================================================================
   VIEW 1: Landing Page (#/)
   ========================================================================== */
async function renderLandingView(root) {
  const campuses = await busMateApi.getCampuses();

  const hero = h(
    'section',
    { className: 'hero-section' },
    h(
      'div',
      { className: 'container hero-grid' },
      h(
        'div',
        {},
        h('span', { className: 'hero-eyebrow' }, 'NextGen Minds • Website tra cứu xe buýt cho sinh viên HUTECH'),
        h(
          'h1',
          { className: 'hero-title' },
          'Chọn tuyến buýt chuẩn giờ cho ',
          h('span', { className: 'hero-accent' }, 'mọi buổi học liên cơ sở')
        ),
        h(
          'p',
          { className: 'hero-lead' },
          `${APP_CONFIG.APP_NAME} đọc thời khóa biểu (nhập tay hoặc import CSV/JSON), tự động tính thời gian đi bộ, chờ xe, ngồi trên xe và thời gian đệm 5–20 phút để gợi ý giờ xuất phát muộn nhất ngay trên trình duyệt máy tính và điện thoại.`
        ),
        h(
          'div',
          { className: 'hero-cta' },
          h('a', { href: '#/dashboard', className: 'btn btn-primary' }, 'Xem đề xuất hôm nay'),
          h('a', { href: '#/schedule', className: 'btn btn-secondary' }, 'Nhập thời khóa biểu CSV/JSON')
        )
      ),
      h(
        'div',
        { className: 'transit-stage' },
        h(
          'div',
          { className: 'transit-stage-header' },
          h('span', { className: 'route-placard' }, 'MAU-01'),
          h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu')
        ),
        createHeroTransitSvg(),
        h(
          'div',
          { className: 'stage-preview-footer' },
          h('span', {}, 'Xuất phát muộn nhất: ', h('strong', { className: 'mono' }, '07:25')),
          h('span', { className: 'badge badge-transit' }, '65 phút • Đệm 10 phút')
        )
      )
    )
  );

  const features = h(
    'section',
    { className: 'page-section' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'section-header reveal' },
        h(
          'div',
          {},
          h('h2', { className: 'section-title' }, 'Tối ưu cho nhịp di chuyển thực tế của sinh viên'),
          h('p', { className: 'section-subtitle' }, 'Dùng chung một website trên máy tính và điện thoại cho đủ 5 cơ sở HUTECH.')
        )
      ),
      h(
        'div',
        { className: 'grid-3' },
        h(
          'article',
          { className: 'card card-interactive reveal' },
          h('span', { className: 'badge badge-brand' }, 'Import CSV / JSON'),
          h('h3', {}, 'Xem trước & báo lỗi từng dòng'),
          h('p', { className: 'section-subtitle' }, 'Hỗ trợ tiếng Việt UTF-8 BOM, tên môn có dấu phẩy, tự lọc bản ghi trùng lặp và liên kết thẳng tới tuyến đề xuất ngày vừa nhập.')
        ),
        h(
          'article',
          { className: 'card card-interactive reveal' },
          h('span', { className: 'badge badge-transit' }, 'Thống kê theo tuần'),
          h('h3', {}, 'Ước tính thời gian tiết kiệm'),
          h('p', { className: 'section-subtitle' }, 'So sánh tuyến tốt nhất với tuyến dự phòng nhanh nhất cho từng buổi học và tổng hợp toàn tuần minh bạch.')
        ),
        h(
          'article',
          { className: 'card card-interactive reveal' },
          h('span', { className: 'badge badge-sample' }, 'Minh bạch dữ liệu mẫu'),
          h('h3', {}, 'Bản đồ OpenStreetMap miễn phí'),
          h('p', { className: 'section-subtitle' }, 'Hiển thị trạm lên/xuống và vẽ dần lộ trình bằng Leaflet + OSM; mọi tọa độ chưa xác minh đều gắn nhãn Dữ liệu mẫu.')
        )
      )
    )
  );

  const campusSection = h(
    'section',
    { className: 'page-section' },
    h(
      'div',
      { className: 'container' },
      h(
        'div',
        { className: 'section-header reveal' },
        h(
          'div',
          {},
          h('h2', { className: 'section-title' }, '5 cơ sở đào tạo HUTECH'),
          h('p', { className: 'section-subtitle' }, 'Tọa độ hiện đang ở trạng thái dữ liệu mẫu (is_verified = false) để phục vụ phát triển và kiểm thử.')
        )
      ),
      h(
        'div',
        { className: 'grid-2' },
        ...campuses.map((c) =>
          h(
            'div',
            { className: 'card reveal' },
            h(
              'div',
              { className: 'option-header' },
              h('strong', {}, c.name),
              h('span', { className: 'badge badge-brand mono' }, c.code)
            ),
            h('p', { className: 'section-subtitle' }, c.address),
            c.is_verified === false
              ? h('div', { style: 'margin-top:8px;' }, h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu • Tọa độ ước lượng'))
              : null
          )
        )
      )
    )
  );

  const footer = h(
    'footer',
    { className: 'site-footer' },
    h(
      'div',
      { className: 'container' },
      h('span', {}, `${APP_CONFIG.APP_NAME} — NextGen Minds (Nhóm 1) • Website Responsive • Hợp đồng API ${APP_CONFIG.API_CONTRACT_VERSION}`)
    )
  );

  mount(root, hero, features, campusSection, footer);
  observeReveals(root);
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
    h('input', { id: 'auth-fullname', type: 'text', placeholder: 'Nguyễn Văn A' })
  );
  const emailInput = h('input', { id: 'auth-email', type: 'email', required: true, placeholder: 'mssv@hutech.edu.vn' });
  const passwordInput = h('input', { id: 'auth-password', type: 'password', required: true, minlength: '6', placeholder: 'Tối thiểu 6 ký tự' });
  const submitBtn = h('button', { type: 'submit', className: 'btn btn-primary' }, 'Đăng nhập');
  const toggleBtn = h('button', { type: 'button', className: 'btn btn-ghost btn-sm' }, 'Chưa có tài khoản? Đăng ký');

  toggleBtn.addEventListener('click', () => {
    mode = mode === 'login' ? 'signup' : 'login';
    nameFieldWrap.classList.toggle('hidden', mode === 'login');
    submitBtn.textContent = mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản';
    toggleBtn.textContent = mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập';
  });

  const form = h(
    'form',
    {
      className: 'form-grid',
      onsubmit: async (evt) => {
        evt.preventDefault();
        statusBox.className = 'hidden';
        submitBtn.disabled = true;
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
              mode = 'login';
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
        }
      }
    },
    nameFieldWrap,
    h('div', { className: 'field' }, h('label', { for: 'auth-email' }, 'Email'), emailInput),
    h('div', { className: 'field' }, h('label', { for: 'auth-password' }, 'Mật khẩu'), passwordInput),
    statusBox,
    submitBtn
  );

  const demoQuickBtn = busMateApi.isDemoMode()
    ? h(
        'button',
        {
          type: 'button',
          className: 'btn btn-transit',
          onclick: async () => {
            await busMateApi.signIn('sinhvien.demo@hutech.edu.vn', 'demo1234');
            await updateHeaderAuthButton();
            showToast('Đã vào Chế độ Demo bằng tài khoản mẫu.');
            window.location.hash = '#/dashboard';
          }
        },
        'Vào ngay bằng Chế độ Demo'
      )
    : null;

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
          h('h1', { className: 'section-title' }, `Tài khoản ${APP_CONFIG.APP_NAME}`),
          busMateApi.isDemoMode()
            ? h('div', { className: 'alert alert-warning' }, 'Đang ở Chế độ Demo cục bộ. Khi điền khóa thật trong web/.env (và chạy generate-config.mjs), hệ thống sẽ tự kết nối Supabase Auth.')
            : h('p', { className: 'section-subtitle' }, 'Đăng nhập tài khoản Supabase để đồng bộ thời khóa biểu giữa máy tính và điện thoại.'),
          form,
          demoQuickBtn,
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

function buildSessionCard(session) {
  const lateMsg = describeLateRisk(session);
  const best = session.best_option;
  const saving = computeSessionSaving(session);
  const isFav = best?.route_id && appState.favoriteRouteIds.has(best.route_id);

  const openMap = (opt) => {
    appState.activeMapContext = { session, option: opt };
    window.location.hash = '#/map';
  };

  const cardChildren = [
    h(
      'div',
      { className: 'session-top' },
      h(
        'div',
        {},
        h('h3', { className: 'session-subject' }, session.subject_name),
        h(
          'div',
          { className: 'session-meta' },
          `${formatTimeHHMM(session.start_time)} – ${formatTimeHHMM(session.end_time)}`,
          session.room ? ` • Phòng ${session.room}` : '',
          ` • ${session.destination_campus?.name || ''}`
        ),
        session.origin
          ? h(
              'div',
              { className: 'field-hint' },
              `Xuất phát từ: ${session.origin.label} (${session.origin.type === 'home' ? 'Nhà mặc định' : 'Cơ sở buổi trước'})`
            )
          : null
      ),
      session.latest_departure_time
        ? h(
            'div',
            { className: 'departure-box' },
            h('span', { className: 'departure-label' }, 'Nên xuất phát muộn nhất'),
            h('span', { className: 'departure-time mono' }, formatTimeHHMM(session.latest_departure_time))
          )
        : null
    )
  ];

  if (lateMsg) {
    cardChildren.push(
      h(
        'div',
        { className: 'alert alert-danger', role: 'alert' },
        h('strong', {}, 'Lưu ý: '),
        h('span', {}, lateMsg)
      )
    );
  }

  if (best && best.mode === 'walk_only') {
    cardChildren.push(
      h(
        'div',
        { className: 'option-panel' },
        h(
          'div',
          { className: 'option-header' },
          h('span', { className: 'badge badge-transit' }, 'Cùng cơ sở • Chỉ cần đi bộ'),
          best.is_sample_data ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu') : null
        ),
        h(
          'p',
          { className: 'section-subtitle', style: 'margin:0;' },
          `Không cần bắt xe buýt. Ước tính di chuyển bộ giữa hai phòng học khoảng ${best.total_minutes} phút.`
        ),
        h('div', {}, h('span', { className: 'saving-pill muted' }, `Tiết kiệm so với dự phòng: ${saving.label}`))
      )
    );
  } else if (best && best.mode === 'bus') {
    const favBtn = h(
      'button',
      {
        type: 'button',
        className: isFav ? 'btn btn-sm btn-transit' : 'btn btn-sm btn-secondary',
        onclick: async () => {
          const added = await busMateApi.toggleFavorite(best.route_id);
          if (added) {
            appState.favoriteRouteIds.add(best.route_id);
            favBtn.textContent = '★ Đã lưu yêu thích';
            favBtn.className = 'btn btn-sm btn-transit';
            showToast(`Đã lưu tuyến ${best.route_code} vào mục Yêu thích.`);
          } else {
            appState.favoriteRouteIds.delete(best.route_id);
            favBtn.textContent = '☆ Lưu yêu thích';
            favBtn.className = 'btn btn-sm btn-secondary';
            showToast(`Đã bỏ lưu tuyến ${best.route_code}.`);
          }
        }
      },
      isFav ? '★ Đã lưu yêu thích' : '☆ Lưu yêu thích'
    );

    cardChildren.push(
      h(
        'div',
        { className: 'option-panel' },
        h(
          'div',
          { className: 'option-header' },
          h(
            'div',
            { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' },
            h('span', { className: 'badge badge-brand' }, 'Phương án tốt nhất'),
            h('span', { className: 'route-placard' }, best.route_code || ''),
            h('strong', { className: 'mono' }, `${best.total_minutes} phút`)
          ),
          saving.isSampleData || best.is_sample_data
            ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu')
            : null
        ),
        h('div', { style: 'font-weight:600;font-size:0.92rem;' }, best.route_name || ''),
        h(
          'div',
          {},
          h(
            'span',
            { className: saving.comparable ? 'saving-pill' : 'saving-pill muted' },
            saving.comparable ? `⏱ ${saving.label}` : `So sánh dự phòng: ${saving.label}`
          )
        ),
        h(
          'div',
          { className: 'field-hint' },
          `Lên trạm: ${best.board_stop?.name || ''} (${best.board_stop?.distance_meters ?? 0} m) → Xuống trạm: ${best.alight_stop?.name || ''} (${best.alight_stop?.distance_meters ?? 0} m)`
        ),
        buildOptionBreakdown(best),
        best.source_note ? h('div', { className: 'field-hint' }, best.source_note) : null,
        h(
          'div',
          { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;' },
          h('button', { type: 'button', className: 'btn btn-sm btn-primary', onclick: () => openMap(best) }, 'Xem lộ trình trên bản đồ'),
          favBtn
        )
      )
    );

    if (Array.isArray(session.backup_options) && session.backup_options.length > 0) {
      cardChildren.push(
        h(
          'div',
          { className: 'backup-list' },
          h('strong', { style: 'font-size:0.86rem;color:var(--text-secondary);' }, `Phương án dự phòng (${session.backup_options.length})`),
          ...session.backup_options.map((alt) =>
            h(
              'div',
              { className: 'backup-item' },
              h(
                'div',
                {},
                h(
                  'div',
                  { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' },
                  h('span', { className: 'route-placard' }, alt.route_code || ''),
                  h('strong', { className: 'mono' }, `${alt.total_minutes} phút`),
                  alt.is_sample_data ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu') : null
                ),
                h(
                  'div',
                  { className: 'field-hint', style: 'margin-top:4px;' },
                  `${alt.board_stop?.name || ''} → ${alt.alight_stop?.name || ''} (Đi bộ ${alt.total_walk_minutes} phút • Chờ ${alt.wait_minutes} phút)`
                )
              ),
              h('button', { type: 'button', className: 'btn btn-sm btn-secondary', onclick: () => openMap(alt) }, 'Xem bản đồ')
            )
          )
        )
      );
    }
  } else {
    const empty = describeEmptyReason(session.reason);
    cardChildren.push(
      h(
        'div',
        { className: 'alert alert-warning' },
        h(
          'div',
          {},
          h('strong', {}, empty.title),
          h('div', { style: 'margin-top:4px;' }, empty.message),
          h('div', { style: 'margin-top:6px;' }, h('span', { className: 'saving-pill muted' }, 'Tiết kiệm thời gian: Chưa đủ dữ liệu')),
          h('div', { style: 'margin-top:10px;' }, h('a', { href: empty.actionHref, className: 'btn btn-sm btn-secondary' }, empty.actionLabel))
        )
      )
    );
  }

  return h('article', { className: 'card session-card reveal' }, ...cardChildren);
}

async function renderDashboardView(root) {
  const statsMount = h('div', {});
  const resultsMount = h(
    'div',
    { className: 'form-grid' },
    h('div', { className: 'skeleton skeleton-card' }),
    h('div', { className: 'skeleton skeleton-card' })
  );

  const metaSubtitle = h('p', { className: 'section-subtitle' }, 'Đang tải tuyến xe buýt đề xuất...');

  const loadRecommendations = async () => {
    mount(
      resultsMount,
      h('div', { className: 'skeleton skeleton-card' }),
      h('div', { className: 'skeleton skeleton-card' })
    );
    try {
      const [favs, data, weeklyPayloads] = await Promise.all([
        busMateApi.getFavorites(),
        busMateApi.recommendRoutes(appState.selectedDay, null, appState.selectedDemoScenario),
        busMateApi.getWeeklyRecommendations(appState.selectedDemoScenario)
      ]);
      appState.favoriteRouteIds = new Set(favs.map((f) => f.route_id));

      const weeklyStats = computeWeeklySavings(weeklyPayloads);
      mount(statsMount, buildWeeklySavingsCard(weeklyStats));

      metaSubtitle.textContent = `${DAY_LABELS[data.day_of_week] || ''} • Thời gian đệm áp dụng: ${data.effective_buffer_minutes} phút • Chỉ tuyến đi thẳng (v1)`;

      if (!data.sessions || data.sessions.length === 0) {
        mount(
          resultsMount,
          h(
            'div',
            { className: 'card' },
            h('strong', {}, `Không có buổi học nào vào ${DAY_LABELS[data.day_of_week] || 'ngày này'}`),
            h('p', { className: 'section-subtitle' }, 'Hãy chọn thứ khác có lịch học hoặc thêm/nhập thời khóa biểu từ CSV/JSON.'),
            h('a', { href: '#/schedule', className: 'btn btn-primary btn-sm' }, 'Mở Thời khóa biểu')
          )
        );
        return;
      }

      const firstBusSession = data.sessions.find((s) => s.best_option && s.best_option.mode === 'bus');
      if (firstBusSession) {
        appState.activeMapContext = { session: firstBusSession, option: firstBusSession.best_option };
      }

      mount(resultsMount, ...data.sessions.map(buildSessionCard));
      observeReveals(resultsMount);
    } catch (err) {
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

  let demoScenarioBar = null;
  if (busMateApi.isDemoMode()) {
    demoScenarioBar = h(
      'div',
      { className: 'card', style: 'margin-bottom:16px;padding:14px;' },
      h('div', { style: 'font-size:0.82rem;font-weight:700;margin-bottom:8px;color:var(--text-secondary);' }, 'Nguồn dữ liệu Chế độ Demo:'),
      h(
        'div',
        { className: 'pill-strip', style: 'margin-bottom:0;' },
        ...DEMO_SCENARIOS.map((sc) =>
          h(
            'button',
            {
              type: 'button',
              className: `pill-btn${appState.selectedDemoScenario === sc.id ? ' active' : ''}`,
              onclick: (e) => {
                appState.selectedDemoScenario = sc.id;
                e.currentTarget.parentElement.querySelectorAll('.pill-btn').forEach((b) => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
                loadRecommendations();
              }
            },
            sc.label
          )
        )
      )
    );
  }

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
          h('div', {}, h('h1', { className: 'section-title' }, 'Đề xuất tuyến theo ngày'), metaSubtitle),
          h('a', { href: '#/settings', className: 'btn btn-sm btn-secondary' }, 'Chỉnh thời gian đệm')
        ),
        dayStrip,
        demoScenarioBar,
        statsMount,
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
    if (!items.length) {
      mount(listWrap, h('div', { className: 'card' }, 'Chưa có buổi học nào. Hãy thêm buổi học hoặc dùng nút "Nhập thời khóa biểu".'));
      return;
    }
    mount(
      listWrap,
      ...items.map((item) =>
        h(
          'div',
          { className: 'card' },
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
      className: 'btn btn-transit btn-sm',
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
            h('h1', { className: 'section-title' }, 'Thời khóa biểu'),
            h('p', { className: 'section-subtitle' }, 'Nhập từng buổi học hoặc tải lên hàng loạt bằng CSV/JSON.')
          ),
          openImportBtn
        ),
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
          ctx.option?.is_sample_data
            ? h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu • Cần đối chiếu nguồn chính thức')
            : null
        ),
        h(
          'div',
          { className: 'session-meta' },
          `${ctx.session.origin?.label || ''} → ${ctx.option?.board_stop?.name || ''} → ${ctx.option?.alight_stop?.name || ''} → ${ctx.session.destination_campus?.name || ''}`
        ),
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
            h('p', { className: 'section-subtitle' }, 'Leaflet + OpenStreetMap • Hiệu ứng vẽ dần lộ trình tôn trọng prefers-reduced-motion.')
          ),
          h('a', { href: '#/dashboard', className: 'btn btn-sm btn-secondary' }, '← Quay lại đề xuất')
        ),
        infoCard,
        mapEl
      )
    )
  );

  appState.activeLeafletMap = renderRouteMap(mapEl, ctx?.session, ctx?.option);
}

/* ==========================================================================
   VIEW 7: Favorite Routes (#/favorites)
   ========================================================================== */
async function renderFavoritesView(root) {
  const listWrap = h('div', { className: 'grid-2' });

  const renderLists = async () => {
    const [favorites, allRoutes] = await Promise.all([
      busMateApi.getFavorites(),
      busMateApi.getBusRoutes()
    ]);
    const favIds = new Set(favorites.map((f) => f.route_id));
    appState.favoriteRouteIds = favIds;

    mount(
      listWrap,
      ...allRoutes.map((route) => {
        const saved = favIds.has(route.id);
        return h(
          'article',
          { className: 'card card-interactive' },
          h(
            'div',
            { className: 'option-header' },
            h('span', { className: 'route-placard' }, route.route_code),
            h('span', { className: 'badge badge-sample' }, 'Dữ liệu mẫu')
          ),
          h('h3', { style: 'margin:10px 0 4px;font-size:1rem;' }, route.name),
          h(
            'div',
            { className: 'session-meta mono' },
            `Hoạt động: ${formatTimeHHMM(route.first_trip_time)} – ${formatTimeHHMM(route.last_trip_time)} • Giãn cách ${route.headway_minutes} phút`
          ),
          h('p', { className: 'field-hint', style: 'margin:8px 0 12px;' }, route.source_note),
          h(
            'button',
            {
              type: 'button',
              className: saved ? 'btn btn-sm btn-transit' : 'btn btn-sm btn-secondary',
              onclick: async () => {
                await busMateApi.toggleFavorite(route.id);
                showToast(saved ? `Đã bỏ lưu ${route.route_code}.` : `Đã lưu yêu thích ${route.route_code}.`);
                await renderLists();
              }
            },
            saved ? '★ Đang yêu thích (Bỏ lưu)' : '☆ Lưu tuyến yêu thích'
          )
        );
      })
    );
  };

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
            h('h1', { className: 'section-title' }, 'Tuyến xe buýt mẫu & Yêu thích'),
            h('p', { className: 'section-subtitle' }, 'Đánh dấu các tuyến thường đi để theo dõi nhanh.')
          )
        ),
        listWrap
      )
    )
  );

  await renderLists();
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
          onclick: async () => {
            await busMateApi.signOut();
            await updateHeaderAuthButton();
            showToast('Đã đăng xuất.');
            window.location.hash = '#/auth';
          }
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

/* ==========================================================================
   Hash Router
   ========================================================================== */
async function renderRoute() {
  destroyActiveMap();
  const root = document.getElementById('app-root');
  if (!root) return;

  const rawHash = (window.location.hash || '#/').replace(/^#\/?/, '');
  const routeKey = rawHash.split('?')[0] || '';
  updateActiveNav(routeKey || 'landing');

  try {
    switch (routeKey) {
      case '':
        await renderLandingView(root);
        break;
      case 'auth':
        await renderAuthView(root);
        break;
      case 'dashboard':
        await renderDashboardView(root);
        break;
      case 'schedule':
        await renderScheduleView(root);
        break;
      case 'places':
        await renderPlacesView(root);
        break;
      case 'map':
        await renderMapView(root);
        break;
      case 'favorites':
        await renderFavoritesView(root);
        break;
      case 'settings':
        await renderSettingsView(root);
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

async function bootstrap() {
  initTheme();
  hydrateBrandName();
  renderDemoBanner();
  await updateHeaderAuthButton();

  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(curr === 'dark' ? 'light' : 'dark');
  });

  window.addEventListener('hashchange', renderRoute);
  await renderRoute();
}

bootstrap();

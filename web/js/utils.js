import { APP_CONFIG } from '../config.js';

export const DAY_LABELS = Object.freeze({
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
  7: 'Chủ nhật'
});

/**
 * Converts JavaScript Date.getDay() (0 = Sunday .. 6 = Saturday)
 * to ISO day_of_week (1 = Monday .. 7 = Sunday) per docs/api.md v1.
 */
export function getTodayIsoDay() {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Parses a PostgreSQL TIME string ("HH:mm:ss" or "HH:mm") without Date().
 * Returns total minutes since 00:00, or null if invalid.
 */
export function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string') return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Formats a PostgreSQL TIME string ("HH:mm:ss") as "HH:mm" safely.
 */
export function formatTimeHHMM(timeStr) {
  const total = parseTimeToMinutes(timeStr);
  if (total === null) return '--:--';
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Normalizes "HH:mm" input into "HH:mm:00" for PostgreSQL TIME columns.
 */
export function toPostgresTime(hhmm) {
  const total = parseTimeToMinutes(hhmm);
  if (total === null) return null;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}:00`;
}

/**
 * Clamps buffer_minutes on the client into [5, 20], defaulting to 10.
 */
export function clampBufferMinutes(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return APP_CONFIG.DEFAULT_BUFFER_MINUTES;
  return Math.min(
    APP_CONFIG.MAX_BUFFER_MINUTES,
    Math.max(APP_CONFIG.MIN_BUFFER_MINUTES, Math.round(num))
  );
}

/**
 * XSS-safe DOM helper: all text nodes use document.createTextNode / textContent.
 * NEVER injects raw HTML strings.
 */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          node.dataset[dk] = String(dv);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'checked' || key === 'disabled' || key === 'selected' || key === 'required') {
        node[key] = Boolean(val);
      } else if (key === 'value') {
        node.value = String(val);
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }

  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }
  return node;
}

/**
 * Clears an element safely and appends new children.
 */
export function mount(container, ...children) {
  container.replaceChildren(...children.flat(Infinity).filter((c) => c instanceof Node));
}

/**
 * Returns user-friendly Vietnamese copy for non-error empty recommendation reasons.
 */
export function describeEmptyReason(reason) {
  switch (reason) {
    case 'no_default_home':
      return {
        title: 'Chưa thiết lập nơi ở mặc định',
        message: 'Hãy chọn vị trí nhà trọ/nhà riêng trên bản đồ ở mục Nơi ở để hệ thống tính tuyến cho buổi học đầu tiên trong ngày.',
        actionHref: '#/places',
        actionLabel: 'Thiết lập nơi ở'
      };
    case 'outside_operating_hours':
      return {
        title: 'Ngoài khung giờ hoạt động của tuyến mẫu',
        message: 'Giờ lên xe dự kiến cho buổi học này nằm ngoài giờ chuyến đầu/cuối của các tuyến xe buýt mẫu hiện có.',
        actionHref: '#/schedule',
        actionLabel: 'Xem lại lịch học'
      };
    case 'transfer_unavailable':
      return {
        title: 'Chưa tải được dữ liệu chuyển tuyến',
        message: 'Hiện chỉ kiểm tra được tuyến thẳng. Bạn có thể thử lại hoặc tìm thêm trên Google Maps.',
        actionHref: '#/schedule',
        actionLabel: 'Về lịch học'
      };
    case 'no_boarding_stop':
      return {
        title: 'Không có trạm lên xe phù hợp gần điểm đi',
        message: 'Trong phạm vi 800 m, dữ liệu hiện có chưa có trạm nào còn chặng đi tiếp. Kiểm tra lại vị trí hoặc tra thêm tuyến trên Google Maps.',
        actionHref: '#/places',
        actionLabel: 'Kiểm tra điểm đi'
      };
    case 'no_arrival_stop':
      return {
        title: 'Chưa có trạm xuống xe phù hợp gần trường',
        message: 'Chưa tìm thấy tuyến đến trạm trong phạm vi 800 m quanh cơ sở đã chọn.',
        actionHref: '#/schedule',
        actionLabel: 'Kiểm tra cơ sở học'
      };
    case 'no_route_found':
    default:
      return {
        title: 'Chưa tìm thấy hành trình phù hợp',
        message: 'BusMate xét tuyến thẳng và hành trình đổi xe một lần, với trạm cách mỗi đầu tối đa 800 m và hai trạm đổi xe cách nhau tối đa 400 m.',
        actionHref: '#/places',
        actionLabel: 'Kiểm tra vị trí xuất phát'
      };
  }
}

/**
 * Returns late-risk warning copy obeying UX specification:
 * When required_minutes is null, never say "bạn sẽ trễ học".
 */
export function describeLateRisk(session) {
  if (!session || !session.late_risk_warning) return null;
  if (session.required_minutes === null || session.required_minutes === undefined) {
    return 'Chưa xác định được thời gian đi giữa hai cơ sở. Hãy kiểm tra thêm phương án di chuyển.';
  }
  const gap = session.gap_minutes ?? 0;
  const req = session.required_minutes;
  return `Cảnh báo thời gian chuyển cơ sở gấp: khoảng nghỉ chỉ có ${gap} phút trong khi tổng thời gian dự kiến cần ${req} phút (thiếu ${Math.max(0, req - gap)} phút).`;
}

/**
 * Displays a transient accessible toast message using textContent.
 */
export function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = h('div', { className: 'toast' }, message);
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

/**
 * Attaches IntersectionObserver to reveal elements smoothly on scroll
 * (supports .reveal, .reveal-ltr, and .reveal-text-wipe).
 */
export function observeReveals(root = document) {
  const targets = root.querySelectorAll('.reveal, .reveal-ltr');
  if (!targets.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof IntersectionObserver === 'undefined') {
    targets.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const io = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.05, rootMargin: '0px 0px -20px 0px' }
  );

  targets.forEach((el) => io.observe(el));
}

import { DAY_LABELS, formatTimeHHMM, h, mount } from './utils.js';

export function createStudyCalendar(onSelect) {
  const today = () => new Date();
  let selected = today();
  let sessions = [];
  const grid = h('div', { className: 'study-grid' });
  const agenda = h('div', { className: 'study-agenda', 'aria-live': 'polite' });
  const title = h('h2', {});
  const control = (label, text, action) => h('button', {
    type: 'button', 'aria-label': label, onclick: action
  }, text);
  const element = h('section', { className: 'card study-calendar', 'aria-label': 'Lịch học theo tháng' },
    h('div', {},
      h('div', { className: 'study-head' }, title,
        h('div', {},
          control('Tháng trước', '‹', () => changeMonth(-1)),
          control('Hôm nay', 'Hôm nay', () => select(today())),
          control('Tháng sau', '›', () => changeMonth(1))
        )
      ),
      grid,
      h('p', { className: 'study-note' }, 'Ngày có số buổi được tô màu theo lịch học lặp hằng tuần.')
    ),
    agenda
  );

  function changeMonth(step) {
    const month = selected.getMonth() + step;
    const year = selected.getFullYear();
    const last = new Date(year, month + 1, 0).getDate();
    select(new Date(year, month, Math.min(last, selected.getDate())));
  }

  function select(date, focus = false) {
    selected = date;
    onSelect?.(date);
    const year = date.getFullYear();
    const month = date.getMonth();
    const now = today();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const length = new Date(year, month + 1, 0).getDate();
    const byDay = Array.from({ length: 7 }, (_, i) =>
      sessions.filter(item => Number(item.day_of_week) === i + 1)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
    );
    title.textContent = `Tháng ${month + 1}/${year}`;
    const cells = ['T2','T3','T4','T5','T6','T7','CN'].map(label => h('span', {}, label));
    for (let i = 0; i < offset; i++) cells.push(h('span', {}));
    for (let day = 1; day <= length; day++) {
      const current = new Date(year, month, day);
      const count = byDay[(offset + day - 1) % 7].length;
      cells.push(h('button', {
        type: 'button', className: count ? 'has-class' : '',
        'aria-label': `${current.toLocaleDateString('vi-VN')}, ${count} buổi học`,
        'aria-pressed': String(day === date.getDate()),
        'aria-current': current.toDateString() === now.toDateString() ? 'date' : null,
        onclick: () => select(current, true)
      }, String(day), count ? h('small', {}, String(count)) : null));
    }
    mount(grid, cells);
    if (focus) grid.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    const weekday = date.getDay() || 7;
    const classes = byDay[weekday - 1];
    mount(agenda,
      h('h3', {}, DAY_LABELS[weekday] + ', ' + date.toLocaleDateString('vi-VN')),
      classes.length ? classes.map(item => h('article', {},
        h('strong', { className: 'mono' }, formatTimeHHMM(item.start_time) + ' – ' + formatTimeHHMM(item.end_time)),
        h('b', {}, item.subject_name),
        h('span', {}, [item.room && 'Phòng ' + item.room, item.campuses?.name].filter(Boolean).join(' • '))
      )) : h('p', {}, sessions.length ? 'Không có buổi học vào ngày này.' : 'Chưa có lịch học. Thêm buổi học hoặc nhập thời khóa biểu để xem lịch.')
    );
  }

  return { element, agenda, update(items) { sessions = items; select(selected); } };
}

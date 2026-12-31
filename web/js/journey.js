import { h } from './utils.js';

const paths = {
  home: 'M3 10L12 3L21 10M5 9V21H10V14H14V21H19V9',
  campus: 'M2 9L12 4L22 9L12 14ZM6 11V17Q12 22 18 17V11M22 9V16',
  bus: 'M5 17V6Q5 3 12 3Q19 3 19 6V17Q19 19 17 19H7Q5 19 5 17ZM5 12H19M5 7H19M8 15.5H9M15 15.5H16M7 19V21M17 19V21',
  change: 'M3 8H20L16 4M21 16H4L8 20',
  walk: 'M15 4A1.5 1.5 0 1 1 12 4A1.5 1.5 0 1 1 15 4M6 13L8 9L13 8L16 12H20M13 8L10 15L15 17L16 22M10 15L8 20L4 21'
};

export function journeyIcon(type) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({viewBox:'0 0 24 24', width:20, height:20, fill:'none',
    stroke:'currentColor', 'stroke-width':1.9, 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':true})) {
    svg.setAttribute(k, v);
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[type]);
  svg.append(path);
  return svg;
}

export function journeyStrip(session, option, campus) {
  const home = session.origin?.type !== 'previous_campus';
  const steps = [
    [home ? 'home' : 'campus', home ? 'Nơi ở' : 'Cơ sở trước', session.origin?.label, 'walk'],
    ['bus', 'Lên xe', option.board_stop?.name, 'bus']
  ];
  if (option.transfer) {
    const from = option.legs[0].alight_stop.name;
    const to = option.legs[1].board_stop.name;
    steps.push(['change', 'Đổi xe', from === to ? from : from + ' → ' + to, 'bus']);
  }
  steps.push(['bus', 'Xuống xe', option.alight_stop?.name, 'walk'], ['campus', 'Đến lớp', campus]);
  return h('ol', { className: 'journey-strip', 'aria-label': 'Các chặng đi học' },
    ...steps.map(([icon, title, name, link]) => h('li', {},
      h('span', {className:'journey-node'}, journeyIcon(icon)),
      link ? h('span', {className:'journey-link ' + link}, journeyIcon(link)) : null,
      h('strong', {}, title), h('span', {className:'journey-name', title:name}, name || '—')
    ))
  );
}

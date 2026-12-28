import { h, mount } from './utils.js';

const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('đ', 'd');

export async function findAddresses(query, signal) {
  const params = new URLSearchParams({ q: query, lat: '10.8', lon: '106.7', limit: '8' });
  const response = await fetch('https://photon.komoot.io/api/?' + params, {
    signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store'
  });
  if (!response.ok) throw new Error('Không thể tra địa chỉ.');
  const { features } = await response.json();
  return features.flatMap(({ properties: p, geometry }) => {
    const [lng, lat] = geometry?.coordinates || [];
    if (p?.countrycode?.toUpperCase() !== 'VN' || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const address = [...new Set([p.name, street, p.district, p.city, p.state].filter(Boolean))].join(', ');
    return address ? [{ address, lat, lng }] : [];
  }).slice(0, 5);
}

export function addressPicker(campuses, onPoint) {
  const input = h('input', { className: 'input', id: 'home-address', type: 'search', maxlength: 500,
    placeholder: 'Số nhà, tên đường, phường, thành phố', autocomplete: 'off' });
  const status = h('div', { className: 'field-hint', role: 'status' });
  const choices = h('div', { className: 'home-choices' });
  const button = h('button', { type: 'button', className: 'btn btn-secondary', onclick: search }, 'Tìm địa chỉ');
  let point = null;
  let request;

  function reset() {
    request?.abort();
    request = null;
    button.disabled = false;
    point = null;
    choices.replaceChildren();
    status.textContent = '';
  }

  function select(lat, lng, address = input.value.trim(), fromMap = false) {
    reset();
    input.value = address;
    point = { lat, lng, address };
    if (!fromMap) onPoint(lat, lng);
    status.textContent = fromMap ? 'Đã chọn ghim trên bản đồ.' : 'Đã chọn địa chỉ. Bạn có thể chỉnh ghim trên bản đồ trước khi lưu.';
  }

  async function search() {
    const query = input.value.trim();
    reset();
    if (query.length < 3) {
      status.textContent = 'Nhập ít nhất 3 ký tự hoặc chọn điểm trên bản đồ.';
      input.focus();
      return;
    }
    const controller = new AbortController();
    request = controller;
    button.disabled = true;
    const local = campuses.filter(c => normalize(c.name + ' ' + c.address).includes(normalize(query)))
      .map(c => ({ address: c.name + ', ' + c.address, lat: Number(c.lat), lng: Number(c.lng) }));
    const display = items => mount(choices, items.map(item => h('button', {
      type: 'button', onclick: () => select(item.lat, item.lng, item.address)
    }, item.address)));
    display(local);
    status.textContent = 'Đang tìm địa chỉ…';
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const results = await findAddresses(query, controller.signal);
      if (request !== controller) return;
      const items = [...local, ...results];
      display(items);
      status.textContent = items.length ? 'Chọn địa chỉ phù hợp rồi kiểm tra ghim.' :
        'Không tìm thấy. Thử thêm tên phường, thành phố hoặc chọn vị trí trên bản đồ.';
    } catch {
      if (request === controller) status.textContent = 'Không kết nối được dịch vụ tìm kiếm. Chọn một vị trí trên bản đồ hoặc thử lại.';
    } finally {
      clearTimeout(timer);
      if (request === controller) button.disabled = false;
    }
  }

  input.addEventListener('input', reset);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      search();
    }
  });
  const element = h('div', { className: 'field' },
    h('label', { for: input.id }, 'Địa chỉ nơi ở'),
    h('div', { className: 'home-search' }, input, button),
    h('small', { className: 'field-hint' },
      'Khi tìm kiếm, địa chỉ sẽ được gửi đến Photon. Bạn cũng có thể chọn trực tiếp trên bản đồ. ',
      h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer' }, '© OpenStreetMap')),
    status, choices
  );
  return {
    element, select,
    read() {
      if (point && point.address === input.value.trim()) return point;
      status.textContent = 'Hãy tìm và chọn địa chỉ hoặc bấm lên bản đồ để xác định nơi ở mới.';
      input.focus();
      return null;
    },
    clear() { reset(); input.value = ''; }
  };
}

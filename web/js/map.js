import { APP_CONFIG } from '../config.js';
import { h } from './utils.js';

let activeTimers = [];

function clearMapTimers() {
  for (const id of activeTimers) {
    clearTimeout(id);
  }
  activeTimers = [];
}

function createCircleMarker(L, lat, lng, color, titleText, subtitleText) {
  const marker = L.circleMarker([lat, lng], {
    radius: 8,
    color: '#ffffff',
    weight: 2.5,
    fillColor: color,
    fillOpacity: 1
  });

  const popupEl = h(
    'div',
    {},
    h('strong', {}, titleText),
    subtitleText ? h('div', { style: 'margin-top:4px;font-size:12px;' }, subtitleText) : null
  );
  marker.bindPopup(popupEl);
  return marker;
}

/**
 * Renders a route recommendation on Leaflet + OpenStreetMap with progressive
 * polyline animation (respects prefers-reduced-motion).
 */
export function renderRouteMap(containerEl, session, option) {
  clearMapTimers();
  if (typeof window.L === 'undefined') {
    containerEl.replaceChildren(
      h('div', { className: 'alert alert-warning' }, 'Không thể tải thư viện bản đồ Leaflet.')
    );
    return null;
  }

  const L = window.L;
  const map = L.map(containerEl, {
    center: APP_CONFIG.DEFAULT_MAP_CENTER,
    zoom: APP_CONFIG.DEFAULT_MAP_ZOOM
  });

  L.tileLayer(APP_CONFIG.OSM_TILE_URL, {
    attribution: APP_CONFIG.OSM_ATTRIBUTION,
    maxZoom: 19
  }).addTo(map);

  const points = [];
  const origin = session?.origin;
  const dest = session?.destination_campus;

  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    points.push([origin.lat, origin.lng]);
    createCircleMarker(
      L,
      origin.lat,
      origin.lng,
      '#0b4da2',
      origin.type === 'home' ? 'Điểm xuất phát (Nhà)' : 'Cơ sở buổi trước',
      origin.label
    ).addTo(map);
  }

  if (option?.board_stop) {
    const bs = option.board_stop;
    points.push([bs.lat, bs.lng]);
    createCircleMarker(
      L,
      bs.lat,
      bs.lng,
      '#0d8a6a',
      `Trạm lên xe (${option.route_code || ''})`,
      `${bs.name}${bs.is_verified === false ? ' • Dữ liệu mẫu' : ''}`
    ).addTo(map);
  }

  if (option?.alight_stop) {
    const as = option.alight_stop;
    points.push([as.lat, as.lng]);
    createCircleMarker(
      L,
      as.lat,
      as.lng,
      '#0d8a6a',
      `Trạm xuống xe (${option.route_code || ''})`,
      `${as.name}${as.is_verified === false ? ' • Dữ liệu mẫu' : ''}`
    ).addTo(map);
  }

  if (dest && Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
    points.push([dest.lat, dest.lng]);
    createCircleMarker(
      L,
      dest.lat,
      dest.lng,
      '#c77b06',
      dest.name,
      `${dest.address}${dest.is_verified === false ? ' • Dữ liệu mẫu' : ''}`
    ).addTo(map);
  }

  if (points.length >= 2) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      L.polyline(points, { color: '#0b4da2', weight: 4, opacity: 0.9 }).addTo(map);
    } else {
      // Progressive route drawing animation
      const animatedLine = L.polyline([points[0]], {
        color: '#0b4da2',
        weight: 4,
        opacity: 0.92
      }).addTo(map);

      const interpolated = [];
      const stepsPerSegment = 14;
      for (let i = 0; i < points.length - 1; i++) {
        const [lat1, lng1] = points[i];
        const [lat2, lng2] = points[i + 1];
        for (let s = 1; s <= stepsPerSegment; s++) {
          const t = s / stepsPerSegment;
          interpolated.push([lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t]);
        }
      }

      interpolated.forEach((pt, idx) => {
        const timer = setTimeout(() => {
          animatedLine.addLatLng(pt);
        }, idx * 24);
        activeTimers.push(timer);
      });
    }

    map.fitBounds(L.latLngBounds(points).pad(0.22));
  }

  return map;
}

/**
 * Renders an interactive OpenStreetMap picker for selecting home coordinates.
 */
export function renderPlacePickerMap(containerEl, initialLat, initialLng, campuses, onPick) {
  clearMapTimers();
  if (typeof window.L === 'undefined') {
    containerEl.replaceChildren(
      h('div', { className: 'alert alert-warning' }, 'Không thể tải bản đồ Leaflet.')
    );
    return null;
  }

  const L = window.L;
  const startLat = Number.isFinite(initialLat) ? initialLat : APP_CONFIG.DEFAULT_MAP_CENTER[0];
  const startLng = Number.isFinite(initialLng) ? initialLng : APP_CONFIG.DEFAULT_MAP_CENTER[1];

  const map = L.map(containerEl, {
    center: [startLat, startLng],
    zoom: APP_CONFIG.DEFAULT_MAP_ZOOM
  });

  L.tileLayer(APP_CONFIG.OSM_TILE_URL, {
    attribution: APP_CONFIG.OSM_ATTRIBUTION,
    maxZoom: 19
  }).addTo(map);

  // Show 5 HUTECH campuses as subtle reference points
  for (const c of campuses || []) {
    createCircleMarker(
      L,
      c.lat,
      c.lng,
      '#c77b06',
      c.name,
      `${c.code}${c.is_verified === false ? ' • Dữ liệu mẫu' : ''}`
    ).addTo(map);
  }

  let homeMarker = createCircleMarker(
    L,
    startLat,
    startLng,
    '#0b4da2',
    'Vị trí nơi ở đang chọn',
    `${startLat.toFixed(5)}, ${startLng.toFixed(5)}`
  ).addTo(map);

  map.on('click', (evt) => {
    const lat = Number(evt.latlng.lat.toFixed(6));
    const lng = Number(evt.latlng.lng.toFixed(6));
    homeMarker.setLatLng([lat, lng]);
    onPick(lat, lng);
  });

  return {
    map,
    setPoint(lat, lng) {
      homeMarker.setLatLng([lat, lng]);
      map.panTo([lat, lng]);
    }
  };
}

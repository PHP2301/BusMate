import { APP_CONFIG } from '../config.js';
import { h } from './utils.js';
import { journeyIcon } from './journey.js';

export function buildGoogleMapsTransitUrl(origin, dest) {
  if (!origin || !dest || ![origin.lat, origin.lng, dest.lat, dest.lng].every(
    value => (typeof value === 'number' || (typeof value === 'string' && value.trim())) && Number.isFinite(Number(value))
  )) {
    return null;
  }
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${dest.lat},${dest.lng}`,
    travelmode: 'transit'
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function attachBaseLayers(L, map) {
  const googleStreets = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20,
    attribution: '&copy; Google Maps'
  });
  const googleHybrid = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20,
    attribution: '&copy; Google Maps'
  });
  const osm = L.tileLayer(APP_CONFIG.OSM_TILE_URL, {
    attribution: APP_CONFIG.OSM_ATTRIBUTION,
    maxZoom: 19
  });

  googleStreets.addTo(map);
  L.control
    .layers(
      {
        'Google Maps': googleStreets,
        'Google Vệ tinh': googleHybrid,
        OpenStreetMap: osm
      },
      null,
      { position: 'topright' }
    )
    .addTo(map);
}

function createCircleMarker(L, lat, lng, color, titleText, subtitleText, radius = 8, icon = null) {
  const marker = icon ? L.marker([lat, lng], {
    title: titleText, alt: titleText,
    icon: L.divIcon({
      // A stop can be just a few metres from home or campus. Pin it below the point.
      className: icon === 'bus' ? 'journey-pin stop-pin' : 'journey-pin',
      iconSize: [28, 28], iconAnchor: icon === 'bus' ? [14, -3] : [14, 31],
      popupAnchor: [0, icon === 'bus' ? 0 : -30],
      html: h('span', { style: '--pin:' + color }, journeyIcon(icon))
    })
  }) : L.circleMarker([lat, lng], {
    radius,
    color: '#ffffff',
    weight: radius >= 7 ? 2.5 : 1.5,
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
 * Fetches real street-following coordinates from OSRM public router.
 * Falls back gracefully to straight waypoint coordinates if offline/rate-limited.
 */
async function fetchOsrmPolyline(profile, latLngPoints) {
  if (!latLngPoints || latLngPoints.length < 2) return latLngPoints || [];
  try {
    const coords = latLngPoints.map(([lat, lng]) => `${lng},${lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coords}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(t);
    if (!resp.ok) return latLngPoints;
    const data = await resp.json();
    const geom = data?.routes?.[0]?.geometry?.coordinates;
    if (Array.isArray(geom) && geom.length >= 2) {
      return geom.map(([lng, lat]) => [lat, lng]);
    }
  } catch {
    // Graceful fallback to direct coordinates
  }
  return latLngPoints;
}

function drawAnimatedLine(L, map, latLngs, styleOptions, reducedMotion) {
  if (!latLngs || latLngs.length < 2) return null;
  if (reducedMotion || latLngs.length > 260) {
    return L.polyline(latLngs, styleOptions).addTo(map);
  }
  const line = L.polyline([latLngs[0]], styleOptions).addTo(map);
  const stepDelay = Math.max(8, Math.min(24, Math.floor(1100 / latLngs.length)));
  const activeTimers = [];
  map.once('unload', () => activeTimers.forEach(clearTimeout));
  for (let i = 1; i < latLngs.length; i++) {
    const pt = latLngs[i];
    const timer = setTimeout(() => {
      line.addLatLng(pt);
    }, i * stepDelay);
    activeTimers.push(timer);
  }
  return line;
}

/**
 * Renders a route recommendation on Leaflet + OpenStreetMap following real
 * streets via OSRM (walking legs dashed green, bus leg solid blue).
 */
export function renderRouteMap(containerEl, session, option) {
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

  attachBaseLayers(L, map);

  const boundsPoints = [];
  const origin = session?.origin;
  const dest = session?.destination_campus;
  const bs = option?.board_stop;
  const as = option?.alight_stop;
  const rides = option?.legs || (bs && as ? [option] : []);
  const changeFrom = rides.length === 2 ? rides[0].alight_stop : null;
  const changeTo = rides.length === 2 ? rides[1].board_stop : null;
  const point = stop => [stop.lat, stop.lng];

  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    boundsPoints.push([origin.lat, origin.lng]);
    createCircleMarker(
      L,
      origin.lat,
      origin.lng,
      '#7839E8',
      origin.type === 'home' ? 'Điểm xuất phát (Nhà)' : 'Cơ sở buổi trước',
      origin.label,
      9, origin.type === "previous_campus" ? "campus" : "home"
    ).addTo(map);
  }

  for (const ride of rides) {
    for (const st of (ride.intermediate_stops || []).slice(1, -1)) {
      boundsPoints.push(point(st));
      createCircleMarker(L, st.lat, st.lng, '#258BEE',
        'Trạm trung gian · Tuyến ' + ride.route_code, st.name, 5).addTo(map);
    }
  }
  if (changeFrom && changeTo) {
    boundsPoints.push(point(changeFrom), point(changeTo));
    const same = changeFrom.lat === changeTo.lat && changeFrom.lng === changeTo.lng;
    const description = changeFrom.name + ' → ' + changeTo.name;
    createCircleMarker(L, changeFrom.lat, changeFrom.lng, '#ea580c',
      'Đổi xe ' + option.route_code, description, 10, 'change').addTo(map);
    if (!same) {
      createCircleMarker(L, changeTo.lat, changeTo.lng, '#ea580c',
        'Lên tuyến ' + rides[1].route_code, changeTo.name, 8, 'change').addTo(map);
    }
  }

  if (bs) {
    boundsPoints.push([bs.lat, bs.lng]);
    createCircleMarker(
      L,
      bs.lat,
      bs.lng,
      '#16B981',
      `Trạm lên xe (${rides[0]?.route_code || ''})`,
      `${bs.name}${bs.is_verified === false ? ' • Dữ liệu mẫu' : ''}`,
      9, 'bus'
    ).addTo(map);
  }

  if (as) {
    boundsPoints.push([as.lat, as.lng]);
    createCircleMarker(
      L,
      as.lat,
      as.lng,
      '#F16C9B',
      `Trạm xuống xe (${rides.at(-1)?.route_code || ''})`,
      `${as.name}${as.is_verified === false ? ' • Dữ liệu mẫu' : ''}`,
      9, 'bus'
    ).addTo(map);
  }

  if (dest && Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
    boundsPoints.push([dest.lat, dest.lng]);
    createCircleMarker(
      L,
      dest.lat,
      dest.lng,
      '#F5A623',
      dest.name,
      `${dest.address}${dest.is_verified === false ? ' • Dữ liệu mẫu' : ''}`,
      9, 'campus'
    ).addTo(map);
  }

  if (boundsPoints.length >= 2) {
    map.fitBounds(L.latLngBounds(boundsPoints).pad(0.18), {paddingTopLeft:[22,36],paddingBottomRight:[22,40]});
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Never ask the driving router to join the two buses across a walking transfer.
    (async () => {
      const paths = [];
      function walk(from, to, color = '#16B981') {
        if (!from || !to || (from.lat === to.lat && from.lng === to.lng)) return;
        paths.push({ profile: 'foot', points: [point(from), point(to)], color });
      }
      if (rides.length) {
        walk(origin, bs);
        rides.forEach((ride, i) => {
          if (i) walk(changeFrom, changeTo, '#ea580c');
          const stops = ride.intermediate_stops?.length >= 2
            ? ride.intermediate_stops : [ride.board_stop, ride.alight_stop];
          paths.push({ profile: 'driving', points: stops.map(point), color: i ? '#258BEE' : '#7839E8' });
        });
        walk(as, dest);
      } else {
        walk(origin, dest);
      }

      const shapes = await Promise.all(paths.map(path => fetchOsrmPolyline(path.profile, path.points)));
      if (!containerEl.isConnected) return;
      shapes.forEach((shape, index) => {
        const { profile, color } = paths[index];
        if (profile === 'foot') {
          L.polyline(shape, { color, weight: 4, opacity: 0.92, dashArray: '6, 8' }).addTo(map);
        } else {
          drawAnimatedLine(L, map, shape, { color, weight: 5, opacity: 0.95 }, reduced);
        }
      });
      const points = shapes.flat();
      if (points.length >= 2) map.fitBounds(L.latLngBounds(points).pad(0.14), {paddingTopLeft:[22,36],paddingBottomRight:[22,40]});
    })();
  }

  return map;
}

/**
 * Renders an interactive OpenStreetMap picker for selecting home coordinates.
 */
export function renderPlacePickerMap(containerEl, initialLat, initialLng, campuses, onPick) {
  if (typeof window.L === 'undefined') {
    containerEl.replaceChildren(
      h('div', { className: 'alert alert-warning' }, 'Không thể tải thư viện bản đồ Leaflet.')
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

  attachBaseLayers(L, map);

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
    'Vị trí nơi ở đang chọn'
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
      map.setView([lat, lng], 17);
    }
  };
}

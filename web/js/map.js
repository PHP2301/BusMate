import { APP_CONFIG } from '../config.js';
import { h } from './utils.js';

let activeTimers = [];

export function buildGoogleMapsTransitUrl(origin, dest) {
  if (!origin || !dest || !Number.isFinite(origin.lat) || !Number.isFinite(dest.lat)) {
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

function clearMapTimers() {
  for (const id of activeTimers) {
    clearTimeout(id);
  }
  activeTimers = [];
}

function createCircleMarker(L, lat, lng, color, titleText, subtitleText, radius = 8) {
  const marker = L.circleMarker([lat, lng], {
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

  attachBaseLayers(L, map);

  const boundsPoints = [];
  const origin = session?.origin;
  const dest = session?.destination_campus;
  const bs = option?.board_stop;
  const as = option?.alight_stop;
  const interStops = Array.isArray(option?.intermediate_stops) ? option.intermediate_stops : [];

  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    boundsPoints.push([origin.lat, origin.lng]);
    createCircleMarker(
      L,
      origin.lat,
      origin.lng,
      '#7839E8',
      origin.type === 'home' ? 'Điểm xuất phát (Nhà)' : 'Cơ sở buổi trước',
      origin.label,
      9
    ).addTo(map);
  }

  // Render intermediate stops along the bus leg
  for (let idx = 1; idx < interStops.length - 1; idx++) {
    const st = interStops[idx];
    if (Number.isFinite(st.lat) && Number.isFinite(st.lng)) {
      boundsPoints.push([st.lat, st.lng]);
      createCircleMarker(
        L,
        st.lat,
        st.lng,
        '#258BEE',
        `Trạm trung gian #${st.stop_order} (${option.route_code || ''})`,
        st.name,
        5
      ).addTo(map);
    }
  }

  if (bs) {
    boundsPoints.push([bs.lat, bs.lng]);
    createCircleMarker(
      L,
      bs.lat,
      bs.lng,
      '#16B981',
      `Trạm lên xe (${option.route_code || ''})`,
      `${bs.name}${bs.is_verified === false ? ' • Dữ liệu mẫu' : ''}`,
      9
    ).addTo(map);
  }

  if (as) {
    boundsPoints.push([as.lat, as.lng]);
    createCircleMarker(
      L,
      as.lat,
      as.lng,
      '#F16C9B',
      `Trạm xuống xe (${option.route_code || ''})`,
      `${as.name}${as.is_verified === false ? ' • Dữ liệu mẫu' : ''}`,
      9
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
      9
    ).addTo(map);
  }

  if (boundsPoints.length >= 2) {
    map.fitBounds(L.latLngBounds(boundsPoints).pad(0.18));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Build real street-following legs asynchronously
    (async () => {
      const walk1Waypoints =
        origin && bs ? [[origin.lat, origin.lng], [bs.lat, bs.lng]] : [];
      const busWaypoints =
        interStops.length >= 2
          ? interStops.map((s) => [s.lat, s.lng])
          : bs && as
            ? [[bs.lat, bs.lng], [as.lat, as.lng]]
            : [];
      const walk2Waypoints =
        as && dest ? [[as.lat, as.lng], [dest.lat, dest.lng]] : [];

      const [walk1Path, busPath, walk2Path] = await Promise.all([
        walk1Waypoints.length >= 2 ? fetchOsrmPolyline('foot', walk1Waypoints) : [],
        busWaypoints.length >= 2 ? fetchOsrmPolyline('driving', busWaypoints) : [],
        walk2Waypoints.length >= 2 ? fetchOsrmPolyline('foot', walk2Waypoints) : []
      ]);

      // If map container was replaced while fetching, bail cleanly
      if (!containerEl.isConnected) return;

      if (walk1Path.length >= 2) {
        L.polyline(walk1Path, {
          color: '#16B981',
          weight: 4,
          opacity: 0.92,
          dashArray: '6, 8'
        }).addTo(map);
      }
      if (busPath.length >= 2) {
        drawAnimatedLine(
          L,
          map,
          busPath,
          { color: '#7839E8', weight: 5, opacity: 0.95 },
          reduced
        );
      } else if (!bs && !as && origin && dest) {
        const directWalk = await fetchOsrmPolyline('foot', [
          [origin.lat, origin.lng],
          [dest.lat, dest.lng]
        ]);
        L.polyline(directWalk, {
          color: '#16B981',
          weight: 4,
          opacity: 0.92,
          dashArray: '6, 8'
        }).addTo(map);
      }
      if (walk2Path.length >= 2) {
        L.polyline(walk2Path, {
          color: '#16B981',
          weight: 4,
          opacity: 0.92,
          dashArray: '6, 8'
        }).addTo(map);
      }

      const allRoutePts = [...walk1Path, ...busPath, ...walk2Path];
      if (allRoutePts.length >= 2) {
        map.fitBounds(L.latLngBounds(allRoutePts).pad(0.14));
      }
    })();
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

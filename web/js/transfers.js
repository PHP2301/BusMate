import { clampBufferMinutes, parseTimeToMinutes } from './utils.js';

export const ROUTING_CFG = Object.freeze({
  WALK_SPEED_KMH: 4.5,
  DETOUR_FACTOR: 1.3,
  BUS_SPEED_KMH: 18,
  MAX_WALK_METERS: 800,
  MAX_TRANSFER_METERS: 400,
  SAME_CAMPUS_WALK_MIN: 5
});

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function minutesToPgTime(totalMin) {
  if (!Number.isFinite(totalMin) || totalMin < 0) return null;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}:00`;
}

const distance = (a, b) => haversineMeters(a.lat, a.lng, b.lat, b.lng);
const travelTime = (meters, kmh) => Math.ceil(meters * ROUTING_CFG.DETOUR_FACTOR * 60 / (1000 * kmh));
const walking = meters => travelTime(meters, ROUTING_CFG.WALK_SPEED_KMH);
const roundMeters = meters => Math.round(meters * 10) / 10;

// Distances along each directed line, measured once for all sessions in a day.
export function buildNetwork(routes, stops) {
  if (!routes?.length || !stops?.length) throw new Error('Thiếu dữ liệu tuyến hoặc trạm.');
  const groups = new Map(routes.map(route => [route.id, []]));
  for (const stop of stops) groups.get(stop.route_id)?.push(stop);
  const network = [];
  for (const route of routes) {
    const line = groups.get(route.id).sort((a, b) => a.stop_order - b.stop_order);
    const first = parseTimeToMinutes(route.first_trip_time);
    const last = parseTimeToMinutes(route.last_trip_time);
    if (line.length < 2 || first === null || last === null || !(route.headway_minutes > 0)) continue;
    const meters = [0];
    for (let i = 1; i < line.length; i++) meters.push(meters[i - 1] + distance(line[i - 1], line[i]));
    network.push({ route, stops: line, meters, first, last, wait: Math.ceil(route.headway_minutes / 2) });
  }
  if (!network.length) throw new Error('Thiếu dữ liệu trạm theo chiều tuyến.');
  return network;
}

function ride(line, from, to, walkMeters) {
  return {
    line, from, to, walkMeters, walk: walking(walkMeters),
    minutes: Math.max(1, travelTime(line.meters[to] - line.meters[from], ROUTING_CFG.BUS_SPEED_KMH))
  };
}

function leg({ line, from, to, minutes }, board) {
  return {
    route_id: line.route.id, route_code: line.route.route_code, route_name: line.route.name,
    board_stop: line.stops[from], alight_stop: line.stops[to],
    intermediate_stops: line.stops.slice(from, to + 1),
    wait_minutes: line.wait, in_vehicle_minutes: minutes,
    board_time: minutesToPgTime(board), alight_time: minutesToPgTime(board + minutes)
  };
}

function compare(a, b) {
  return a.total_minutes - b.total_minutes || a.total_walk_minutes - b.total_walk_minutes ||
    a.transfer.distance_meters - b.transfer.distance_meters || a.route_code.localeCompare(b.route_code);
}

function findTransfers(session, network, buffer) {
  const start = parseTimeToMinutes(session.start_time);
  const outbound = [];
  const inbound = [];
  for (const line of network) {
    line.stops.forEach((stop, i) => {
      const access = distance(session.origin, stop);
      const egress = distance(stop, session.destination_campus);
      if (access <= ROUTING_CFG.MAX_WALK_METERS) {
        for (let j = i + 1; j < line.stops.length; j++) outbound.push(ride(line, i, j, access));
      }
      if (egress <= ROUTING_CFG.MAX_WALK_METERS) {
        for (let j = 0; j < i; j++) inbound.push(ride(line, j, i, egress));
      }
    });
  }

  if (!outbound.length) return { reason: 'no_boarding_stop' };
  if (!inbound.length) return { reason: 'no_arrival_stop' };
  const bestByPair = new Map();
  let connected = false;
  for (const a of outbound) {
    for (const b of inbound) {
      if (a.line === b.line) continue;
      const meters = distance(a.line.stops[a.to], b.line.stops[b.from]);
      if (!Number.isFinite(meters) || meters > ROUTING_CFG.MAX_TRANSFER_METERS) continue;
      connected = true;
      const change = walking(meters);
      // Work backwards from class. Each wait belongs only to its own boarding.
      const boardB = start - buffer - b.walk - b.minutes;
      const boardA = boardB - b.line.wait - change - a.minutes;
      const departure = boardA - a.line.wait - a.walk;
      if (start === null || departure < 0 ||
          boardA < a.line.first || boardA > a.line.last ||
          boardB < b.line.first || boardB > b.line.last) continue;
      const legs = [leg(a, boardA), leg(b, boardB)];
      const option = {
        mode: 'bus', legs,
        route_code: legs.map(l => l.route_code).join(' → '),
        route_name: legs.map(l => l.route_name).join(' → '),
        board_stop: { ...legs[0].board_stop, distance_meters: roundMeters(a.walkMeters) },
        alight_stop: { ...legs[1].alight_stop, distance_meters: roundMeters(b.walkMeters) },
        transfer: { distance_meters: roundMeters(meters), walk_minutes: change },
        walk_to_stop_minutes: a.walk, walk_to_campus_minutes: b.walk,
        total_walk_minutes: a.walk + change + b.walk,
        wait_minutes: a.line.wait + b.line.wait,
        in_vehicle_minutes: a.minutes + b.minutes,
        buffer_minutes: buffer, total_minutes: start - departure,
        latest_departure_time: minutesToPgTime(departure),
        is_sample_data: !session.origin.is_verified || !session.destination_campus.is_verified ||
          legs.some(l => l.intermediate_stops.some(s => !s.is_verified))
      };
      const previous = bestByPair.get(option.route_code);
      if (!previous || compare(option, previous) < 0) bestByPair.set(option.route_code, option);
    }
  }
  const options = [...bestByPair.values()].sort(compare).slice(0, 3);
  return { options, reason: connected ? 'outside_operating_hours' : 'no_route_found' };
}

function needsSearch(session) {
  return session.origin && session.destination_campus && !session.same_campus &&
    (!session.best_option || (session.best_option.mode === 'bus' && session.late_risk_warning));
}

// Preserve the existing backend responses for walk-only and on-time direct trips.
export async function withTransfers(day, loadNetwork) {
  if (!day.sessions.some(needsSearch)) return { ...day, direct_routes_only: false };
  let network;
  try {
    network = await loadNetwork();
  } catch {
    return { ...day, transfer_unavailable: true, sessions: day.sessions.map(session =>
      needsSearch(session) && !session.best_option ? { ...session, reason: 'transfer_unavailable' } : session
    ) };
  }
  const sessions = day.sessions.map(session => {
    if (!needsSearch(session)) return session;
    const result = findTransfers(session, network, clampBufferMinutes(day.effective_buffer_minutes));
    const best = result.options?.[0];
    if (!best) {
      if (session.best_option || session.reason === 'outside_operating_hours') return session;
      return { ...session, reason: result.reason };
    }
    if (session.best_option && session.best_option.total_minutes <= best.total_minutes) return session;
    const backups = result.options.slice(1);
    if (session.best_option) backups.push(session.best_option, ...(session.backup_options || []));
    backups.sort((a, b) => a.total_minutes - b.total_minutes);
    return {
      ...session, best_option: best, backup_options: backups.slice(0, 2), reason: null,
      latest_departure_time: best.latest_departure_time, required_minutes: best.total_minutes,
      late_risk_warning: session.gap_minutes != null && session.gap_minutes < best.total_minutes
    };
  });
  return { ...day, direct_routes_only: false, sessions };
}

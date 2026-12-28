import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildNetwork, withTransfers } from '../js/transfers.js';
import { parseTimeToMinutes } from '../js/utils.js';

const line = (id, changes) => ({
  id, route_code: id, name: id, first_trip_time: '05:00', last_trip_time: '21:00',
  headway_minutes: 10, ...changes
});
const stop = (route_id, stop_order, lng) => ({
  route_id, stop_order, lat: 10, lng, name: route_id + stop_order, is_verified: true
});
const routes = [line('A'), line('B', { headway_minutes: 7 })];
// Out-of-order rows with a short walk between A2 and B1.
const stops = [stop('B', 2, 106.06), stop('A', 2, 106.03), stop('B', 1, 106.031), stop('A', 1, 106)];
const session = {
  start_time: '08:00', origin: { type: 'home', lat: 10, lng: 106 },
  destination_campus: { lat: 10, lng: 106.06 }, best_option: null,
  reason: 'no_route_found', late_risk_warning: false, gap_minutes: null
};
const day = { effective_buffer_minutes: 10, sessions: [session], direct_routes_only: true };

async function plan(changes = {}, lines = routes, rows = stops) {
  const result = await withTransfers({ ...day, sessions: [{ ...session, ...changes }] },
    () => buildNetwork(lines, rows));
  assert.equal(result.direct_routes_only, false);
  return result.sessions[0];
}

it('orders stops by direction, accounts for both waits, walking and one buffer', async () => {
  const trip = await plan();
  const best = trip.best_option;
  assert.equal(best.route_code, 'A → B');
  assert.equal(best.transfer.walk_minutes, 2);
  assert.equal(best.wait_minutes, 9);
  assert.equal(best.total_minutes, best.total_walk_minutes + best.in_vehicle_minutes + 9 + 10);
  assert.equal(parseTimeToMinutes(trip.latest_departure_time), 480 - best.total_minutes);
  assert.equal(trip.required_minutes, best.total_minutes);
  const [a, b] = best.legs;
  assert.equal(a.board_stop.name, 'A1');
  assert.equal(a.alight_stop.name, 'A2');
  assert.equal(b.board_stop.name, 'B1');
  assert.equal(b.alight_stop.name, 'B2');
  assert.equal(parseTimeToMinutes(b.board_time) - parseTimeToMinutes(a.alight_time), 6);
  assert.equal(b.alight_time, '07:50:00');
  assert.equal(trip.reason, null);
});

it('supports a same-platform change with zero transfer walking', async () => {
  const trip = await plan({}, routes, stops.map(s => s.name === 'B1' ? { ...s, lng: 106.03 } : s));
  assert.equal(trip.best_option.transfer.walk_minutes, 0);
  assert.equal(trip.best_option.wait_minutes, 9);
});

it('rejects reverse travel and distant interchange or endpoint stops', async () => {
  const reversed = stops.map(s => s.route_id === 'B' ? { ...s, stop_order: 3 - s.stop_order } : s);
  assert.equal((await plan({}, routes, reversed)).best_option, null);
  const distant = stops.map(s => s.name === 'B1' ? { ...s, lng: 106.034 } : s);
  assert.equal((await plan({}, routes, distant)).reason, 'no_route_found');
  assert.equal((await plan({ origin: { lat: 10, lng: 105.99 } })).reason, 'no_boarding_stop');
  assert.equal((await plan({ destination_campus: { lat: 10, lng: 106.07 } })).reason, 'no_arrival_stop');
});

it('rejects a connection outside either service window or before midnight', async () => {
  for (const index of [0, 1]) {
    for (const window of [{ first_trip_time: '08:00' }, { last_trip_time: '06:00' }]) {
      const lines = routes.map((r, i) => i === index ? { ...r, ...window } : r);
      assert.equal((await plan({}, lines)).reason, 'outside_operating_hours');
    }
  }
  assert.equal((await plan({ start_time: '00:05' })).best_option, null);
});

it('retains direct and walk-only trips and does not invent a missing home', async () => {
  const sessions = [
    { ...session, best_option: { mode: 'bus', route_code: 'D' } },
    { ...session, same_campus: true, best_option: { mode: 'walk_only' } },
    { ...session, origin: null, reason: 'no_default_home' }
  ];
  const result = await withTransfers({ ...day, sessions }, () => assert.fail('Unexpected catalog request'));
  assert.equal(result.sessions, sessions);
  assert.equal(result.transfer_unavailable, undefined);
});

it('checks the previous class gap and replaces a slower late route when possible', async () => {
  const previous = { ...session.origin, type: 'previous_campus' };
  const late = await plan({ origin: previous, gap_minutes: 15 });
  assert.equal(late.late_risk_warning, true);
  const direct = { mode: 'bus', route_code: 'D', total_minutes: 90 };
  const faster = await plan({ origin: previous, gap_minutes: late.required_minutes,
    best_option: direct, late_risk_warning: true });
  assert.equal(faster.late_risk_warning, false);
  assert.equal(faster.backup_options[0], direct);
});

it('retains existing recommendations if a live stop catalog is unavailable', async () => {
  const result = await withTransfers(day, async () => { throw new Error('offline'); });
  assert.equal(result.transfer_unavailable, true);
  assert.equal(result.sessions[0].reason, 'transfer_unavailable');
  assert.equal(result.sessions[0].best_option, null);
});

it('computes the Khu E fixture from the old Eastern bus station and ranks alternatives', async () => {
  const fixture = name => JSON.parse(readFileSync(new URL('../fixtures/' + name + '.json', import.meta.url)));
  const lines = fixture('bus_routes');
  const rows = fixture('bus_stops');
  const origin = rows.find(s => s.route_code === '43' && s.stop_order === 1);
  const destination_campus = fixture('campuses').find(c => c.code === 'THUDUC_E');
  const result = await plan({ origin, destination_campus }, lines, rows);
  assert.equal(result.best_option.route_code, '43 → 150');
  assert.equal(result.latest_departure_time, '06:38:00');
  assert.deepEqual(result.backup_options.map(o => o.route_code), ['43 → 55', '43 → 10']);
  assert.equal(result.best_option.legs[1].intermediate_stops.length, 8);
});

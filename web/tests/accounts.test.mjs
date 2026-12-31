import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { busMateApi as api } from '../js/api.js';
import { clearLegacySession } from '../js/local-account.js';

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
    clear: () => data.clear()
  };
}
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.fetch = async url => new Response(readFileSync(new URL('../' + url, import.meta.url)));

it('a legacy shared session cannot authenticate or populate a new profile', async () => {
  const key = 'hutech_busmate_demo_state_v2';
  localStorage.setItem(key, JSON.stringify({
    signedIn: true, profile: { full_name: 'Old' }, schedule: [{ id: 'sched-php-1' }, { id: 'custom' }]
  }));
  clearLegacySession();
  assert.equal(localStorage.getItem(key), null);
  assert.deepEqual(JSON.parse(localStorage.getItem('busmate_unassigned_backup_v2')).schedule, [{ id: 'custom' }]);
  assert.equal(await api.getSession(), null);
  assert.equal(await api.getProfile(), null);
  await assert.rejects(api.signIn('admin', 'wrong'));
  await assert.rejects(api.recommendRoutes(1));
  await assert.rejects(api.updateProfile({ full_name: 'test' }));
});

it('the standalone demo admin can sign in without registration and reuse its own profile', async () => {
  await assert.rejects(api.signUp('admin', 'another-password', 'Other'));
  const result = await api.signIn('admin', '1');
  assert.equal(result.session.user.role, 'admin');
  assert.equal((await api.getProfile()).role, 'admin');
  assert.deepEqual(await api.getSchedule(), []);
  await api.updateProfile({ full_name: 'Demo' });
  await api.signOut();
  await assert.rejects(api.signIn('admin', 'wrong'));
  assert.equal(await api.getSession(), null);
  await api.signIn('admin', '1');
  assert.equal((await api.getProfile()).full_name, 'Demo');
  await api.signOut();
  assert.equal(await api.getProfile(), null);
});

it('login, logout and re-login isolate the two accounts and retain their own data', async () => {
  const password = crypto.randomUUID();
  const a = await api.signUp('a@example.org', password, 'A');
  assert.equal(a.session.user.role, 'student');
  assert.deepEqual(await api.getSchedule(), []);
  await api.updateProfile({ student_code: 'A123' });
  await api.savePlace({ label: 'A', lat: 10.8, lng: 106.7, is_default: true });
  await api.upsertSchedule({ subject_name: 'A', day_of_week: 1, start_time: '10:00', end_time: '11:00' });
  const route = (await api.getBusRoutes())[0];
  await api.toggleFavorite(route.id);
  await api.signOut();
  assert.equal(await api.getSession(), null);
  assert.equal(await api.getProfile(), null);
  assert.deepEqual(await api.getSavedPlaces(), []);
  await assert.rejects(api.signIn('a@example.org', 'wrong-password'));
  assert.equal(await api.getSession(), null);
  const b = await api.signUp('b@example.org', crypto.randomUUID(), 'B');
  assert.notEqual(b.user.id, a.user.id);
  assert.equal((await api.getProfile()).student_code, '');
  assert.deepEqual(await api.getSchedule(), []);
  assert.deepEqual(await api.getSavedPlaces(), []);
  assert.deepEqual(await api.getFavorites(), []);
  sessionStorage.clear();
  assert.equal(await api.getSession(), null);
  await api.signIn(' A@example.org ', password);
  assert.equal((await api.getProfile()).student_code, 'A123');
  assert.equal((await api.getSchedule())[0].subject_name, 'A');
  assert.equal((await api.getSavedPlaces())[0].label, 'A');
  assert.equal((await api.getFavorites())[0].route_id, route.id);
  await api.signOut();
});

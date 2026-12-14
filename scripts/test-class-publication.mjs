import assert from 'node:assert/strict';
import { createBookingFixture } from './lib/public-booking-fixture.mjs';

const f = await createBookingFixture();
const admin = { headers: { Authorization: 'Bearer fixture-admin-only' } };
const path = '/api/admin/classes/manage';
const details = {
  template_id: 'fixture', start_at: '2030-12-17T18:00:00.000Z',
  end_at: '2030-12-17T19:00:00.000Z',
  location: 'Lake Ontario Park, 920 King St. W., Kingston, Ontario', capacity: 8,
};
const visible = async id => (await f.json('/api/classes')).body.some(s => s.id === id);
try {
  assert.equal((await f.json(path, { ...details, is_public: true })).status, 401);
  assert.equal((await f.json(path, { ...details, is_public: 'true' }, admin)).status, 400);
  const draft = await f.json(path, details, admin);
  assert.equal(draft.status, 201);
  assert.equal(await visible(draft.body.id), false);
  const published = await f.json(path, { ...details, is_public: true }, admin);
  assert.equal(published.status, 201);
  const id = published.body.id;
  assert.equal(await visible(id), true);
  const list = await f.json('/api/admin/classes', undefined, admin);
  assert.equal(list.body.classes.find(s => s.id === id).is_public, 1);
  const roster = await f.json('/api/admin/classes?session_id=' + id, undefined, admin);
  assert.equal(roster.body.session.is_public, 1);
  const patch = { ...details, id, action: 'edit' };
  const opts = { ...admin, method: 'PATCH' };
  assert.equal((await f.json(path, { ...patch, is_public: null }, opts)).status, 400);
  assert.equal((await f.json(path, patch, opts)).status, 200);
  assert.equal(await visible(id), true); // Older clients preserve publication on edit.
  const before = f.sqlite.prepare('SELECT * FROM reservations ORDER BY id').all();
  assert.equal((await f.json(path, { ...patch, is_public: false }, opts)).status, 200);
  assert.equal(await visible(id), false);
  assert.deepEqual(f.sqlite.prepare('SELECT * FROM reservations ORDER BY id').all(), before);
  assert.equal((await f.json(path, { ...patch, is_public: true }, opts)).status, 200);
  assert.equal(await visible(id), true);
  assert.deepEqual((await f.json('/api/classes', undefined, { env: { PUBLIC_BOOKING_ENABLED: 'false' } })).body, []);
  f.sqlite.exec("UPDATE class_templates SET is_active=0 WHERE id='fixture'");
  assert.equal(await visible(id), false); // Publishing never bypasses template eligibility.
  f.sqlite.exec("UPDATE class_templates SET is_active=1 WHERE id='fixture'");
  assert.equal((await f.json(path, { id, action: 'cancel' }, opts)).status, 200);
  assert.equal(await visible(id), false);
  console.log('PASS admin publication, safe draft defaults, validation/authentication, roster status, legacy edits, unpublishing, global/template/cancellation eligibility and preserved reservation history.');
} finally { f.close(); }

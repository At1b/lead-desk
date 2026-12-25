import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

async function setup(t) {
  const { db, request, close } = await startTestServer();
  t.after(async () => {
    await close();
    db.close();
  });
  addUser(db, { id: 1, role: 'admin', team: 'sales' });
  addUser(db, { id: 2, role: 'manager', team: 'sales' });
  addUser(db, { id: 3, role: 'manager', team: 'accounts' });
  addUser(db, { id: 4, role: 'member', team: 'sales' });
  db.exec(`
    INSERT INTO leads (id, name, email, message, team, owner_id) VALUES
      (10, 'A', 'a@example.com', 'Quote',   'sales',    4),
      (11, 'B', 'b@example.com', 'Demo',    'sales',    2),
      (12, 'C', 'c@example.com', 'Pricing', 'sales',    NULL),
      (13, 'D', 'd@example.com', 'Invoice', 'accounts', NULL);
  `);
  return { db, request };
}

test('managers see all leads on their own team and no others', async (t) => {
  const { request } = await setup(t);
  for (const [userId, expected] of [[2, [10, 11, 12]], [3, [13]]]) {
    const res = await request('/api/leads', { userId });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((lead) => lead.id).sort((a, b) => a - b), expected);
  }
});

test('a manager can open leads only within their team', async (t) => {
  const { request } = await setup(t);
  assert.equal((await request('/api/leads/10', { userId: 2 })).status, 200);
  assert.equal((await request('/api/leads/13', { userId: 2 })).status, 404);
});

test('a manager cannot add a note outside their team', async (t) => {
  const { db, request } = await setup(t);
  const note = { method: 'POST', userId: 2, body: { text: 'Follow up' } };
  assert.equal((await request('/api/leads/10/notes', note)).status, 201);
  const denied = await request('/api/leads/13/notes', note);
  assert.equal(denied.status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM notes WHERE lead_id = 13').get().n, 0);
});

test('admins retain cross-team access', async (t) => {
  const { request } = await setup(t);
  assert.equal((await request('/api/leads/13', { userId: 1 })).status, 200);
  const list = await request('/api/leads', { userId: 1 });
  assert.equal(list.body.length, 4);
});

test('members can open their own and unassigned team leads only', async (t) => {
  const { request } = await setup(t);
  const member = await request('/api/leads', { userId: 4 });
  assert.deepEqual(member.body.map((lead) => lead.id).sort((a, b) => a - b), [10, 12]);
  assert.equal((await request('/api/leads/10', { userId: 4 })).status, 200);
  assert.equal((await request('/api/leads/12', { userId: 4 })).status, 200);
  assert.equal((await request('/api/leads/11', { userId: 4 })).status, 404);
  assert.equal((await request('/api/leads/13', { userId: 4 })).status, 404);
});

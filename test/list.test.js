import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StatementSync } from 'node:sqlite';
import { startTestServer, addUser } from './helpers.js';

test('listing 500 leads needs only two reads including authentication', async (t) => {
  const { db, request, close } = await startTestServer();
  t.after(async () => {
    await close();
    db.close();
  });

  addUser(db, { id: 1, role: 'admin', team: 'sales' });
  const insert = db.prepare(`
    INSERT INTO leads (id, name, email, message, owner_id)
    VALUES (?, 'Test', 'test@example.com', 'Hello', ?)
  `);
  for (let id = 1; id <= 500; id++) {
    insert.run(id, id <= 300 ? 1 : null);
  }
  db.exec(`
    INSERT INTO notes (lead_id, author_id, body)
    VALUES (1, 1, 'First'), (1, 1, 'Second')
  `);

  const get = t.mock.method(StatementSync.prototype, 'get');
  const all = t.mock.method(StatementSync.prototype, 'all');
  const res = await request('/api/leads', { userId: 1 });

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 500);
  const assigned = res.body.find(row => row.id === 1);
  const unassigned = res.body.find(row => row.id === 500);
  assert.equal(assigned.owner_name, 'User 1');
  assert.equal(assigned.notes_count, 2);
  assert.equal(unassigned.owner_name, null);
  assert.equal(unassigned.notes_count, 0);
  assert.equal(get.mock.callCount() + all.mock.callCount(), 2);
});

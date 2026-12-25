import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('dashboard counts existing leads for the current IST day', async (t) => {

  const app = await startTestServer({
    clock: () => new Date('2026-12-25T09:00:00+05:30')
  });

  t.after(async () => {
    await app.close();
    app.db.close();
  });

  const insert = app.db.prepare(`
    INSERT INTO leads (name, email, message, created_at)
    VALUES (?, ?, ?, ?)
  `);

  insert.run('A', 'a@test.com', 'Hello',
    '2026-12-24T18:29:59.999Z');

  insert.run('B', 'b@test.com', 'Hello',
    '2026-12-24T18:30:00.000Z');

  insert.run('C', 'c@test.com', 'Hello',
    '2026-12-24T20:30:00.000Z');

  insert.run('D', 'd@test.com', 'Hello',
    '2026-12-25T18:29:59.999Z');

  insert.run('E', 'e@test.com', 'Hello',
    '2026-12-25T18:30:00.000Z');

  const response = await app.request('/api/stats');

  assert.equal(response.status, 200);
  assert.equal(response.body.leadsToday, 3);
});
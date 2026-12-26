import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

async function setup(t) {
  const { db, request, close } = await startTestServer();
  t.after(async () => {
    await close();
    db.close();
  });

  const submit = (submission_id) => request('/api/leads', {
    method: 'POST',
    body: { name: 'Ravi', email: 'ravi@example.com', message: 'Need a quote', submission_id },
  });

  function counts() {
    return {
      leads: db.prepare('SELECT COUNT(*) AS n FROM leads').get().n,
      messages: db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n,
    };
  }
  return { submit, counts };
}

function checkReplay(first, second, counts) {
  assert.deepEqual(counts(), { leads: 1, messages: 1 });
  for (const res of [first, second]) {
    assert.ok([200, 201].includes(res.status));
    assert.ok(Number.isInteger(res.body.id));
  }
  assert.equal(first.body.id, second.body.id);
}

test('two simultaneous sends with one submission ID create one lead and one message', async (t) => {
  const { submit, counts } = await setup(t);
  const [a, b] = await Promise.all([submit('ticket-42'), submit('ticket-42')]);
  checkReplay(a, b, counts);
});

test('a retry after success returns the original lead without resending mail', async (t) => {
  const { submit, counts } = await setup(t);
  const first = await submit('ticket-42');
  const retry = await submit('ticket-42');
  checkReplay(first, retry, counts);
});

test('two different submission IDs from the same person are separate enquiries', async (t) => {
  const { submit, counts } = await setup(t);
  const a = await submit('ticket-42');
  const b = await submit('ticket-43');
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.notEqual(a.body.id, b.body.id);
  assert.deepEqual(counts(), { leads: 2, messages: 2 });
});

test('requests without a submission ID still work independently', async (t) => {
  const { submit, counts } = await setup(t);
  assert.equal((await submit()).status, 201);
  assert.equal((await submit()).status, 201);
  assert.deepEqual(counts(), { leads: 2, messages: 2 });
});

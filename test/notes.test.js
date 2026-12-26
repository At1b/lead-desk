import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, openDb } from '../server/db.js';

test('upgrading a database at 003 restores missing notes and preserves edits', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lead-desk-upgrade-'));
  const db = openDb();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  // Stage the original migrations so we can insert notes before 003 runs.
  function stage(name) {
    copyFileSync(new URL('../server/migrations/' + name, import.meta.url), join(dir, name));
  }
  stage('001_init.sql');
  stage('002_notes.sql');
  migrate(db, dir);
  db.exec(`
    INSERT INTO users (id, name, email, role, team)
      VALUES (1, 'Ravi', 'ravi@example.com', 'manager', 'sales');
    INSERT INTO leads (id, name, email, message)
      VALUES (1, 'A', 'a@example.com', 'Quote');
    INSERT INTO notes (id, lead_id, author_id, body) VALUES
      (1, 1, 1, 'Call tomorrow'),
      (2, 1, 1, 'Customer interested'),
      (3, 1, 1, 'Quotation sent');
  `);
  stage('003_notes_content.sql');
  migrate(db, dir);
  db.exec("UPDATE notes SET content = 'Updated quotation sent' WHERE id = 3");

  // Run only the migrations still pending on an existing installation.
  migrate(db);
  const rows = db.prepare('SELECT content FROM notes ORDER BY id').all();
  assert.deepEqual(rows.map(row => row.content), [
    'Call tomorrow', 'Customer interested', 'Updated quotation sent',
  ]);
  assert.deepEqual(migrate(db), []);
});

test('a fresh seed populates the content field read by lead details', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lead-desk-seed-'));
  const path = join(dir, 'test.db');
  let db;
  try {
    execFileSync(process.execPath, ['server/seed.js'], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, DB_PATH: path },
    });
    db = openDb(path);
    assert.ok(db.prepare('SELECT COUNT(*) AS n FROM notes').get().n > 0);
    const missing = db.prepare('SELECT COUNT(*) AS n FROM notes WHERE content IS NULL').get();
    assert.equal(missing.n, 0);
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

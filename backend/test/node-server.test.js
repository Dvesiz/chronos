import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteD1, startNodeServer } from '../src/node-server.js';

const migrationsDir = new URL('../migrations/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

test('createSqliteD1 applies migrations idempotently and supports D1 methods', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chronos-sqlite-test-'));
  const dbPath = join(dir, 'chronos.db');
  try {
    const db1 = createSqliteD1(dbPath, migrationsDir);
    const releaseBefore = await db1.prepare('SELECT version FROM app_releases LIMIT 1').first();
    assert.equal(releaseBefore, null);

    await db1.batch([
      db1.prepare('INSERT INTO users (id,email,created_at,updated_at) VALUES (?,?,?,?)').bind('u1', 'a@example.com', 1, 1),
      db1.prepare('INSERT INTO users (id,email,created_at,updated_at) VALUES (?,?,?,?)').bind('u2', 'b@example.com', 2, 2)
    ]);
    const list = await db1.prepare('SELECT id FROM users ORDER BY created_at').all();
    assert.deepEqual(list.results.map(r => r.id), ['u1', 'u2']);

    await assert.rejects(() => db1.batch([
      db1.prepare('INSERT INTO users (id,email,created_at,updated_at) VALUES (?,?,?,?)').bind('u3', 'c@example.com', 3, 3),
      db1.prepare('INSERT INTO users (id,email,created_at,updated_at) VALUES (?,?,?,?)').bind('u1', 'dup@example.com', 4, 4)
    ]));
    const afterRollback = await db1.prepare('SELECT COUNT(*) AS cnt FROM users').first();
    assert.equal(afterRollback.cnt, 2);
    db1.close();

    // Re-opening must not re-run applied migrations
    const db2 = createSqliteD1(dbPath, migrationsDir);
    const row = await db2.prepare('SELECT COUNT(*) AS cnt FROM _migrations').first();
    assert.ok(row.cnt >= 8);
    db2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startNodeServer serves /health and /v1/app/latest over HTTP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chronos-http-test-'));
  const dbPath = join(dir, 'chronos.db');
  const app = startNodeServer({
    host: '127.0.0.1',
    port: 0,
    dbPath,
    migrationsDir,
    env: {
      APP_ORIGIN: 'https://dvesiz.github.io/chronos',
      JWT_SECRET: 'test-jwt-secret',
      RESEND_API_KEY: 'test-resend-key',
      RESEND_FROM_EMAIL: 'system@example.com'
    }
  });
  try {
    const addr = await app.ready;
    const base = `http://127.0.0.1:${addr.port}`;

    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { ok: true, service: 'chronos-api' });

    const latestRes = await fetch(`${base}/v1/app/latest`);
    assert.equal(latestRes.status, 200);
    assert.deepEqual(await latestRes.json(), { release: null });
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startNodeServer serves static site and /app/ alongside API routes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chronos-static-test-'));
  const dbPath = join(dir, 'chronos.db');
  const staticDir = join(dir, 'www');
  mkdirSync(join(staticDir, 'app', 'assets'), { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<h1>Chronos Site</h1>');
  writeFileSync(join(staticDir, 'app', 'index.html'), '<h1>Chronos App</h1>');
  writeFileSync(join(staticDir, 'app', 'cloud-config.js'), 'window.CHRONOS_API_BASE = window.location.origin;');
  writeFileSync(join(staticDir, 'app', 'assets', 'main-abc.js'), 'console.log(1);');

  const app = startNodeServer({
    host: '127.0.0.1',
    port: 0,
    dbPath,
    migrationsDir,
    staticDir,
    env: {
      APP_ORIGIN: 'http://127.0.0.1',
      JWT_SECRET: 'test-jwt-secret',
      RESEND_API_KEY: 'test-resend-key',
      RESEND_FROM_EMAIL: 'system@example.com'
    }
  });
  try {
    const addr = await app.ready;
    const base = `http://127.0.0.1:${addr.port}`;

    const rootRes = await fetch(`${base}/`);
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-type'), /text\/html/);
    assert.equal(rootRes.headers.get('cache-control'), 'no-cache');
    assert.equal(await rootRes.text(), '<h1>Chronos Site</h1>');

    const redirectRes = await fetch(`${base}/app?foo=1`, { redirect: 'manual' });
    assert.equal(redirectRes.status, 301);
    assert.equal(redirectRes.headers.get('location'), '/app/?foo=1');

    const appRes = await fetch(`${base}/app/`);
    assert.equal(appRes.status, 200);
    assert.equal(await appRes.text(), '<h1>Chronos App</h1>');

    const cfgRes = await fetch(`${base}/app/cloud-config.js`);
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.headers.get('cache-control'), 'no-cache');

    const assetRes = await fetch(`${base}/app/assets/main-abc.js`);
    assert.equal(assetRes.status, 200);
    assert.match(assetRes.headers.get('cache-control'), /immutable/);

    const traversalRes = await fetch(`${base}/../chronos.db`);
    assert.notEqual(traversalRes.status, 200);

    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { ok: true, service: 'chronos-api' });
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

import http from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from './index.js';

const MAX_RAW_BODY = 1024 * 1024 + 65536;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive'
};

export function loadEnvFile(filePath, target = process.env) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in target)) target[key] = value;
  }
}

export function createSqliteD1(dbPath, migrationsDir) {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const sql = new DatabaseSync(dbPath);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  sql.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);');

  if (migrationsDir && existsSync(migrationsDir)) {
    const applied = new Set(
      sql.prepare('SELECT name FROM _migrations').all().map(row => row.name)
    );
    const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort();
    for (const name of files) {
      if (applied.has(name)) continue;
      const ddl = readFileSync(join(migrationsDir, name), 'utf8');
      sql.exec('BEGIN');
      try {
        sql.exec(ddl);
        sql.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(name, Date.now());
        sql.exec('COMMIT');
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    }
  }

  function makeStatement(stmt, args) {
    return {
      bind(...nextArgs) {
        return makeStatement(stmt, nextArgs);
      },
      async first() {
        const row = stmt.get(...args);
        return row === undefined ? null : row;
      },
      async all() {
        return { results: stmt.all(...args) };
      },
      async run() {
        return { meta: stmt.run(...args) };
      }
    };
  }

  return {
    prepare(query) {
      return makeStatement(sql.prepare(query), []);
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sql.exec('COMMIT');
        return results;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
    close() {
      sql.close();
    }
  };
}

function readRequestBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > MAX_RAW_BODY) {
        tooLarge = true;
        const err = new Error('body_too_large');
        err.code = 'body_too_large';
        rejectBody(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) resolveBody(Buffer.concat(chunks));
    });
    req.on('error', err => {
      if (!tooLarge) rejectBody(err);
    });
  });
}

function buildHeaders(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  if (!headers.has('cf-connecting-ip')) {
    const realIp = headers.get('x-real-ip');
    const forwarded = headers.get('x-forwarded-for');
    const ip = realIp || (forwarded ? forwarded.split(',')[0].trim() : '') || req.socket.remoteAddress || 'unknown';
    headers.set('cf-connecting-ip', ip);
  }
  return headers;
}

function tryServeStatic(req, res, url, staticRoot) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Bad Request');
    return true;
  }

  const relativePath = pathname.replace(/^\/+/, '');
  const candidate = resolve(staticRoot, relativePath);
  if (candidate !== staticRoot && !candidate.startsWith(staticRoot + sep)) {
    res.statusCode = 403;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Forbidden');
    return true;
  }

  if (!existsSync(candidate)) return false;

  let stat;
  try {
    stat = statSync(candidate);
  } catch {
    return false;
  }

  let filePath = candidate;
  if (stat.isDirectory()) {
    if (!url.pathname.endsWith('/')) {
      res.statusCode = 301;
      res.setHeader('location', `${url.pathname}/${url.search}`);
      res.end();
      return true;
    }
    filePath = join(candidate, 'index.html');
    if (!existsSync(filePath)) return false;
    try {
      stat = statSync(filePath);
    } catch {
      return false;
    }
    if (!stat.isFile()) return false;
  } else if (!stat.isFile()) {
    return false;
  }

  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const relPosix = pathname.toLowerCase();
  let cacheControl = 'public, max-age=3600';
  if (ext === '.html' || relPosix.endsWith('/cloud-config.js') || relPosix === '/cloud-config.js') {
    cacheControl = 'no-cache';
  } else if (relPosix.includes('/assets/')) {
    cacheControl = 'public, max-age=31536000, immutable';
  }

  res.statusCode = 200;
  res.setHeader('content-type', contentType);
  res.setHeader('content-length', String(stat.size));
  res.setHeader('cache-control', cacheControl);
  if ((req.method || 'GET').toUpperCase() === 'HEAD') {
    res.end();
    return true;
  }
  res.end(readFileSync(filePath));
  return true;
}

export function startNodeServer({ host = '0.0.0.0', port = 8787, dbPath, migrationsDir, staticDir, env = process.env } = {}) {
  const db = createSqliteD1(dbPath, migrationsDir);
  const staticRoot = staticDir && existsSync(staticDir) ? resolve(staticDir) : null;
  const workerEnv = {
    DB: db,
    APP_ORIGIN: env.APP_ORIGIN || 'https://dvesiz.github.io/chronos',
    JWT_SECRET: env.JWT_SECRET || '',
    RESEND_API_KEY: env.RESEND_API_KEY || '',
    RESEND_FROM_EMAIL: env.RESEND_FROM_EMAIL || '',
    ACCESS_TTL_SECONDS: env.ACCESS_TTL_SECONDS || '900',
    REFRESH_TTL_SECONDS: env.REFRESH_TTL_SECONDS || '2592000'
  };

  const server = http.createServer(async (req, res) => {
    try {
      const hostHeader = req.headers.host || `127.0.0.1:${port}`;
      const url = new URL(req.url || '/', `http://${hostHeader}`);
      const method = (req.method || 'GET').toUpperCase();
      const isApiRoute = url.pathname === '/health' || url.pathname.startsWith('/v1/');

      if (!isApiRoute && staticRoot && (method === 'GET' || method === 'HEAD')) {
        if (tryServeStatic(req, res, url, staticRoot)) return;
      }

      const headers = buildHeaders(req);
      let body;
      if (method !== 'GET' && method !== 'HEAD') {
        body = await readRequestBody(req);
      }
      const webReq = new Request(url.toString(), { method, headers, body });
      const webRes = await worker.fetch(webReq, workerEnv);

      res.statusCode = webRes.status;
      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'set-cookie') return;
        res.setHeader(key, value);
      });
      if (typeof webRes.headers.getSetCookie === 'function') {
        const cookies = webRes.headers.getSetCookie();
        if (cookies.length) res.setHeader('set-cookie', cookies);
      }
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    } catch (err) {
      if (err?.code === 'body_too_large') {
        res.statusCode = 413;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'body_too_large', message: 'body_too_large' }));
        return;
      }
      console.error(err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'internal_error', message: 'internal_error' }));
      } else {
        res.end();
      }
    }
  });

  const ready = new Promise((resolveReady, rejectReady) => {
    server.once('error', rejectReady);
    server.listen(port, host, () => {
      server.removeListener('error', rejectReady);
      resolveReady(server.address());
    });
  });

  const close = () => new Promise(resolveClose => {
    server.close(() => {
      db.close();
      resolveClose();
    });
  });

  return { server, db, ready, close };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url));
  const backendRoot = resolve(here, '..');
  loadEnvFile(join(backendRoot, '.env'));

  const host = process.env.HOST || '0.0.0.0';
  const port = Number(process.env.PORT || 8787);
  const dbPath = process.env.DB_PATH || join(backendRoot, 'data', 'chronos.db');
  const migrationsDir = process.env.MIGRATIONS_DIR || join(backendRoot, 'migrations');
  const staticDir = process.env.STATIC_DIR || '';

  const app = startNodeServer({ host, port, dbPath, migrationsDir, staticDir, env: process.env });
  app.ready.then(addr => {
    console.log(`chronos-api listening on http://${host}:${addr.port} (db: ${dbPath}${staticDir ? `, static: ${staticDir}` : ''})`);
  }).catch(err => {
    console.error('failed to start chronos-api:', err);
    process.exit(1);
  });

  const shutdown = () => {
    app.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

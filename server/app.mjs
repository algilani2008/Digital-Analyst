import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { limits, reportCsv, reportRows, summarize } from './analytics.mjs';
import { createMarketData } from './market-data.mjs';
import { billingService } from './billing.mjs';
import { projectWorkflow, workflowKind } from './project-workflow.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const migrations = ['001.sql', '002.sql', '003.sql', '004.sql', '005.sql', '006.sql'].map(file => readFileSync(new URL('./migrations/' + file, import.meta.url), 'utf8'));
const departments = new Set(JSON.parse(readFileSync(new URL('../assets/office-team.json', import.meta.url), 'utf8')).map(room => room.id));
const threeAssets = new Map(['three.module.js', 'three.core.js'].map(file => [
  'assets/three/' + file, 'node_modules/three/build/' + file
]));
const hashPassword = promisify(scrypt);
const digest = text => createHash('sha256').update(text).digest('hex');
const lifetime = 8 * 60 * 60 * 1000;
const require = createRequire(import.meta.url);
const idPattern = '[a-f0-9-]{36}';
const projectPath = new RegExp('^/api/projects/(' + idPattern + ')/analyses$');
const exportPath = new RegExp('^/api/analyses/(' + idPattern + ')/(csv|xlsx)$');
const publicPages = new Set(['index.html', '404.html', 'tools.html', 'systems.html', 'feasibility.html',
  'services.html', 'pricing.html', 'support.html', 'office.html', 'login.html', 'portal/index.html', 'portal/portal.js', 'admin/index.html', 'admin/admin.js',
  'workspace/index.html', 'workspace/billing.html', 'robots.txt', 'sitemap.xml']);
const demoPages = new Set(['login.html', 'portal/index.html', 'portal/portal.js', 'admin/index.html', 'admin/admin.js']);
const videoPaths = new Set(['assets/media/digital-world.mp4', 'assets/media/digital-world.webm']);
const captionsPath = 'assets/media/digital-world.en.vtt';
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt; charset=utf-8'
}));

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function authorizeOrigin(req, publicOrigin) {
  const origin = req.headers.origin;
  const expected = publicOrigin || 'http://' + req.headers.host;
  if ((origin && origin !== expected) || (!origin && req.headers['sec-fetch-site'] === 'cross-site')) {
    throw new RequestError(403, 'origin_denied');
  }
}

async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'json_required');
  }
  if (Number(req.headers['content-length']) > limits.bytes) throw new RequestError(413, 'body_too_large');
  let size = 0;
  const parts = [];
  // Keep the stream open long enough to deliver a 413 for chunked bodies.
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > limits.bytes) {
      req.resume();
      throw new RequestError(413, 'body_too_large');
    }
    parts.push(part);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new RequestError(400, 'invalid_json');
  }
}

function textField(value, size) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > size) {
    throw new RequestError(400, 'invalid_fields');
  }
  return value.trim();
}

function credentials(body, signup) {
  const email = textField(body.email, 254).toLowerCase();
  const { password } = body;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) || typeof password !== 'string' ||
      password.length > 128 || password.length < (signup ? 12 : 1)) {
    throw new RequestError(400, 'invalid_credentials');
  }
  return { email, password };
}

async function derive(password, salt) {
  return hashPassword(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
}

function cookie(value, age, secure) {
  const name = secure ? '__Host-dw_session' : 'dw_session';
  return name + '=' + value + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + age + (secure ? '; Secure' : '');
}

function videoRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const count = Number(match[2]);
    return count > 0 ? { start: Math.max(0, size - count), end: size - 1 } : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && end >= start ? { start, end } : null;
}

function staticFile(req, res, url, production) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let path;
  try { path = decodeURIComponent(url.pathname).replace(/^\//, ''); }
  catch { return false; }
  if (!path || path.endsWith('/')) path += 'index.html';
  if (production && demoPages.has(path)) {
    if (!path.endsWith('.html')) return false;
    res.writeHead(302, { Location:'/workspace/', 'Cache-Control':'no-store' });
    res.end();
    return true;
  }
  if (!videoPaths.has(path) && path !== captionsPath && !publicPages.has(path) && !/^(assets\/|data\/).+\.(?:css|js|json|svg|jpg|webp|png)$/i.test(path)) return false;
  if (path.split('/').some(part => part.startsWith('.'))) return false;
  const full = resolve(root, threeAssets.get(path) || path);
  if (!full.startsWith(resolve(root) + sep)) return false;
  let file;
  try { file = statSync(full); } catch { return false; }
  if (!file.isFile()) return false;
  const headers = { 'Content-Length': file.size, 'Content-Type': mime.get(extname(full)) || 'application/octet-stream' };
  let range;
  if (videoPaths.has(path)) {
    headers['Accept-Ranges'] = 'bytes';
    if (req.method === 'GET' && req.headers.range && !req.headers['if-range']) {
      range = videoRange(req.headers.range, file.size);
      if (!range) {
        res.writeHead(416, { ...headers, 'Content-Length': 0, 'Content-Range': 'bytes */' + file.size });
        res.end();
        return true;
      }
      headers['Content-Length'] = range.end - range.start + 1;
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${file.size}`;
    }
  }
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') res.end();
  else {
    const stream = createReadStream(full, range);
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy()).pipe(res);
  }
  return true;
}

export function createApp({ database = ':memory:', publicOrigin = '', billingConfig = process.env, marketConfig } = {}) {
  if (publicOrigin && new URL(publicOrigin).origin !== publicOrigin) throw new Error('Invalid APP_ORIGIN');
  const production = billingConfig.NODE_ENV === 'production';
  const secure = publicOrigin.startsWith('https://');
  if (production && !secure) throw new Error('Production requires an HTTPS APP_ORIGIN');
  if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec('BEGIN IMMEDIATE');
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > migrations.length) throw new Error('Unsupported database schema version');
    for (const migration of migrations.slice(version)) db.exec(migration);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }
  const market = createMarketData(db, marketConfig);
  const workflow = projectWorkflow(db, { json, readBody, RequestError, market });
  const billing = billingService(db, { json, readBody, RequestError }, billingConfig);
  const sessionPattern = secure ? /(?:^|;\s*)__Host-dw_session=([a-f0-9]{64})(?:;|$)/ : /(?:^|;\s*)dw_session=([a-f0-9]{64})(?:;|$)/;
  const tokenOf = req => req.headers.cookie?.match(sessionPattern)?.[1];
  const session = db.prepare('SELECT account_id FROM sessions WHERE hash = ? AND expires > ?');
  const account = db.prepare('SELECT id, email, password FROM accounts WHERE email = ?');
  const audit = db.prepare('INSERT INTO audit_events(account_id, action, created) VALUES (?, ?, ?)');

  function authenticate(req) {
    const token = tokenOf(req);
    const record = token && session.get(digest(token), Date.now());
    if (!record) throw new RequestError(401, 'login_required');
    return record.account_id;
  }

  function rateLimit(req, email, action) {
    const now = Date.now();
    db.prepare('DELETE FROM auth_attempts WHERE expires <= ?').run(now);
    const update = db.prepare(`INSERT INTO auth_attempts VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count`);
    const ip = digest(req.socket.remoteAddress || 'unknown');
    const accountKey = digest(ip + ':' + email);
    for (const [key, max] of [['ip:' + ip, 100], [action + ':' + accountKey, 10]]) {
      if (update.get(key, now + 15 * 60 * 1000).count > max) throw new RequestError(429, 'too_many_attempts');
    }
  }

  function beginSession(req, res, id) {
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    const prior = tokenOf(req);
    if (prior) db.prepare('DELETE FROM sessions WHERE hash = ?').run(digest(prior));
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), id, now + lifetime);
    res.setHeader('Set-Cookie', cookie(token, lifetime / 1000, secure));
  }

  async function api(req, res, url) {
    const { method } = req;
    const path = url.pathname;
    if (await billing.webhook(req, res, path)) return;
    if (method === 'POST') authorizeOrigin(req, publicOrigin);
    if (path === '/api/health' && method === 'GET') return json(res, 200, { ready: true });
    if ((path === '/api/signup' || path === '/api/login') && method === 'POST') {
      const signup = path === '/api/signup';
      const { email, password } = credentials(await readBody(req), signup);
      rateLimit(req, email, path);
      const existing = account.get(email);
      const [salt, saved] = existing?.password.split(':') || [randomBytes(16).toString('hex'), ''];
      const key = await derive(password, salt);
      const now = Date.now();
      let id = existing?.id;
      if (signup) {
        id = randomUUID();
        const created = db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
          .run(id, email, salt + ':' + key.toString('hex'), now);
        if (!created.changes) throw new RequestError(409, 'account_exists');
        audit.run(id, 'account.created', now);
      } else if (!existing || !timingSafeEqual(key, Buffer.from(saved, 'hex'))) {
        throw new RequestError(401, 'invalid_credentials');
      }
      beginSession(req, res, id);
      audit.run(id, 'session.started', now);
      return json(res, signup ? 201 : 200, { email });
    }

    const owner = authenticate(req);
    if (await billing.route(req, res, path, owner)) return;
    if (path === '/api/logout' && method === 'POST') {
      await readBody(req);
      db.prepare('DELETE FROM sessions WHERE hash = ?').run(digest(tokenOf(req)));
      res.setHeader('Set-Cookie', cookie('', 0, secure));
      audit.run(owner, 'session.ended', Date.now());
      return json(res, 200, {});
    }
    if (path === '/api/workspace' && method === 'GET') {
      const { email } = db.prepare('SELECT email FROM accounts WHERE id = ?').get(owner);
      const projects = db.prepare('SELECT id, name, department, brief FROM projects WHERE account_id = ? ORDER BY created DESC, rowid DESC').all(owner);
      return json(res, 200, { email, limits, projects });
    }
    if (path === '/api/projects' && method === 'POST') {
      const input = await readBody(req);
      const name = textField(input.name, 100);
      const department = input.department ?? null;
      const brief = input.brief == null ? null : textField(input.brief, 1200);
      if ((department !== null || brief !== null) && (!departments.has(department) || !brief)) {
        throw new RequestError(400, 'invalid_fields');
      }
      const id = randomUUID();
      const now = Date.now();
      let kind;
      try { kind = workflowKind(input.kind); }
      catch { throw new RequestError(400, 'invalid_fields'); }
      const created = workflow.createProject(owner, { id, name, department, brief, kind, now, limit: limits.projects });
      if (!created.changes) throw new RequestError(409, 'quota_exceeded');
      audit.run(owner, department ? 'project.brief_recorded' : 'project.created', now);
      return json(res, 201, { id, name, department, brief });
    }
    if (await workflow.route(req, res, path, owner)) return;
    const project = path.match(projectPath)?.[1];
    if (project && (method === 'GET' || method === 'POST')) {
      if (!db.prepare('SELECT 1 FROM projects WHERE id = ? AND account_id = ?').get(project, owner)) {
        throw new RequestError(404, 'not_found');
      }
      if (method === 'GET') {
        const rows = db.prepare(`SELECT id, name, report, created FROM analyses WHERE account_id = ? AND project_id = ?
          ORDER BY created DESC, rowid DESC`).all(owner, project);
        return json(res, 200, rows.map(row => ({ ...row, report: JSON.parse(row.report) })));
      }
      const body = await readBody(req);
      const name = textField(body.name, 140);
      let report;
      try { report = summarize(body.rows, { ordered: body.ordered === true }); }
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw new RequestError(400, error.message);
      }
      const id = randomUUID();
      const now = Date.now();
      const created = db.prepare(`INSERT INTO analyses SELECT ?, ?, ?, ?, ?, ?
        WHERE (SELECT count(*) FROM analyses WHERE account_id = ?) < ?`)
        .run(id, owner, project, name, JSON.stringify(report), now, owner, limits.analyses);
      if (!created.changes) throw new RequestError(409, 'quota_exceeded');
      audit.run(owner, 'analysis.created', now);
      return json(res, 201, { id, name, report, created: now });
    }
    const exported = path.match(exportPath);
    if (exported && method === 'GET') {
      const row = db.prepare('SELECT report FROM analyses WHERE id = ? AND account_id = ?').get(exported[1], owner);
      if (!row) throw new RequestError(404, 'not_found');
      const report = JSON.parse(row.report);
      const language = url.searchParams.get('lang');
      if (exported[2] === 'csv') {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="analysis.csv"'
        });
        return res.end(reportCsv(report, language));
      }
      const xlsx = require('../assets/vendor/xlsx-0.20.3.full.min.js');
      const book = xlsx.utils.book_new();
      const sheet = xlsx.utils.aoa_to_sheet(reportRows(report, language));
      xlsx.utils.book_append_sheet(book, sheet, language === 'ar' ? 'ملخص التحليل' : 'Analysis summary');
      book.Workbook = { Views: [{ RTL: language === 'ar' }] };
      const output = Buffer.from(xlsx.write(book, { type: 'array', bookType: 'xlsx' }));
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="analysis.xlsx"'
      });
      return res.end(output);
    }
    throw new RequestError(404, 'not_found');
  }

  const server = createServer({ requestTimeout: 30000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store');
        return await api(req, res, url);
      }
      if (!staticFile(req, res, url, production)) json(res, 404, { error: 'not_found' });
    } catch (error) {
      if (error instanceof RequestError) return json(res, error.status, { error: error.message });
      console.error(error.name, error.code || 'internal_error');
      return json(res, 500, { error: 'server_error' });
    }
  });
  let marketTimer;
  if (marketConfig?.autoRefresh ?? process.env.MARKET_AUTO_REFRESH === 'on') {
    server.on('listening', () => {
      market.refresh();
      marketTimer = setInterval(market.refresh, 60 * 60 * 1000);
      marketTimer.unref();
    });
  }
  server.on('close', async () => {
    clearInterval(marketTimer);
    await market.idle();
    db.close();
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const publicOrigin = process.env.APP_ORIGIN || '';
  createApp({ database: process.env.DATABASE_PATH || '.storage/world.sqlite', publicOrigin })
    .listen(port, host, () => console.log('Digital World listening on ' + host + ':' + port));
}

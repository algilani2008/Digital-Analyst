import { randomUUID } from 'node:crypto';
import { generateStudy, studyKinds, studyOptions } from './project-study.mjs';

const projectRoute = /^\/api\/projects\/([a-f0-9-]{36})\/workflow(?:\/(study|files|market)(?:\/([a-f0-9-]{36}))?)?$/;
const maxFileBytes = 700 * 1024;
const projectFileLimit = 5;
const accountByteLimit = 20 * 1024 * 1024;

function decodeFile(input) {
  if (typeof input.name !== 'string' || input.name.length > 120 ||
      /[\u0000-\u001f\u007f/\\]/u.test(input.name) || !/\.(?:pdf|xlsx|csv|json)$/i.test(input.name)) {
    throw new RangeError('invalid_file');
  }
  if (typeof input.contents !== 'string' || input.contents.length > Math.ceil(maxFileBytes / 3) * 4 ||
      !/^[a-z0-9+/]+={0,2}$/i.test(input.contents) || input.contents.length % 4 !== 0) {
    throw new RangeError('invalid_file');
  }
  const bytes = Buffer.from(input.contents, 'base64');
  if (!bytes.length || bytes.length > maxFileBytes || bytes.toString('base64') !== input.contents) throw new RangeError('invalid_file');
  const ext = input.name.split('.').pop().toLowerCase();
  if (ext === 'pdf' && bytes.subarray(0, 5).toString() !== '%PDF-') throw new RangeError('invalid_file');
  if (ext === 'xlsx' && bytes.subarray(0, 4).toString('hex') !== '504b0304') throw new RangeError('invalid_file');
  if (ext === 'csv' || ext === 'json') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (text.includes('\u0000')) throw new Error();
      if (ext === 'json') JSON.parse(text);
    } catch { throw new RangeError('invalid_file'); }
  }
  return { name: input.name, bytes };
}

function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function projectWorkflow(db, { json, readBody, RequestError, market }) {
  const record = db.prepare('SELECT kind, report FROM project_workflows WHERE account_id = ? AND project_id = ?');
  const log = db.prepare('INSERT INTO project_handoffs(project_id,account_id,department,action,detail,created) VALUES(?,?,?,?,?,?)');
  const files = db.prepare(`SELECT id, name, length(bytes) AS size, created
    FROM project_files WHERE account_id = ? AND project_id = ? ORDER BY created, rowid`);

  function initialize(id, owner, kind, now) {
    db.prepare('INSERT INTO project_workflows(project_id, account_id, kind, created) VALUES (?, ?, ?, ?)')
      .run(id, owner, kind, now);
    log.run(id, owner, 'management', 'received', null, now);
  }

  function createProject(owner, { id, name, department, brief, kind, now, limit }) {
    return transaction(db, () => {
      const created = db.prepare(`INSERT INTO projects (id, account_id, name, created, department, brief)
        SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM projects WHERE account_id = ?) < ?`)
        .run(id, owner, name, now, department, brief, owner, limit);
      if (created.changes && brief) initialize(id, owner, kind, now);
      return created;
    });
  }

  async function route(req, res, pathname, owner) {
    const match = pathname.match(projectRoute);
    if (!match) return false;
    const [, project, action, file] = match;
    const current = record.get(owner, project);
    if (!current) throw new RequestError(404, 'not_found');
    if (req.method === 'GET' && !action) {
      const handoffs = db.prepare(`SELECT department, action, detail, created FROM project_handoffs
        WHERE account_id = ? AND project_id = ? ORDER BY id`).all(owner, project);
      json(res, 200, { kind: current.kind, report: current.report ? JSON.parse(current.report) : null,
        market: market.current(), handoffs, files: files.all(owner, project), options: studyOptions, maxFileBytes });
      return true;
    }
    if (req.method === 'POST' && action === 'market' && !file) {
      await readBody(req);
      json(res, 200, await market.refresh());
      return true;
    }
    if (req.method === 'POST' && action === 'study' && !file) {
      const input = await readBody(req);
      let report;
      try { report = generateStudy(input, current.kind); }
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw new RequestError(400, 'invalid_fields');
      }
      const now = Date.now();
      transaction(db, () => {
        db.prepare('UPDATE project_workflows SET report = ? WHERE account_id = ? AND project_id = ?')
          .run(JSON.stringify({ ...report, market: market.current(), generated: now }), owner, project);
        log.run(project, owner, 'studies', 'study_ready', null, now);
        if (report.website.length) log.run(project, owner, 'web', 'website_plan', null, now);
        if (report.marketing.length) log.run(project, owner, 'marketing', 'marketing_plan', null, now);
        log.run(project, owner, 'quality', 'review_checklist', null, now);
        log.run(project, owner, 'management', 'awaiting_review', null, now);
      });
      json(res, 200, { saved: true });
      return true;
    }
    if (req.method === 'POST' && action === 'files' && !file) {
      const input = await readBody(req);
      let document;
      try { document = decodeFile(input); }
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw new RequestError(400, error.message);
      }
      const id = randomUUID();
      const now = Date.now();
      transaction(db, () => {
        const count = db.prepare('SELECT count(*) AS count FROM project_files WHERE account_id = ? AND project_id = ?').get(owner, project).count;
        const bytes = db.prepare('SELECT coalesce(sum(length(bytes)), 0) AS bytes FROM project_files WHERE account_id = ?').get(owner).bytes;
        if (count >= projectFileLimit || bytes + document.bytes.length > accountByteLimit) throw new RequestError(409, 'quota_exceeded');
        db.prepare('INSERT INTO project_files VALUES (?, ?, ?, ?, ?, ?)').run(id, project, owner, document.name, document.bytes, now);
        log.run(project, owner, 'management', 'file_received', document.name, now);
      });
      json(res, 201, { id, name: document.name, size: document.bytes.length, created: now });
      return true;
    }
    if (req.method === 'GET' && action === 'files' && file) {
      const item = db.prepare('SELECT name, bytes FROM project_files WHERE account_id = ? AND project_id = ? AND id = ?').get(owner, project, file);
      if (!item) throw new RequestError(404, 'not_found');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(item.name.toWellFormed()).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16)),
        'Content-Length': item.bytes.length
      });
      res.end(item.bytes);
      return true;
    }
    throw new RequestError(404, 'not_found');
  }
  return { createProject, route };
}

export function workflowKind(value) {
  if (value == null) return 'complete';
  if (!studyKinds.includes(value)) throw new RangeError();
  return value;
}

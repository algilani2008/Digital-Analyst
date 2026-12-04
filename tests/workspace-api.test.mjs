import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createApp } from '../server/app.mjs';

async function serve(t, options) {
  const server = createApp(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    if (server.listening) return new Promise(resolve => server.close(resolve));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    server,
    request: (path, { body, cookie, headers, redirect } = {}) => fetch(base + path, {
      redirect,
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  };
}

const passphrase = 'Example-testing-2026';

async function signup(request, email) {
  const response = await request('/api/signup', { body: { email, password: passphrase } });
  assert.equal(response.status, 201);
  const header = response.headers.get('set-cookie');
  assert.match(header, /HttpOnly; SameSite=Strict; Path=\//);
  return header.split(';')[0];
}

test('creates an account, restores project analysis from a backup, isolates accounts, exports and revokes the session', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'digital-world-'));
  const options = { database: join(directory, 'integration.sqlite') };
  const first = await serve(t, options);
  const { request } = first;
  assert.equal((await request('/api/workspace')).status, 401);
  const cookie = await signup(request, 'one@example.test');
  const other = await signup(request, 'two@example.test');
  const duplicate = await request('/api/signup', { body: { email: 'ONE@EXAMPLE.TEST', password: passphrase } });
  assert.equal(duplicate.status, 409);
  assert.equal((await request('/api/login', { body: { email: 'one@example.test', password: 'wrong' } })).status, 401);
  assert.equal((await request('/api/workspace', { cookie: 'dw_session=' + '0'.repeat(64) })).status, 401);
  const rejected = await request('/api/projects', { body: { name: 'Outside' }, cookie, headers: { Origin: 'https://other.example' } });
  assert.equal(rejected.status, 403);
  const created = await request('/api/projects', { body: { name: 'المبيعات' }, cookie });
  assert.equal(created.status, 201);
  const project = await created.json();
  const path = '/api/projects/' + project.id + '/analyses';
  const input = { name: 'sales.csv', rows: [['الفرع', 'Revenue'], ['Olaya', 30], ['Malaz', 50]] };
  const forbiddenRead = await request(path, { cookie: other });
  assert.equal(forbiddenRead.status, 404);
  assert.equal((await request(path, { body: input, cookie: other })).status, 404);
  const analysis = await request(path, { body: input, cookie });
  assert.equal(analysis.status, 201);
  const { id, report } = await analysis.json();
  assert.equal(report.columns[1].average, 40);
  const csvPath = '/api/analyses/' + id + '/csv?lang=ar';
  assert.equal((await request(csvPath, { cookie: other })).status, 404);
  assert.equal((await request(csvPath)).status, 401);

  const restoredPath = join(directory, 'restored.sqlite');
  const connection = new DatabaseSync(options.database);
  try {
    await backup(connection, restoredPath);
  } finally {
    connection.close();
  }
  await new Promise(resolve => first.server.close(resolve));
  const second = await serve(t, { database: restoredPath });
  try {
    const saved = await second.request(path, { cookie });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json())[0].id, id);
    const csv = await second.request(csvPath, { cookie });
    assert.match(csv.headers.get('content-disposition'), /^attachment/);
    assert.match(await csv.text(), /"Revenue","0","2","30","50","80","40"/);
    const login = await second.request('/api/login', { cookie, body: { email: 'one@example.test', password: passphrase } });
    assert.equal(login.status, 200);
    const nextCookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await second.request('/api/workspace', { cookie })).status, 401);
    assert.equal((await second.request('/api/logout', { body: {}, cookie: nextCookie })).status, 200);
    assert.equal((await second.request(path, { cookie: nextCookie })).status, 401);
  } finally {
    await new Promise(resolve => second.server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

test('enforces limits, content type and private file serving', async t => {
  const { request } = await serve(t);
  const cookie = await signup(request, 'quota@example.test');
  for (let i = 0; i < 10; i++) {
    assert.equal((await request('/api/projects', { body: { name: 'Project ' + i }, cookie })).status, 201);
  }
  assert.equal((await request('/api/projects', { body: { name: 'Project 11' }, cookie })).status, 409);
  assert.equal((await request('/api/projects', { body: { name: 'A' }, cookie, headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await request('/api/projects', { body: { name: 'A'.repeat(1024 * 1024) }, cookie })).status, 413);
  const workspace = await request('/api/workspace', { cookie });
  assert.equal(workspace.headers.get('cache-control'), 'no-store');
  assert.equal((await workspace.json()).projects.length, 10);
  for (const path of ['/.storage/world.sqlite', '/server/app.mjs', '/AGENTS.md', '/.git/config']) {
    assert.equal((await request(path)).status, 404);
  }
});

test('sets a secure cookie for HTTPS and throttles repeated signup attempts', async t => {
  const { request } = await serve(t, { publicOrigin: 'https://preview.example' });
  const cookie = await signup(request, 'limited@example.test');
  assert.match(cookie, /^__Host-dw_session=/);
  for (let i = 0; i < 9; i++) {
    assert.equal((await request('/api/signup', { body: { email: 'limited@example.test', password: passphrase } })).status, 409);
  }
  assert.equal((await request('/api/signup', { body: { email: 'limited@example.test', password: passphrase } })).status, 429);
});

test('production requires HTTPS and routes legacy demo pages to the real workspace', async t => {
  const billingConfig = { NODE_ENV:'production', BILLING_SANDBOX:'on' };
  assert.throws(() => createApp({billingConfig}), /requires an HTTPS APP_ORIGIN/);
  assert.throws(() => createApp({billingConfig,publicOrigin:'http://preview.example'}), /requires an HTTPS APP_ORIGIN/);
  const {request} = await serve(t,{billingConfig,publicOrigin:'https://preview.example'});
  for (const path of ['/login.html','/admin/','/portal/']) {
    const response = await request(path,{redirect:'manual'});
    assert.equal(response.status,302);
    assert.equal(response.headers.get('location'),'/workspace/');
    assert.equal(response.headers.get('strict-transport-security'),'max-age=31536000');
  }
  assert.equal((await request('/admin/admin.js')).status,404);
  assert.equal((await request('/workspace/')).status,200);
  const response = await request('/api/signup',{body:{email:'production@example.test',password:passphrase}});
  assert.equal(response.status,201);
  const session = response.headers.get('set-cookie');
  assert.match(session,/^__Host-dw_session=.*; Secure$/);
  const status = await (await request('/api/billing',{cookie:session.split(';')[0]})).json();
  assert.equal(status.sandbox,false);
});

test('migrates existing projects and keeps office briefs private to their account', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'digital-world-v1-'));
  const database = join(directory, 'legacy.sqlite');
  const legacy = new DatabaseSync(database);
  const created = Date.now();
  const session = '1'.repeat(64);
  const { createHash } = await import('node:crypto');
  try {
    legacy.exec(await readFile(new URL('../server/migrations/001.sql', import.meta.url), 'utf8'));
    legacy.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?)').run('legacy-owner', 'legacy@example.test', 'legacy-test-password', created);
    legacy.prepare('INSERT INTO projects VALUES (?, ?, ?, ?)').run('old-project', 'legacy-owner', 'Older project', created);
    legacy.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(
      createHash('sha256').update(session).digest('hex'), 'legacy-owner', created + 60000
    );
  } finally {
    legacy.close();
  }
  const { server, request } = await serve(t, { database });
  const cookie = 'dw_session=' + session;
  try {
    const before = await request('/api/workspace', { cookie });
    assert.deepEqual((await before.json()).projects, [
      { id: 'old-project', name: 'Older project', department: null, brief: null }
    ]);
    const invalid = await request('/api/projects', { cookie, body: { name: 'Example', brief: 'Some goal', department: 'unknown' } });
    assert.equal(invalid.status, 400);
    const body = { name: 'Project from the office', department: 'analytics', brief: 'Compare store sales.' };
    const response = await request('/api/projects', { body, cookie });
    assert.equal(response.status, 201);
    const mine = await request('/api/workspace', { cookie });
    assert.ok((await mine.json()).projects.some(project => project.brief === body.brief));
    const other = await signup(request, 'other-office@example.test');
    const theirs = await request('/api/workspace', { cookie: other });
    assert.deepEqual((await theirs.json()).projects, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

test('tracks manager intake, protects attachments, and records actual automated deliverables', async t => {
  const { request } = await serve(t);
  const cookie = await signup(request, 'manager-workflow@example.test');
  const other = await signup(request, 'outside-workflow@example.test');
  const creation = await request('/api/projects', {
    cookie, body: { name:'Riyadh cafe', department:'studies', brief:'Compare a shop and office', kind:'complete' }
  });
  assert.equal(creation.status, 201);
  const project = await creation.json();
  const path = '/api/projects/' + project.id + '/workflow';
  const initial = await request(path, { cookie });
  assert.deepEqual((await initial.json()).handoffs.map(({ department, action }) => [department,action]), [['management','received']]);
  assert.equal((await request(path, { cookie: other })).status, 404);
  const contents = Buffer.from('Item,Price\nCoffee,18\n');
  const added = await request(path + '/files', { cookie, body: { name:'مبيعات.csv', contents:contents.toString('base64') } });
  assert.equal(added.status, 201);
  const file = await added.json();
  const fetched = await request(path + '/files/' + file.id, { cookie });
  assert.equal(fetched.status, 200);
  assert.match(fetched.headers.get('content-disposition'), /^attachment/);
  assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), contents);
  assert.equal((await request(path + '/files/' + file.id, { cookie:other })).status, 404);
  const draft = await request(path + '/study', { cookie, body:{
    activity:'rest', city:'الرياض', district:'العليا', rentType:'shop', area:60, monthlyRent:10000, dailyOrders:50,
    price:40, variableRate:25, fixedCosts:15000
  }});
  assert.equal(draft.status, 200);
  const latest = await (await request(path, { cookie })).json();
  assert.equal(latest.report.financial.scenarios[1].operatingResult, 20000);
  assert.deepEqual(latest.handoffs.map(event => event.action),
    ['received','file_received','study_ready','website_plan','marketing_plan','review_checklist','awaiting_review']);
});

test('refreshes a public indicator once and pins it to private study snapshots', async t => {
  let calls = 0;
  let time = Date.UTC(2026, 11, 4);
  let value = 2.04;
  const {request} = await serve(t, {marketConfig:{
    now:() => time,
    transport:async url => {
      calls++;
      assert.equal(new URL(url).origin,'https://api.worldbank.org');
      if (value == null) return new Response('',{status:503});
      return Response.json([{}, [
        {countryiso3code:'SAU', indicator:{id:'FP.CPI.TOTL.ZG'}, date:'2026', value:null},
        {countryiso3code:'SAU', indicator:{id:'FP.CPI.TOTL.ZG'}, date:'2025', value}
      ]]);
    }
  }});
  const cookie = await signup(request,'market-owner@example.test');
  const outsider = await signup(request,'market-outsider@example.test');
  const project = await (await request('/api/projects',{cookie,body:{name:'Market study',department:'management',brief:'Annual context'}})).json();
  const path = '/api/projects/' + project.id + '/workflow';
  const refresh = session => request(path + '/market',{cookie:session,body:{}});
  assert.equal((await refresh(outsider)).status,404);
  assert.equal(calls,0);
  const [first, second] = await Promise.all([refresh(cookie),refresh(cookie)]);
  const market = await first.json();
  assert.deepEqual(await second.json(),market);
  assert.equal(calls,1);
  assert.equal(market.period,'2025');
  assert.equal(market.fetchedAt,time);
  assert.equal(market.value,2.04);
  assert.equal((await request(path + '/study',{cookie,body:{}})).status,200);
  time += 25 * 60 * 60 * 1000;
  value = null;
  const stale = await (await refresh(cookie)).json();
  assert.equal(stale.status,'stale');
  assert.equal(stale.value,2.04);
  assert.equal(stale.fetchedAt,market.fetchedAt);
  assert.equal(calls,2);
  await refresh(cookie);
  assert.equal(calls,2);
  time += 6 * 60 * 1000;
  value = 2.2;
  assert.equal((await (await refresh(cookie)).json()).value,2.2);
  const saved = await (await request(path,{cookie})).json();
  assert.equal(saved.report.market.value,2.04);
  assert.equal(saved.market.value,2.2);
});

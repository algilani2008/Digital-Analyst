import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../server/app.mjs';
import { nextTerm } from '../server/billing-catalog.mjs';
import { createAssistant } from '../server/assistant-provider.mjs';

const signingFixture = 'sandbox-fixture-signature';

async function serve(t, config = { NODE_ENV:'test', SANDBOX_WEBHOOK_SECRET:signingFixture }) {
  const app = createApp({ billingConfig:config });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => new Promise(resolve => app.close(resolve)));
  const base = 'http://127.0.0.1:' + app.address().port;
  return (path, { body, cookie, extra } = {}) => fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { Cookie:cookie } : {}), ...(body ? {'Content-Type':'application/json'} : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function signup(request, email) {
  const response = await request('signup', { body:{ email,password:randomUUID() } });
  assert.equal(response.status, 201);
  return response.headers.get('set-cookie').split(';')[0];
}

async function order(request, cookie, sku, cycle, requestId = randomUUID()) {
  const response = await request('billing/orders', { cookie, body:{ sku,cycle,requestId } });
  assert.equal(response.status, 201);
  return response.json();
}

const simulate = (request, cookie, id, state) => request('billing/orders/' + id + '/simulate', { cookie, body:{state} });
const getBilling = async (request, cookie) => (await request('billing',{cookie})).json();

test('sandbox uses catalog prices, handles callback replay, protects ownership and records renewal and cancellation', async t => {
  const request = await serve(t);
  const cookie = await signup(request, 'billing-owner@example.test');
  const outsider = await signup(request, 'billing-other@example.test');
  assert.equal((await getBilling(request,cookie)).wallet.included,10);
  const idempotency = randomUUID();
  const first = await order(request,cookie,'starter','monthly',idempotency);
  assert.equal(first.halalas,7900);
  assert.equal((await order(request,cookie,'starter','monthly',idempotency)).id,first.id);
  assert.equal((await simulate(request,outsider,first.id,'paid')).status,404);
  const event={orderId:first.id,state:'paid'};
  const forged = await request('billing/webhook',{body:event,extra:{'x-sandbox-signature':'f'.repeat(64)}});
  assert.equal(forged.status,403);
  const signature=createHmac('sha256',signingFixture).update(first.id+':paid').digest('hex');
  const webhook = () => request('billing/webhook',{body:event,extra:{'x-sandbox-signature':signature}});
  assert.equal((await webhook()).status,200);
  assert.equal((await webhook()).status,200);
  const firstWallet=(await getBilling(request,cookie)).wallet;
  assert.equal(firstWallet.included,100);
  const failed = await order(request,cookie,'topup-100','topup');
  assert.equal((await simulate(request,cookie,failed.id,'failed')).status,200);
  assert.equal((await getBilling(request,cookie)).wallet.topup,0);
  const topup = await order(request,cookie,'topup-100','topup');
  assert.equal((await simulate(request,cookie,topup.id,'paid')).status,200);
  assert.equal((await simulate(request,cookie,topup.id,'paid')).status,200);
  assert.equal((await getBilling(request,cookie)).wallet.topup,100);
  const renewal = await order(request,cookie,'starter','monthly');
  assert.equal((await simulate(request,cookie,renewal.id,'paid')).status,200);
  const renewed=(await getBilling(request,cookie)).wallet;
  assert.equal(renewed.expires,nextTerm(firstWallet.expires,'monthly'));
  assert.equal(renewed.included,200);
  assert.equal((await request('billing/cancel',{cookie,body:{}})).status,200);
  assert.equal((await getBilling(request,cookie)).wallet.canceled,1);
  assert.equal((await getBilling(request,outsider)).wallet.topup,0);
});

test('mock assistant requires project ownership, meters repeat requests once and stops at zero balance', async t => {
  const request = await serve(t);
  const cookie = await signup(request,'assistant-owner@example.test');
  const outsider = await signup(request,'assistant-other@example.test');
  const project = await (await request('projects',{cookie,body:{name:'Assistant fixture'}})).json();
  const body = { projectId:project.id, question:'What should I check in the study?', language:'en', requestId:randomUUID() };
  assert.equal((await request('billing/assistant',{cookie:outsider,body})).status,404);
  const ask = () => request('billing/assistant',{cookie,body});
  const first=await ask();
  assert.equal(first.status,200);
  assert.equal((await first.json()).mode,'mock');
  assert.equal((await ask()).status,200);
  assert.equal((await getBilling(request,cookie)).wallet.included,9);
  for (let i=0;i<9;i++) {
    assert.equal((await request('billing/assistant',{cookie,body:{...body,requestId:randomUUID()}})).status,200);
  }
  const exceeded = await request('billing/assistant',{cookie,body:{...body,requestId:randomUUID()}});
  assert.equal(exceeded.status,409);
  assert.equal((await exceeded.json()).error,'credits_exhausted');
});

test('calendar terms and annual sandbox purchase grant the catalog credits', async t => {
  assert.equal(new Date(nextTerm(Date.UTC(2026,0,31),'monthly')).toISOString(),'2026-02-28T00:00:00.000Z');
  const request = await serve(t);
  const cookie = await signup(request,'annual@example.test');
  const annual=await order(request,cookie,'growth','annual');
  assert.equal(annual.halalas,179000);
  assert.equal((await simulate(request,cookie,annual.id,'paid')).status,200);
  assert.equal((await getBilling(request,cookie)).wallet.included,4800);
});

test('the provider adapter is opt-in, sends only requested context, and distinguishes quota errors', async () => {
  const env={ AI_PROVIDER:'openai', OPENAI_API_KEY:'unit-test-secret-fixture', AI_ALLOWED_ACCOUNTS:'owner', AI_DAILY_REQUEST_LIMIT:'8' };
  const service = createAssistant(env, async (url, options) => {
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body = JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.equal(body.max_output_tokens,500);
    assert.deepEqual(JSON.parse(body.input),{language:'ar',question:'قارن المفروض',aggregateStudy:{revenue:60000}});
    return Response.json({output:[{type:'message',content:[{type:'output_text',text:'راجع افتراض حجم الطلب.'}]}],usage:{input_tokens:110,output_tokens:24}});
  });
  assert.equal(service.providerFor('outsider'),'mock');
  assert.equal(service.providerFor('owner'),'openai');
  assert.equal(service.ceiling,8);
  assert.deepEqual(await service.answer('openai',{question:'قارن المفروض',context:{revenue:60000},language:'ar'}),
    {text:'راجع افتراض حجم الطلب.',inputTokens:110,outputTokens:24});
  const exhausted = createAssistant(env, () => Promise.resolve(Response.json({error:{code:'insufficient_quota'}},{status:429})));
  await assert.rejects(exhausted.answer('openai',{question:'Compare',context:{},language:'en'}), {code:'provider_credit'});
  assert.equal(createAssistant({...env,OPENAI_API_KEY:''}).providerFor('owner'),'unavailable');
});

test('provider failures restore a held credit without prompting the provider to retry', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const { billingService } = await import('../server/billing.mjs');
  const direct = new DatabaseSync(':memory:');
  try {
    for (const revision of ['001','002','003','004']) direct.exec(readFileSync(new URL('../server/migrations/' + revision + '.sql',import.meta.url),'utf8'));
    const owner = randomUUID();
    const projectId = randomUUID();
    direct.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?)').run(owner,'fixture@example.test','fixture-hash',Date.now());
    direct.prepare('INSERT INTO projects(id,account_id,name,created) VALUES (?, ?, ?, ?)').run(projectId,owner,'Example',Date.now());
    class RequestError extends Error {
      constructor(status, code) { super(code); this.status=status; }
    }
    let externalCalls=0;
    const service=billingService(direct,{
      json:(sink,status,body)=>Object.assign(sink,{status,body}), readBody:req=>req.body, RequestError
    },{
      AI_PROVIDER:'openai', OPENAI_API_KEY:'fixture-placeholder', AI_ALLOWED_ACCOUNTS:owner, AI_DAILY_REQUEST_LIMIT:'1'
    },async () => {
      externalCalls++;
      return Response.json({error:{code:'credit_balance_exhausted'}},{status:429});
    });
    const requestId=randomUUID();
    const input={ projectId,requestId,question:'Check the study.',consent:true };
    await assert.rejects(service.route({method:'POST',body:{...input,consent:false}},{},'/api/billing/assistant',owner), /consent_required/);
    await assert.rejects(service.route({method:'POST',body:input},{},'/api/billing/assistant',owner), /provider_credit/);
    await assert.rejects(service.route({method:'POST',body:input},{},'/api/billing/assistant',owner), /request_already_used/);
    await assert.rejects(service.route({method:'POST',body:{...input,requestId:randomUUID()}},{},'/api/billing/assistant',owner), /provider_daily_limit/);
    const output = {};
    await service.route({method:'GET'},output,'/api/billing',owner);
    assert.equal(externalCalls,1);
    assert.equal(output.body.wallet.included,10);
    assert.equal(output.body.usage[0].state,'failed');
  } finally { direct.close(); }
});

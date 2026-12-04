import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createAssistant, ProviderError } from './assistant-provider.mjs';
import { itemFor, nextTerm, plans, topups } from './billing-catalog.mjs';

const day = 24 * 60 * 60 * 1000;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const orderPath = /^\/api\/billing\/orders\/([0-9a-f-]{36})\/simulate$/i;
const results = new Set(['paid', 'failed']);
const isUuid = value => typeof value === 'string' && uuid.test(value);

function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function billingService(db, { json, readBody, RequestError }, env = process.env, transport = fetch) {
  const sandbox = env.NODE_ENV !== 'production' && env.BILLING_SANDBOX !== 'off';
  const webhookKey = env.SANDBOX_WEBHOOK_SECRET || randomBytes(32);
  const assistant = createAssistant(env, transport);
  const loadWallet = db.prepare('SELECT plan, cycle, included, topup, term_id, expires, canceled FROM billing_wallets WHERE account_id = ?');
  const findOrder = db.prepare('SELECT id, account_id, sku, cycle, halalas, credits, state, created, settled FROM billing_orders WHERE id = ?');
  const findRequest = db.prepare('SELECT * FROM ai_requests WHERE account_id = ? AND request_id = ?');

  function wallet(owner, now = Date.now()) {
    db.prepare(`INSERT INTO billing_wallets(account_id, term_id, expires) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO NOTHING`).run(owner, randomUUID(), now + 14 * day);
    const current = loadWallet.get(owner);
    if (current.expires <= now && current.included) {
      db.prepare('UPDATE billing_wallets SET included = 0 WHERE account_id = ?').run(owner);
      current.included = 0;
    }
    return current;
  }

  function requireSandbox() {
    if (!sandbox) throw new RequestError(409, 'sandbox_unavailable');
  }

  function conflicts(current, sku, cycle, now) {
    return cycle !== 'topup' && current.plan !== 'trial' && current.expires > now &&
      (current.plan !== sku || current.cycle !== cycle);
  }

  function publicOrder(order) {
    const { id, sku, cycle, halalas, credits, state, created, settled } = order;
    return { id, sku, cycle, halalas, credits, state, created, settled };
  }

  function signature(event) {
    return createHmac('sha256', webhookKey).update(event.orderId + ':' + event.state).digest();
  }

  function settlePayment(event, provided) {
    const { orderId, state } = event;
    if (!isUuid(orderId) || !results.has(state) || typeof provided !== 'string' || !/^[a-f0-9]{64}$/i.test(provided)) {
      throw new RequestError(403, 'invalid_signature');
    }
    if (!timingSafeEqual(signature(event), Buffer.from(provided, 'hex'))) throw new RequestError(403, 'invalid_signature');
    return transaction(db, () => {
      const order = findOrder.get(orderId);
      if (!order) throw new RequestError(404, 'not_found');
      if (order.state === state) return publicOrder(order);
      if (order.state !== 'pending') throw new RequestError(409, 'order_already_closed');
      const now = Date.now();
      const owner = order.account_id;
      if (state === 'paid') {
        const current = wallet(owner, now);
        if (conflicts(current, order.sku, order.cycle, now)) throw new RequestError(409, 'active_plan_conflict');
        if (order.cycle === 'topup') {
          db.prepare('UPDATE billing_wallets SET topup = topup + ? WHERE account_id = ?').run(order.credits, owner);
        } else {
          const extension = current.plan === order.sku && current.cycle === order.cycle && current.expires > now;
          const expires = nextTerm(extension ? current.expires : now, order.cycle);
          db.prepare(`UPDATE billing_wallets SET plan=?, cycle=?, included=?, term_id=?, expires=?, canceled=0
            WHERE account_id=?`).run(order.sku, order.cycle, order.credits + (extension ? current.included : 0),
            extension ? current.term_id : randomUUID(), expires, owner);
        }
      }
      db.prepare('UPDATE billing_orders SET state=?, settled=? WHERE id=?').run(state, now, orderId);
      return publicOrder(findOrder.get(orderId));
    });
  }

  function refund(entry, now) {
    db.prepare("UPDATE ai_requests SET state='failed' WHERE account_id = ? AND request_id = ? AND state='pending'")
      .run(entry.account_id, entry.request_id);
    if (entry.credit_source === 'topup') {
      db.prepare('UPDATE billing_wallets SET topup=topup+1 WHERE account_id=?').run(entry.account_id);
    } else {
      db.prepare('UPDATE billing_wallets SET included=included+1 WHERE account_id=? AND term_id=? AND expires>?')
        .run(entry.account_id, entry.term_id, now);
    }
  }

  function recover(owner, now) {
    const expired = db.prepare("SELECT * FROM ai_requests WHERE account_id=? AND state='pending' AND created<?").all(owner, now - 120000);
    for (const entry of expired) refund(entry, now);
  }

  function reserve(owner, requestId, mode) {
    return transaction(db, () => {
      const now = Date.now();
      recover(owner, now);
      const existing = findRequest.get(owner, requestId);
      if (existing?.state === 'completed') return existing;
      if (existing) throw new RequestError(409, 'request_already_used');
      if (mode === 'openai') {
        const usage = db.prepare("SELECT count(*) AS count FROM ai_requests WHERE mode='openai' AND created>=?").get(now - day);
        if (usage.count >= assistant.ceiling) throw new RequestError(429, 'provider_daily_limit');
      }
      const current = wallet(owner, now);
      if (!current.included && !current.topup) throw new RequestError(409, 'credits_exhausted');
      const bucket = current.included ? 'included' : 'topup';
      const update = bucket === 'included'
        ? 'UPDATE billing_wallets SET included=included-1 WHERE account_id=?'
        : 'UPDATE billing_wallets SET topup=topup-1 WHERE account_id=?';
      db.prepare(update).run(owner);
      db.prepare(`INSERT INTO ai_requests (account_id, request_id, mode, credit_source, term_id, state, created)
        VALUES (?, ?, ?, ?, ?, 'pending', ?)`).run(owner, requestId, mode, bucket, current.term_id, now);
      return findRequest.get(owner, requestId);
    });
  }

  async function webhook(req, res, path) {
    if (req.method !== 'POST' || path !== '/api/billing/webhook') return false;
    requireSandbox();
    const event = await readBody(req);
    json(res, 200, settlePayment(event, req.headers['x-sandbox-signature']));
    return true;
  }

  async function route(req, res, path, owner) {
    const { method } = req;
    if (!path.startsWith('/api/billing/') && path !== '/api/billing') return false;

    if (path === '/api/billing' && method === 'GET') {
      const now = Date.now();
      const state = transaction(db, () => {
        recover(owner, now);
        return wallet(owner, now);
      });
      const orders = db.prepare(`SELECT id, sku, cycle, halalas, credits, state, created
        FROM billing_orders WHERE account_id = ? ORDER BY created DESC, rowid DESC LIMIT 20`).all(owner);
      const usage = db.prepare(`SELECT mode, state, input_tokens, output_tokens, created
        FROM ai_requests WHERE account_id = ? ORDER BY created DESC, rowid DESC LIMIT 15`).all(owner);
      json(res, 200, { wallet: state, orders, usage, plans, topups, sandbox, assistant: assistant.providerFor(owner), accountId: owner });
      return true;
    }

    if (path === '/api/billing/orders' && method === 'POST') {
      requireSandbox();
      const { sku, cycle, requestId } = await readBody(req);
      const item = itemFor(sku, cycle);
      if (!item || !isUuid(requestId)) throw new RequestError(400, 'invalid_fields');
      const now = Date.now();
      const order = transaction(db, () => {
        const prior = db.prepare('SELECT * FROM billing_orders WHERE account_id = ? AND request_id = ?').get(owner, requestId);
        if (prior) {
          if (prior.sku !== sku || prior.cycle !== cycle) throw new RequestError(409, 'request_already_used');
          return prior;
        }
        if (conflicts(wallet(owner, now), sku, cycle, now)) throw new RequestError(409, 'active_plan_conflict');
        const order = { id: randomUUID(), sku, cycle, state: 'pending', created: now, ...item };
        db.prepare(`INSERT INTO billing_orders (id,account_id,request_id,sku,cycle,halalas,credits,created)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(order.id, owner, requestId, sku, cycle, item.halalas, item.credits, now);
        return order;
      });
      json(res, 201, publicOrder(order));
      return true;
    }

    const orderId = path.match(orderPath)?.[1];
    if (orderId && method === 'POST') {
      requireSandbox();
      const order = findOrder.get(orderId);
      if (!order || order.account_id !== owner) throw new RequestError(404, 'not_found');
      const { state } = await readBody(req);
      if (!results.has(state)) throw new RequestError(400, 'invalid_fields');
      const event = { orderId, state };
      json(res, 200, settlePayment(event, signature(event).toString('hex')));
      return true;
    }

    if (path === '/api/billing/cancel' && method === 'POST') {
      requireSandbox();
      await readBody(req);
      const now = Date.now();
      const state = wallet(owner, now);
      if (state.plan === 'trial' || state.expires <= now) throw new RequestError(409, 'no_active_plan');
      db.prepare('UPDATE billing_wallets SET canceled=1 WHERE account_id=?').run(owner);
      json(res, 200, { canceled: true, accessUntil: state.expires });
      return true;
    }

    if (path === '/api/billing/assistant' && method === 'POST') {
      const { question, projectId, consent, language, requestId } = await readBody(req);
      if (typeof question !== 'string' || question.trim().length < 4 || question.length > 1000 ||
          !isUuid(projectId) || !isUuid(requestId)) throw new RequestError(400, 'invalid_fields');
      const project = db.prepare(`SELECT p.id, w.report FROM projects p LEFT JOIN project_workflows w ON w.project_id = p.id
        AND w.account_id = p.account_id WHERE p.account_id = ? AND p.id = ?`).get(owner, projectId);
      if (!project) throw new RequestError(404, 'not_found');
      const mode = assistant.providerFor(owner);
      if (mode === 'unavailable') throw new RequestError(503, 'provider_unavailable');
      if (mode === 'openai' && consent !== true) throw new RequestError(400, 'consent_required');
      const entry = reserve(owner, requestId, mode);
      if (entry.state === 'completed') {
        json(res, 200, { text: entry.response, mode: entry.mode });
        return true;
      }
      try {
        const financial = project.report ? JSON.parse(project.report).financial : null;
        const baseline = financial?.scenarios?.[1];
        const context = { revenue: baseline?.revenue ?? null, operatingResult: baseline?.operatingResult ?? null,
          breakEvenOrders: financial?.breakEvenOrders ?? null };
        const answer = await assistant.answer(mode, { question: question.trim(), context, language: language === 'en' ? 'en' : 'ar' });
        const updated = db.prepare(`UPDATE ai_requests SET state='completed',response=?,input_tokens=?,output_tokens=?
          WHERE account_id=? AND request_id=? AND state='pending'`).run(answer.text, answer.inputTokens, answer.outputTokens, owner, requestId);
        if (!updated.changes) throw new ProviderError('provider_unavailable');
        json(res, 200, { text: answer.text, mode });
      } catch (error) {
        transaction(db, () => {
          const pending = findRequest.get(owner, requestId);
          if (pending?.state === 'pending') refund(pending, Date.now());
        });
        const code = error instanceof ProviderError ? error.code : 'provider_unavailable';
        throw new RequestError(503, code);
      }
      return true;
    }
    throw new RequestError(404, 'not_found');
  }

  return { webhook, route };
}

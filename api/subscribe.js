'use strict';

const { sendJson, readJson, subscriptionId, newToken, normalizeDue } = require('../lib/http');
const store = require('../lib/store');

function validSubscription(sub) {
  return Boolean(
    sub &&
      typeof sub.endpoint === 'string' &&
      /^https:\/\//.test(sub.endpoint) &&
      sub.keys &&
      typeof sub.keys.p256dh === 'string' &&
      typeof sub.keys.auth === 'string'
  );
}

module.exports = async function handler(req, res) {
  const body = await readJson(req);
  if (!body) return sendJson(res, 400, { error: 'bad-json' });

  if (!store.hasStore()) {
    return sendJson(res, 503, { error: 'store-not-configured' });
  }

  const method = req.method || 'POST';

  if (method === 'POST') {
    if (!validSubscription(body.subscription)) {
      return sendJson(res, 400, { error: 'bad-subscription' });
    }

    const subscription = body.subscription;
    const id = subscriptionId(subscription.endpoint);
    const now = Date.now();

    let existing = null;
    try {
      existing = await store.getOne(id);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error', detail: String(err.message || err).slice(0, 160) });
    }

    const token = existing && existing.record && existing.record.token ? existing.record.token : newToken();
    const record = {
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      token,
      due: normalizeDue(body.due),
      tz: typeof body.tz === 'string' ? body.tz.slice(0, 64) : '',
      createdAt: (existing && existing.record && existing.record.createdAt) || now,
      updatedAt: now,
      seenAt: now
    };

    try {
      await store.save(id, record);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error', detail: String(err.message || err).slice(0, 160) });
    }

    return sendJson(res, 200, { id, token, due: record.due.length });
  }

  if (method === 'PUT') {
    if (typeof body.endpoint !== 'string' || !body.endpoint) {
      return sendJson(res, 400, { error: 'bad-endpoint' });
    }
    const id = subscriptionId(body.endpoint);

    let existing;
    try {
      existing = await store.getOne(id);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error' });
    }
    if (!existing) return sendJson(res, 404, { error: 'not-found' });
    if (!existing.record.token || body.token !== existing.record.token) {
      return sendJson(res, 403, { error: 'bad-token' });
    }

    const record = Object.assign({}, existing.record, {
      due: normalizeDue(body.due),
      updatedAt: Date.now(),
      seenAt: Date.now()
    });

    try {
      await store.save(id, record);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error' });
    }

    return sendJson(res, 200, { ok: true, due: record.due.length });
  }

  if (method === 'DELETE') {
    if (typeof body.endpoint !== 'string' || !body.endpoint) {
      return sendJson(res, 400, { error: 'bad-endpoint' });
    }
    const id = subscriptionId(body.endpoint);

    let existing;
    try {
      existing = await store.getOne(id);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error' });
    }
    if (!existing) return sendJson(res, 200, { ok: true, deleted: false });
    if (!existing.record.token || body.token !== existing.record.token) {
      return sendJson(res, 403, { error: 'bad-token' });
    }

    try {
      await store.remove(id);
    } catch (err) {
      return sendJson(res, 503, { error: 'store-error' });
    }

    return sendJson(res, 200, { ok: true, deleted: true });
  }

  return sendJson(res, 405, { error: 'method-not-allowed' });
};

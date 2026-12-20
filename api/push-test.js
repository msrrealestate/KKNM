'use strict';

const { sendJson, readJson, subscriptionId } = require('../lib/http');
const store = require('../lib/store');
const push = require('../lib/push');

// Sends one test push to the caller's own subscription (needs its token).
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method-not-allowed' });

  const body = await readJson(req);
  if (!body || typeof body.endpoint !== 'string' || !body.endpoint) {
    return sendJson(res, 400, { error: 'bad-endpoint' });
  }
  if (!store.hasStore()) return sendJson(res, 503, { error: 'store-not-configured' });
  if (!push.vapidConfigured()) return sendJson(res, 503, { error: 'vapid-not-configured' });

  const id = subscriptionId(body.endpoint);
  const existing = await store.getOne(id);
  if (!existing) return sendJson(res, 404, { error: 'not-found' });
  if (!existing.record.token || body.token !== existing.record.token) {
    return sendJson(res, 403, { error: 'bad-token' });
  }

  const result = await push.send(
    { endpoint: existing.record.endpoint, keys: existing.record.keys },
    {
      title: 'KN VOCAB — اختبار',
      body: 'لو الإشعار ده وصل والصفحة مقفولة، يبقى كل حاجة تمام.',
      url: '/',
      tag: 'kn-vocab-test'
    }
  );

  if (result.gone) {
    await store.remove(id);
    return sendJson(res, 410, { error: 'subscription-gone' });
  }

  return sendJson(res, result.ok ? 200 : 502, { ok: Boolean(result.ok), status: result.status || null, detail: result.message || null });
};

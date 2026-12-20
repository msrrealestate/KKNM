'use strict';

const { sendJson } = require('../lib/http');
const store = require('../lib/store');
const push = require('../lib/push');

// If the page was synced less than this long ago, the visitor has the app open and the
// in-page alert already fired, so the server stays quiet.
const RECENTLY_SEEN_MS = 5 * 60 * 1000;
const MAX_SENDS_PER_RUN = 200;

function notificationCopy(count) {
  if (count === 1) return 'عندك كلمة مستنية المراجعة';
  if (count === 2) return 'عندك كلمتين مستنيين المراجعة';
  if (count <= 10) return `عندك ${count} كلمات مستنية المراجعة`;
  return `عندك ${count} كلمة مستنية المراجعة`;
}

function authorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // no secret set: the endpoint is open, it only sends what is already due
  const header = req.headers && (req.headers.authorization || req.headers.Authorization);
  if (header && header === `Bearer ${secret}`) return true;
  let key = '';
  try {
    const url = new URL(req.url, 'http://localhost');
    key = url.searchParams.get('key') || '';
  } catch (err) {
    key = '';
  }
  return key === secret;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method-not-allowed' });
  }
  if (!authorized(req)) return sendJson(res, 401, { error: 'unauthorized' });
  if (!store.hasStore()) return sendJson(res, 503, { error: 'store-not-configured' });
  if (!push.vapidConfigured()) return sendJson(res, 503, { error: 'vapid-not-configured' });

  const now = Date.now();
  let subs;
  try {
    subs = await store.getAll();
  } catch (err) {
    return sendJson(res, 503, { error: 'store-error', detail: String(err.message || err).slice(0, 160) });
  }

  const summary = { checked: subs.length, sent: 0, removed: 0, skippedOpen: 0, failed: 0 };

  for (const { id, record } of subs) {
    if (summary.sent >= MAX_SENDS_PER_RUN) break;
    if (!record || !record.endpoint || !record.keys) continue;

    const due = Array.isArray(record.due) ? record.due : [];
    const dueNow = due.filter((item) => Number(item && item.dueAt) <= now);
    if (dueNow.length === 0) continue;

    if (record.seenAt && now - Number(record.seenAt) < RECENTLY_SEEN_MS) {
      summary.skippedOpen += 1;
      continue;
    }

    const count = dueNow.reduce((sum, item) => sum + (Number(item.count) > 0 ? Math.round(Number(item.count)) : 1), 0);

    const result = await push.send(
      { endpoint: record.endpoint, keys: record.keys },
      {
        title: 'KN VOCAB — وقت المراجعة',
        body: notificationCopy(count),
        url: '/',
        tag: 'kn-vocab-due'
      }
    );

    if (result.gone) {
      try {
        await store.remove(id);
        summary.removed += 1;
      } catch (err) {
        summary.failed += 1;
      }
      continue;
    }

    if (!result.ok) {
      summary.failed += 1;
      continue;
    }

    // Those due times were just announced: drop them so the next run cannot repeat them.
    const sentKeys = new Set(dueNow.map((item) => Number(item.dueAt)));
    const remaining = due.filter((item) => !sentKeys.has(Number(item && item.dueAt)));
    const next = Object.assign({}, record, { due: remaining, lastSentAt: now });
    try {
      await store.save(id, next);
      summary.sent += 1;
    } catch (err) {
      summary.failed += 1;
    }
  }

  return sendJson(res, 200, summary);
};

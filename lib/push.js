'use strict';

const webpush = require('web-push');

const DEFAULT_SUBJECT = 'https://kn-vocab.vercel.app/';

let configured = false;

function vapidConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function configure() {
  if (configured) return true;
  if (!vapidConfigured()) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || DEFAULT_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  configured = true;
  return true;
}

/**
 * Sends one push. Returns { ok, status, gone }.
 * gone=true means the push service says this subscription no longer exists.
 */
async function send(subscription, payload) {
  if (!configure()) throw new Error('vapid-not-configured');
  try {
    const result = await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 12 * 60 * 60,
      urgency: 'normal'
    });
    return { ok: true, status: result.statusCode };
  } catch (err) {
    const status = err && err.statusCode;
    if (status === 404 || status === 410) return { ok: false, status, gone: true };
    return { ok: false, status, gone: false, message: (err && err.body) || (err && err.message) || 'push-error' };
  }
}

module.exports = { configure, vapidConfigured, send };

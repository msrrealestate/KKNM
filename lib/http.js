'use strict';

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req, limitBytes = 32 * 1024) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (err) {
      return null;
    }
  }

  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

function subscriptionId(endpoint) {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 32);
}

function newToken() {
  const crypto = require('crypto');
  return crypto.randomBytes(24).toString('base64url');
}

function normalizeDue(due) {
  if (!Array.isArray(due)) return [];
  const seen = new Set();
  const out = [];
  for (const item of due.slice(0, 40)) {
    const dueAt = Number(item && item.dueAt);
    const count = Number(item && item.count);
    if (!Number.isFinite(dueAt) || dueAt <= 0) continue;
    const key = Math.round(dueAt);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ dueAt: key, count: Number.isFinite(count) && count > 0 ? Math.min(500, Math.round(count)) : 1 });
  }
  return out.sort((a, b) => a.dueAt - b.dueAt).slice(0, 20);
}

module.exports = { sendJson, readJson, subscriptionId, newToken, normalizeDue };

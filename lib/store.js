'use strict';

/**
 * Subscription store on Upstash Redis (Vercel Marketplace Redis), used over its REST API.
 * Nothing is hard-coded: the URL and token come from environment variables that the
 * Vercel integration adds to the project.
 */

const SUBS_KEY = 'knv:subs';

function storeConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function hasStore() {
  return Boolean(storeConfig());
}

async function redisCommand(command) {
  const cfg = storeConfig();
  if (!cfg) {
    const err = new Error('store-not-configured');
    err.code = 'store-not-configured';
    throw err;
  }

  const response = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(command)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`redis-http-${response.status}${text ? `:${text.slice(0, 200)}` : ''}`);
  }

  const data = await response.json();
  if (data && data.error) throw new Error(`redis:${data.error}`);
  return data ? data.result : null;
}

function pairsToObject(result) {
  if (!result) return {};
  if (Array.isArray(result)) {
    const out = {};
    for (let i = 0; i < result.length; i += 2) out[String(result[i])] = result[i + 1];
    return out;
  }
  if (typeof result === 'object') return result;
  return {};
}

function parseRecord(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch (err) {
    return null;
  }
}

async function getAll() {
  const raw = await redisCommand(['HGETALL', SUBS_KEY]);
  const pairs = pairsToObject(raw);
  return Object.entries(pairs)
    .map(([id, value]) => {
      const record = parseRecord(value);
      return record ? { id, record } : null;
    })
    .filter(Boolean);
}

async function getOne(id) {
  const raw = await redisCommand(['HGET', SUBS_KEY, id]);
  const record = parseRecord(raw);
  return record ? { id, record } : null;
}

async function save(id, record) {
  await redisCommand(['HSET', SUBS_KEY, id, JSON.stringify(record)]);
}

async function remove(id) {
  await redisCommand(['HDEL', SUBS_KEY, id]);
}

module.exports = { SUBS_KEY, hasStore, getAll, getOne, save, remove };

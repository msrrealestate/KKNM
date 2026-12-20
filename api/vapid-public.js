'use strict';

const { sendJson } = require('../lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'method-not-allowed' });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) {
    return sendJson(res, 500, { error: 'missing-vapid-public-key' });
  }

  res.setHeader('Cache-Control', 'public, max-age=300');
  return sendJson(res, 200, { publicKey });
};

'use strict';
const AppError = require('../utils/AppError');
const { clientIpKey } = require('../services/loginThrottle');

/**
 * Simple in-memory fixed-window rate limiter (no external dependency).
 */
function createRateLimiter({ windowMs, max, keyPrefix = 'rl' }) {
  const hits = new Map();

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const key = `${keyPrefix}:${clientIpKey(req.ip)}`;
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return next(new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'));
    }

    if (hits.size > 10000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    next();
  };
}

module.exports = { createRateLimiter };

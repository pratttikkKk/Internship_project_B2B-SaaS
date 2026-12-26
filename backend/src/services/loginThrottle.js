'use strict';
const { createHash } = require('crypto');
const net = require('net');
const AppError = require('../utils/AppError');

/**
 * Limits failed logins. Two counters apply to every attempt:
 *  - account: tenant + email + client IP, so colleagues and companies never block each other;
 *  - ip: every failure from one client IP, across all tenants and emails, so one machine
 *    cannot work through a long list of accounts.
 * Successful logins are never counted.
 *
 * An attempt reserves its place in both counters before the password is checked. Without
 * that, many simultaneous guesses would all pass the check before the first one failed.
 *
 * Counters live in this process: they reset on restart and are not shared between servers.
 */
const SWEEP_INTERVAL_MS = 60 * 1000;

/** Groups addresses one client controls: an IPv6 user owns a whole /64, not one address. */
function clientIpKey(ip) {
  const address = String(ip || '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1');
  if (net.isIPv4(address)) return address;
  if (!net.isIPv6(address)) return 'unknown'; // shared on purpose: junk must not earn a fresh counter
  const [head, tail] = address.split('%')[0].split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

// Hashed so an oversized submitted email cannot take up memory.
const accountKey = (tenantId, email, ip) => createHash('sha256').update(JSON.stringify([tenantId, email, ip])).digest('base64');

function createLoginThrottle({ windowMs, max, ipMax }) {
  const counters = new Map(); // key -> { failures, resetAt, pending }
  let nextSweep = 0;

  /** Failures still inside their window; the window starts at the first failure. */
  function activeFailures(counter, now) {
    if (counter.resetAt <= now) counter.failures = 0;
    return counter.failures;
  }

  function sweep(now) {
    if (now < nextSweep) return;
    nextSweep = now + Math.min(windowMs, SWEEP_INTERVAL_MS);
    for (const [key, c] of counters) if (!c.pending && !activeFailures(c, now)) counters.delete(key);
  }

  function tooMany(retryAfterSec) {
    const err = new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later');
    err.retryAfterSec = Math.max(1, retryAfterSec);
    return err;
  }

  /**
   * Starts an attempt or throws 429. The caller must settle it exactly once with
   * fail() (wrong credentials), succeed(), or cancel() (no verdict, e.g. a database error).
   */
  function begin({ tenantId, email, ip }) {
    const now = Date.now();
    sweep(now);
    const address = clientIpKey(ip);
    const limits = [
      { key: `account:${accountKey(tenantId, email, address)}`, limit: max },
      { key: `ip:${address}`, limit: ipMax },
    ].map((l) => ({ ...l, counter: counters.get(l.key) || { failures: 0, resetAt: 0, pending: 0 } }));

    for (const { counter, limit } of limits) {
      if (activeFailures(counter, now) >= limit) throw tooMany(Math.ceil((counter.resetAt - now) / 1000));
    }
    // Not blocked, but attempts still being checked could use up what is left: retry shortly.
    if (limits.some(({ counter, limit }) => counter.failures + counter.pending >= limit)) throw tooMany(1);

    for (const { key, counter } of limits) {
      counter.pending += 1;
      counters.set(key, counter);
    }

    let settled = false;
    const settle = (update) => () => {
      if (settled) return;
      settled = true;
      const at = Date.now();
      limits.forEach(({ key, counter }, i) => {
        counter.pending -= 1;
        update(counter, at, i === 0);
        if (!counter.pending && !activeFailures(counter, at)) counters.delete(key);
      });
    };
    return {
      fail: settle((counter, at) => {
        if (!activeFailures(counter, at)) counter.resetAt = at + windowMs;
        counter.failures += 1;
      }),
      // Forgives this account only. The IP counter stays, or an attacker could clear it by
      // logging in to an account of their own.
      succeed: settle((counter, at, isAccount) => { if (isAccount) counter.failures = 0; }),
      cancel: settle(() => {}),
    };
  }

  return { begin, size: () => counters.size };
}

module.exports = { createLoginThrottle, clientIpKey };

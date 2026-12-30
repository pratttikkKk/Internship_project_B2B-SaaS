'use strict';
const { randomUUID } = require('crypto');
const config = require('../config/env');
const usageService = require('../services/usageService');

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const pending = new Set(); // writes still in flight (used by tests and by a clean shutdown)

/** Writes one event. A failed write is retried once with the SAME eventId, so a retry can never double count. */
async function write(conn, event) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await usageService.recordEvent(conn, event);
      return;
    } catch (err) {
      if (attempt === 2 && config.nodeEnv !== 'test') {
        console.error('[usage] could not record event:', err.message);
      }
    }
  }
}

/**
 * Meters every request that reached a tenant (req.db is set by tenantContext).
 * It records AFTER the response is sent and never throws, so it cannot slow down or break a request.
 * Only metadata is stored: no body, no headers, no token, no raw URL.
 */
function usageTracking(req, res, next) {
  const startedAt = process.hrtime.bigint();
  const mountPath = req.baseUrl || '';
  const occurredAt = new Date();

  res.on('finish', () => {
    try {
      if (!req.db || !METHODS.has(req.method)) return; // no tenant resolved: nothing to meter
      const routePath = req.route && req.route.path !== undefined ? String(req.route.path) : null;
      const event = {
        eventId: randomUUID(), // server-generated, so a client cannot suppress counting by reusing an id
        method: req.method,
        route: routePath ? `${mountPath}${routePath}` : `${mountPath}/(unmatched)`,
        statusCode: res.statusCode,
        durationMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6),
        userId: req.user ? req.user.id : null,
        occurredAt,
      };
      const job = write(req.db, event);
      pending.add(job);
      job.then(() => pending.delete(job));
    } catch (err) {
      if (config.nodeEnv !== 'test') console.error('[usage] tracking error:', err.message);
    }
  });

  next();
}

/** Resolves when every in-flight usage write has finished. */
async function drainUsageWrites() {
  while (pending.size) await Promise.allSettled([...pending]);
}

module.exports = { usageTracking, drainUsageWrites };
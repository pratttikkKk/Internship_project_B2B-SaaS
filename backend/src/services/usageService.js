'use strict';
const AppError = require('../utils/AppError');
const { getUsageEventModel } = require('../models/usage.model');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const round1 = (n) => Math.round((n || 0) * 10) / 10;

/**
 * Stores one usage event in the tenant database. Duplicate protection: the unique index on
 * eventId makes a second insert of the same event fail, which is reported instead of counted.
 */
async function recordEvent(conn, event) {
  try {
    const Event = getUsageEventModel(conn);
    await Event.init(); // resolves once the unique eventId index exists (cached after the first call)
    await Event.create(event);
    return { recorded: true, duplicate: false };
  } catch (err) {
    if (err && err.code === 11000) return { recorded: false, duplicate: true };
    throw err;
  }
}

const startOfMonthUtc = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const startOfNextMonthUtc = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));

/**
 * Turns ?from=&to= (ISO dates, UTC) into a half-open range [from, to).
 * Defaults to the current month; `to` defaults to the first day of the month after `from`.
 */
function resolveRange(query = {}, now = new Date()) {
  const parse = (value, name) => {
    if (value === undefined || value === '') return null;
    const date = typeof value === 'string' ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) {
      throw new AppError(400, 'VALIDATION_ERROR', `${name} must be a valid ISO date, for example 2026-01-31`);
    }
    return date;
  };
  const from = parse(query.from, 'from') || startOfMonthUtc(now);
  const to = parse(query.to, 'to') || startOfNextMonthUtc(from);
  if (from >= to) throw new AppError(400, 'VALIDATION_ERROR', 'from must be earlier than to');
  if (to - from > MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(400, 'VALIDATION_ERROR', `The date range cannot be longer than ${MAX_RANGE_DAYS} days`);
  }
  return { from, to };
}

const inRange = ({ from, to }) => ({ occurredAt: { $gte: from, $lt: to } });

/** Totals for the range: all requests, successes (below 400), client errors (4xx), server errors (5xx). */
async function getSummary(conn, range) {
  const [row] = await getUsageEventModel(conn).aggregate([
    { $match: inRange(range) },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        success: { $sum: { $cond: [{ $lt: ['$statusCode', 400] }, 1, 0] } },
        clientErrors: {
          $sum: { $cond: [{ $and: [{ $gte: ['$statusCode', 400] }, { $lt: ['$statusCode', 500] }] }, 1, 0] },
        },
        serverErrors: { $sum: { $cond: [{ $gte: ['$statusCode', 500] }, 1, 0] } },
        avgDurationMs: { $avg: '$durationMs' },
      },
    },
  ]);
  return {
    from: range.from,
    to: range.to,
    total: row ? row.total : 0,
    success: row ? row.success : 0,
    clientErrors: row ? row.clientErrors : 0,
    serverErrors: row ? row.serverErrors : 0,
    avgDurationMs: row ? round1(row.avgDurationMs) : 0,
  };
}

/** Requests per UTC day (only days that have events). */
async function getDaily(conn, range) {
  const rows = await getUsageEventModel(conn).aggregate([
    { $match: inRange(range) },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$occurredAt', timezone: 'UTC' } },
        count: { $sum: 1 },
        errors: { $sum: { $cond: [{ $gte: ['$statusCode', 400] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((r) => ({ date: r._id, count: r.count, errors: r.errors }));
}

/** Most used endpoints (method + route pattern), busiest first. */
async function getByEndpoint(conn, range, limit = 20) {
  const max = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const rows = await getUsageEventModel(conn).aggregate([
    { $match: inRange(range) },
    {
      $group: {
        _id: { method: '$method', route: '$route' },
        count: { $sum: 1 },
        errors: { $sum: { $cond: [{ $gte: ['$statusCode', 400] }, 1, 0] } },
        avgDurationMs: { $avg: '$durationMs' },
      },
    },
    { $sort: { count: -1, '_id.route': 1, '_id.method': 1 } },
    { $limit: max },
  ]);
  return rows.map((r) => ({
    method: r._id.method,
    route: r._id.route,
    count: r.count,
    errors: r.errors,
    avgDurationMs: round1(r.avgDurationMs),
  }));
}

module.exports = { recordEvent, resolveRange, getSummary, getDaily, getByEndpoint };
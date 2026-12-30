'use strict';
const usageService = require('../services/usageService');

/** GET /api/usage?from=&to=  Totals for the range (default: the current month, UTC). */
async function getUsage(req, res) {
  const range = usageService.resolveRange(req.query);
  res.json({ success: true, data: await usageService.getSummary(req.db, range) });
}

/** GET /api/usage/daily?from=&to=  Requests per UTC day. */
async function getUsageDaily(req, res) {
  const range = usageService.resolveRange(req.query);
  const days = await usageService.getDaily(req.db, range);
  res.json({ success: true, data: { from: range.from, to: range.to, days } });
}

/** GET /api/usage/endpoints?from=&to=&limit=  Most used endpoints. */
async function getUsageEndpoints(req, res) {
  const range = usageService.resolveRange(req.query);
  const endpoints = await usageService.getByEndpoint(req.db, range, req.query.limit);
  res.json({ success: true, data: { from: range.from, to: range.to, endpoints } });
}

module.exports = { getUsage, getUsageDaily, getUsageEndpoints };
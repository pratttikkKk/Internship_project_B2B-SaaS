'use strict';
const config = require('../config/env');

/**
 * Strict allowlist CORS (no dependency). Only exact origins listed in
 * CORS_ORIGINS are reflected; everything else gets no CORS headers, so the
 * browser blocks it. Never uses "*".
 */
const ALLOWED_HEADERS = ['Content-Type', 'Authorization', config.devTenantHeader].join(', ');
const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';

const DEV_TENANT_ORIGIN = new RegExp(
  `^http://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])\\.localhost:${config.frontendDevPort}$`
);

const escapedBaseDomain = config.baseDomain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PROD_SUBDOMAIN_ORIGIN = new RegExp(
  `^https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])\\.${escapedBaseDomain}$`
);

function isAllowedOrigin(origin) {
  if (config.corsOrigins.includes(origin)) return true;
  if (config.corsAllowSubdomains && PROD_SUBDOMAIN_ORIGIN.test(origin)) return true;
  return config.corsDevTenantOrigins && DEV_TENANT_ORIGIN.test(origin);
}

function cors(req, res, next) {
  const origin = req.get('origin');
  res.vary('Origin');
  if (origin && isAllowedOrigin(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
      res.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.set('Access-Control-Max-Age', '600');
      return res.sendStatus(204);
    }
  } else if (req.method === 'OPTIONS' && origin) {
    return res.sendStatus(403);
  }
  next();
}

module.exports = cors;

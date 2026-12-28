'use strict';
require('dotenv').config({ quiet: true });

const { resolveNodeEnv, assertProductionSecrets, resolveTrustProxy, DEV_JWT_SECRET } = require('./envRules');

const NODE_ENV = resolveNodeEnv(process.env.NODE_ENV);
const isDevLike = NODE_ENV === 'development' || NODE_ENV === 'test';

const toBool = (v, def = false) => (v === undefined ? def : String(v).toLowerCase() === 'true');

const config = Object.freeze({
  nodeEnv: NODE_ENV,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017',
  masterDbName: process.env.MASTER_DB_NAME || 'tenantos_master',
  tenantsCollection: process.env.TENANTS_COLLECTION || 'tenants',
  // Production: tenants are resolved from <slug>.<BASE_DOMAIN>
  baseDomain: (process.env.BASE_DOMAIN || 'tenantos.local').toLowerCase(),
  // Development-only header override. Forced OFF outside development/test.
  allowDevTenantHeader: isDevLike && toBool(process.env.ALLOW_DEV_TENANT_HEADER, false),
  devTenantHeader: 'x-tenant-slug',
  // Exact browser origins allowed to call the API (comma-separated).
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',').map((o) => o.trim()).filter(Boolean),
  // DEV ONLY: also allow http://<slug>.localhost:<FRONTEND_DEV_PORT> so unknown
  // tenants get a real 404 instead of a CORS failure. Forced off in production.
  corsDevTenantOrigins: isDevLike && toBool(process.env.CORS_ALLOW_LOCALHOST_TENANTS, false),
  frontendDevPort: Number(process.env.FRONTEND_DEV_PORT) || 5173,
  // Company registration / tenant DB provisioning. OFF unless explicitly set to "true".
  allowTenantProvisioning: toBool(process.env.ALLOW_TENANT_PROVISIONING, false),
  // A "provisioning" registry record older than this is treated as abandoned and may be reclaimed.
  provisioningStaleMs: Number(process.env.PROVISIONING_STALE_MS) || 15 * 60 * 1000,
  // false, a hop count, or a list of proxy addresses. Never "trust everyone".
  trustProxy: resolveTrustProxy(process.env.TRUST_PROXY),
  maxTenantConnections: Number(process.env.MAX_TENANT_CONNECTIONS) || 100,
  // Socket pool size of the single shared Mongo connection (master + every tenant via useDb).
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 20,
  serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS) || 10000,
  // Longest wait for one database reply, a new socket, or a free pool slot. Without it a
  // database that stops answering leaves every request hanging.
  mongoOperationTimeoutMS: Number(process.env.MONGO_OPERATION_TIMEOUT_MS) || 10000,
  corsAllowSubdomains: toBool(process.env.CORS_ALLOW_SUBDOMAINS, false),
  jwtSecret: process.env.JWT_SECRET || (isDevLike ? DEV_JWT_SECRET : ''),
  jwtExpiresInSec: Number(process.env.JWT_EXPIRES_IN_SEC) || 3600,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  // Failed logins per window: for one account (tenant + email + IP), and for one IP in total.
  rateLimitLoginMax: Number(process.env.RATE_LIMIT_LOGIN_MAX) || 10,
  rateLimitLoginIpMax: Number(process.env.RATE_LIMIT_LOGIN_IP_MAX) || 100,
  rateLimitRegisterMax: Number(process.env.RATE_LIMIT_REGISTER_MAX) || 5,
  // Attempts to accept an invitation, per IP and window.
  rateLimitInviteAcceptMax: Number(process.env.RATE_LIMIT_INVITE_ACCEPT_MAX) || 20,
  // How long an invitation can be accepted.
  invitationTtlHours: Number(process.env.INVITATION_TTL_HOURS || 72),
});

if (!Number.isInteger(config.port) || config.port <= 0 || config.port > 65535) {
  throw new Error(`Invalid PORT configuration: ${process.env.PORT}`);
}
if (!Number.isInteger(config.maxPoolSize) || config.maxPoolSize < 1 || config.maxPoolSize > 500) {
  throw new Error(`Invalid MONGO_MAX_POOL_SIZE configuration: ${process.env.MONGO_MAX_POOL_SIZE}`);
}
if (!Number.isInteger(config.mongoOperationTimeoutMS) || config.mongoOperationTimeoutMS < 100) {
  throw new Error(`Invalid MONGO_OPERATION_TIMEOUT_MS configuration: ${process.env.MONGO_OPERATION_TIMEOUT_MS}`);
}
if (!Number.isInteger(config.invitationTtlHours) || config.invitationTtlHours < 1 || config.invitationTtlHours > 720) {
  throw new Error(`Invalid INVITATION_TTL_HOURS configuration: ${process.env.INVITATION_TTL_HOURS}`);
}
if (NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
  assertProductionSecrets(process.env);
}
// Defence in depth: whatever the env, production never runs on the dev secret.
if (NODE_ENV === 'production' && config.jwtSecret === DEV_JWT_SECRET) {
  throw new Error('JWT_SECRET must not be the development fallback secret in production');
}

module.exports = config;
